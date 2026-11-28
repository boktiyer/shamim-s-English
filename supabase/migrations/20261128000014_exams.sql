-- =====================================================================
-- 14. MCQ exams
--
-- Security model:
--  * Students can NEVER read public.questions directly (no RLS policy),
--    so correct answers/explanations can't reach the browser during an
--    exam. They get questions only through get_attempt_paper(), which
--    returns text + options, never the answer.
--  * Timer, schedule, enrollment and attempt limits are enforced here,
--    with the database clock (now()), in SECURITY DEFINER functions.
--    The browser only displays the countdown.
--  * Answers after expires_at are rejected; the attempt is auto-submitted.
-- =====================================================================

create type public.exam_status as enum ('draft', 'published');
create type public.attempt_status as enum ('in_progress', 'submitted', 'auto_submitted');
create type public.review_policy as enum ('after_submit', 'after_end', 'never');

create table public.exams (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null check (char_length(title) between 2 and 200),
  description         text check (char_length(description) <= 4000),
  duration_minutes    integer not null default 30 check (duration_minutes between 1 and 600),
  marks_per_question  numeric(6, 2) not null default 1 check (marks_per_question > 0),
  negative_marking    numeric(6, 2) not null default 0 check (negative_marking >= 0),
  pass_mark           numeric(8, 2) not null default 0 check (pass_mark >= 0),
  start_at            timestamptz,
  end_at              timestamptz,
  max_attempts        smallint not null default 1 check (max_attempts between 1 and 50),
  shuffle_questions   boolean not null default false,
  shuffle_options     boolean not null default false,
  review_policy       public.review_policy not null default 'after_submit',
  status              public.exam_status not null default 'draft',
  is_public_demo      boolean not null default false,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint exams_schedule_check check (end_at is null or start_at is null or end_at > start_at)
);

create index exams_status_start_idx on public.exams (status, start_at);
create index exams_created_by_idx on public.exams (created_by);
-- Only one public demo exam at a time.
create unique index exams_one_public_demo on public.exams (is_public_demo) where is_public_demo;

create trigger exams_set_updated_at
  before update on public.exams
  for each row execute function public.set_updated_at();

create table public.exam_batches (
  exam_id   uuid not null references public.exams (id) on delete cascade,
  batch_id  uuid not null references public.batches (id) on delete cascade,
  primary key (exam_id, batch_id)
);
create index exam_batches_batch_id_idx on public.exam_batches (batch_id);

create table public.questions (
  id              uuid primary key default gen_random_uuid(),
  exam_id         uuid not null references public.exams (id) on delete cascade,
  question_text   text not null check (char_length(question_text) between 1 and 4000),
  option_a        text not null check (char_length(option_a) between 1 and 1000),
  option_b        text not null check (char_length(option_b) between 1 and 1000),
  option_c        text not null check (char_length(option_c) between 1 and 1000),
  option_d        text not null check (char_length(option_d) between 1 and 1000),
  correct_option  char(1) not null check (correct_option in ('A', 'B', 'C', 'D')),
  explanation     text check (char_length(explanation) <= 4000),
  topic           text check (char_length(topic) <= 120),
  position        integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index questions_exam_position_idx on public.questions (exam_id, position);

create trigger questions_set_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

create table public.attempts (
  id              uuid primary key default gen_random_uuid(),
  exam_id         uuid not null references public.exams (id) on delete cascade,
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  attempt_no      smallint not null default 1,
  started_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  submitted_at    timestamptz,
  status          public.attempt_status not null default 'in_progress',
  score           numeric(8, 2),
  correct_count   integer,
  wrong_count     integer,
  skipped_count   integer,
  -- Fixed at start: question order and per-question option order ("CADB").
  question_order  uuid[] not null,
  option_orders   jsonb not null default '{}'::jsonb,
  unique (exam_id, profile_id, attempt_no)
);
create index attempts_exam_profile_idx on public.attempts (exam_id, profile_id);
create index attempts_profile_idx on public.attempts (profile_id, started_at desc);
create index attempts_started_idx on public.attempts (started_at);
-- At most one running attempt per student per exam.
create unique index attempts_one_in_progress on public.attempts (exam_id, profile_id) where status = 'in_progress';

create table public.attempt_answers (
  attempt_id         uuid not null references public.attempts (id) on delete cascade,
  question_id        uuid not null references public.questions (id) on delete cascade,
  selected_option    char(1) check (selected_option in ('A', 'B', 'C', 'D')),
  marked_for_review  boolean not null default false,
  is_correct         boolean,
  updated_at         timestamptz not null default now(),
  primary key (attempt_id, question_id)
);
create index attempt_answers_question_idx on public.attempt_answers (question_id);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Random order of the four option letters, e.g. 'CADB' (volatile: new per row).
create or replace function public.shuffled_letters()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(l, '' order by random()) from unnest(array['A', 'B', 'C', 'D']) as l;
$$;

-- Logged-in student is active and enrolled (active, not expired) in a batch the exam is assigned to.
create or replace function public.can_take_exam(p_exam uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exam_batches eb
    where eb.exam_id = p_exam and public.has_batch_access(eb.batch_id)
  );
$$;

-- Grade and close an attempt. Internal only.
create or replace function public.finalize_attempt(p_attempt uuid, p_status public.attempt_status)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
  v_marks numeric;
  v_negative numeric;
  v_correct integer;
  v_wrong integer;
begin
  select * into v_attempt from public.attempts where id = p_attempt for update;
  if not found or v_attempt.status <> 'in_progress' then
    return;
  end if;
  select marks_per_question, negative_marking into v_marks, v_negative
  from public.exams where id = v_attempt.exam_id;

  update public.attempt_answers aa
    set is_correct = (aa.selected_option = q.correct_option)
    from public.questions q
    where aa.attempt_id = p_attempt and q.id = aa.question_id and aa.selected_option is not null;

  select count(*) filter (where is_correct), count(*) filter (where is_correct = false)
    into v_correct, v_wrong
    from public.attempt_answers
    where attempt_id = p_attempt and selected_option is not null;

  update public.attempts set
    status = p_status,
    submitted_at = case when p_status = 'auto_submitted' then least(now(), expires_at) else now() end,
    correct_count = v_correct,
    wrong_count = v_wrong,
    skipped_count = greatest(cardinality(question_order) - v_correct - v_wrong, 0),
    score = v_correct * v_marks - v_wrong * v_negative
  where id = p_attempt;
end;
$$;

-- Closes expired attempts: an admin closes everyone's, a student their own.
create or replace function public.finalize_expired_attempts()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.attempts
    where status = 'in_progress' and expires_at <= now()
      and (public.is_admin() or profile_id = (select auth.uid()))
  loop
    perform public.finalize_attempt(v_id, 'auto_submitted');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- Student exam API
-- ---------------------------------------------------------------------

-- Start (or resume) an attempt. expires_at is set HERE with the server clock.
create or replace function public.start_attempt(p_exam uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_exam public.exams;
  v_existing public.attempts;
  v_used integer;
  v_order uuid[];
  v_options jsonb := '{}'::jsonb;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Please log in first';
  end if;
  select * into v_exam from public.exams where id = p_exam;
  if not found or v_exam.status <> 'published' then
    raise exception 'This exam is not available';
  end if;
  if not public.can_take_exam(p_exam) then
    raise exception 'You are not enrolled in a batch for this exam';
  end if;

  select * into v_existing from public.attempts
    where exam_id = p_exam and profile_id = v_uid and status = 'in_progress'
    for update;
  if found then
    if v_existing.expires_at > now() then
      return v_existing.id; -- resume
    end if;
    perform public.finalize_attempt(v_existing.id, 'auto_submitted');
  end if;

  if v_exam.start_at is not null and now() < v_exam.start_at then
    raise exception 'This exam has not started yet';
  end if;
  if v_exam.end_at is not null and now() >= v_exam.end_at then
    raise exception 'This exam has ended';
  end if;

  select count(*) into v_used from public.attempts where exam_id = p_exam and profile_id = v_uid;
  if v_used >= v_exam.max_attempts then
    raise exception 'You have no attempts left for this exam';
  end if;

  select array_agg(id order by case when v_exam.shuffle_questions then random() else 0 end, position, created_at)
    into v_order
    from public.questions where exam_id = p_exam;
  if v_order is null then
    raise exception 'This exam has no questions yet';
  end if;

  if v_exam.shuffle_options then
    select jsonb_object_agg(id::text, public.shuffled_letters()) into v_options
    from public.questions where exam_id = p_exam;
  end if;

  insert into public.attempts (exam_id, profile_id, attempt_no, expires_at, question_order, option_orders)
  values (
    p_exam, v_uid, v_used + 1,
    least(now() + make_interval(mins => v_exam.duration_minutes), coalesce(v_exam.end_at, 'infinity'::timestamptz)),
    v_order, v_options
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Questions for a running attempt: text + options only (NO answers).
-- An expired attempt is auto-submitted and only its status is returned.
create or replace function public.get_attempt_paper(p_attempt uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
  v_exam public.exams;
begin
  select * into v_attempt from public.attempts where id = p_attempt and profile_id = (select auth.uid());
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status = 'in_progress' and v_attempt.expires_at <= now() then
    perform public.finalize_attempt(v_attempt.id, 'auto_submitted');
    return jsonb_build_object('attempt_id', v_attempt.id, 'status', 'auto_submitted');
  end if;
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('attempt_id', v_attempt.id, 'status', v_attempt.status);
  end if;
  if not public.can_take_exam(v_attempt.exam_id) then
    raise exception 'You no longer have access to this exam';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'exam_id', v_exam.id,
    'title', v_exam.title,
    'marks_per_question', v_exam.marks_per_question,
    'negative_marking', v_exam.negative_marking,
    'started_at', v_attempt.started_at,
    'expires_at', v_attempt.expires_at,
    'server_now', now(),
    'questions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', q.id,
          'text', q.question_text,
          'options', (
            select jsonb_agg(
              jsonb_build_object('key', l, 'text',
                case l when 'A' then q.option_a when 'B' then q.option_b when 'C' then q.option_c else q.option_d end)
              order by t.ord)
            from unnest(string_to_array(coalesce(v_attempt.option_orders ->> q.id::text, 'ABCD'), null)) with ordinality as t(l, ord)
          ),
          'selected', aa.selected_option,
          'marked', coalesce(aa.marked_for_review, false)
        ) order by o.ord)
      from unnest(v_attempt.question_order) with ordinality as o(qid, ord)
      join public.questions q on q.id = o.qid
      left join public.attempt_answers aa on aa.attempt_id = v_attempt.id and aa.question_id = q.id
    ), '[]'::jsonb)
  );
end;
$$;

-- Save answers: [{ "q": "<question id>", "o": "A"|null, "m": true|false }, ...]
-- Rejected after expires_at (the attempt is then auto-submitted).
create or replace function public.save_answers(p_attempt uuid, p_answers jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
  v_saved integer;
begin
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 500 then
    raise exception 'Invalid answers';
  end if;
  select * into v_attempt from public.attempts where id = p_attempt and profile_id = (select auth.uid());
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('ok', false, 'reason', 'submitted', 'status', v_attempt.status);
  end if;
  if now() > v_attempt.expires_at then
    perform public.finalize_attempt(v_attempt.id, 'auto_submitted');
    return jsonb_build_object('ok', false, 'reason', 'time_over', 'status', 'auto_submitted');
  end if;
  if not public.can_take_exam(v_attempt.exam_id) then
    raise exception 'You no longer have access to this exam';
  end if;

  insert into public.attempt_answers (attempt_id, question_id, selected_option, marked_for_review, updated_at)
  select p_attempt, (x ->> 'q')::uuid, nullif(upper(x ->> 'o'), ''), coalesce((x ->> 'm')::boolean, false), now()
  from jsonb_array_elements(p_answers) as x
  where (x ->> 'q')::uuid = any (v_attempt.question_order)
  on conflict (attempt_id, question_id) do update
    set selected_option = excluded.selected_option,
        marked_for_review = excluded.marked_for_review,
        updated_at = now();
  get diagnostics v_saved = row_count;
  return jsonb_build_object('ok', true, 'saved', v_saved, 'server_now', now());
end;
$$;

-- Result (+ review when the exam's review_policy allows it).
create or replace function public.get_attempt_result(p_attempt uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
  v_exam public.exams;
  v_batch uuid;
  v_total integer;
  v_rank integer;
  v_participants integer;
  v_show boolean;
begin
  select * into v_attempt from public.attempts
    where id = p_attempt and (profile_id = (select auth.uid()) or public.is_admin());
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status = 'in_progress' then
    raise exception 'This attempt is not submitted yet';
  end if;
  select * into v_exam from public.exams where id = v_attempt.exam_id;
  select batch_id into v_batch from public.profiles where id = v_attempt.profile_id;
  v_total := cardinality(v_attempt.question_order);

  -- Rank by each student's best score, among students of the same batch.
  with best as (
    select distinct on (a.profile_id) a.profile_id, a.score
    from public.attempts a
    join public.profiles p on p.id = a.profile_id
    where a.exam_id = v_exam.id and a.status <> 'in_progress'
      and (v_batch is null or p.batch_id = v_batch)
    order by a.profile_id, a.score desc
  )
  select 1 + count(*) filter (where score > v_attempt.score), count(*)
    into v_rank, v_participants
  from best;

  v_show := public.is_admin() or case v_exam.review_policy
    when 'after_submit' then true
    when 'after_end' then v_exam.end_at is null or now() >= v_exam.end_at
    else false
  end;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_id', v_exam.id,
    'title', v_exam.title,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'total_marks', v_total * v_exam.marks_per_question,
    'pass_mark', v_exam.pass_mark,
    'passed', v_attempt.score >= v_exam.pass_mark,
    'correct', v_attempt.correct_count,
    'wrong', v_attempt.wrong_count,
    'skipped', v_attempt.skipped_count,
    'total_questions', v_total,
    'negative_marking', v_exam.negative_marking,
    'time_taken_seconds', greatest(0, extract(epoch from (v_attempt.submitted_at - v_attempt.started_at))::integer),
    'submitted_at', v_attempt.submitted_at,
    'rank', v_rank,
    'participants', v_participants,
    'review_available', v_show,
    'review_available_at', case when v_exam.review_policy = 'after_end' then v_exam.end_at end,
    'review', case when v_show then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id,
        'text', q.question_text,
        'options', jsonb_build_array(
          jsonb_build_object('key', 'A', 'text', q.option_a),
          jsonb_build_object('key', 'B', 'text', q.option_b),
          jsonb_build_object('key', 'C', 'text', q.option_c),
          jsonb_build_object('key', 'D', 'text', q.option_d)),
        'selected', aa.selected_option,
        'correct', q.correct_option,
        'is_correct', aa.is_correct,
        'explanation', q.explanation,
        'topic', q.topic
      ) order by o.ord)
      from unnest(v_attempt.question_order) with ordinality as o(qid, ord)
      join public.questions q on q.id = o.qid
      left join public.attempt_answers aa on aa.attempt_id = v_attempt.id and aa.question_id = q.id
    ), '[]'::jsonb) end
  );
end;
$$;

-- Submit (or confirm an auto-submit) and return the result.
create or replace function public.submit_attempt(p_attempt uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
begin
  select * into v_attempt from public.attempts where id = p_attempt and profile_id = (select auth.uid());
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status = 'in_progress' then
    perform public.finalize_attempt(
      v_attempt.id,
      case when now() <= v_attempt.expires_at then 'submitted' else 'auto_submitted' end::public.attempt_status
    );
  end if;
  return public.get_attempt_result(p_attempt);
end;
$$;

-- ---------------------------------------------------------------------
-- Public demo exam (no login, nothing saved)
-- ---------------------------------------------------------------------
create or replace function public.get_demo_exam()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'description', e.description,
    'duration_minutes', e.duration_minutes,
    'marks_per_question', e.marks_per_question, 'negative_marking', e.negative_marking,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'text', q.question_text,
        'options', jsonb_build_array(
          jsonb_build_object('key', 'A', 'text', q.option_a),
          jsonb_build_object('key', 'B', 'text', q.option_b),
          jsonb_build_object('key', 'C', 'text', q.option_c),
          jsonb_build_object('key', 'D', 'text', q.option_d))
      ) order by q.position, q.created_at)
      from (select * from public.questions where exam_id = e.id order by position, created_at limit 50) q
    ), '[]'::jsonb)
  )
  from public.exams e
  where e.is_public_demo and e.status = 'published'
  limit 1;
$$;

-- Grades demo answers { "<question id>": "A", ... }.
create or replace function public.grade_demo(p_answers jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with e as (
    select * from public.exams where is_public_demo and status = 'published' limit 1
  ), q as (
    select q.*, upper(p_answers ->> q.id::text) as selected
    from (select * from public.questions where exam_id = (select id from e) order by position, created_at limit 50) q
  )
  select jsonb_build_object(
    'correct', count(*) filter (where selected = correct_option),
    'wrong', count(*) filter (where selected is not null and selected <> correct_option),
    'skipped', count(*) filter (where selected is null),
    'total_questions', count(*),
    'score', (select marks_per_question from e) * count(*) filter (where selected = correct_option)
             - (select negative_marking from e) * count(*) filter (where selected is not null and selected <> correct_option),
    'total_marks', (select marks_per_question from e) * count(*),
    'review', coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'text', question_text,
      'options', jsonb_build_array(
        jsonb_build_object('key', 'A', 'text', option_a),
        jsonb_build_object('key', 'B', 'text', option_b),
        jsonb_build_object('key', 'C', 'text', option_c),
        jsonb_build_object('key', 'D', 'text', option_d)),
      'selected', selected, 'correct', correct_option,
      'is_correct', selected = correct_option, 'explanation', explanation
    ) order by position, created_at), '[]'::jsonb)
  )
  from q
  where jsonb_typeof(p_answers) = 'object';
$$;

-- ---------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------
revoke execute on function public.finalize_attempt(uuid, public.attempt_status) from public, anon, authenticated;
revoke execute on function public.shuffled_letters() from public, anon, authenticated;
-- Used inside RLS policies (also evaluated for visitors); they only ever
-- answer about the caller (auth.uid()), so visitors always get false.
grant execute on function public.can_take_exam(uuid) to anon, authenticated;
grant execute on function public.has_batch_access(uuid) to anon, authenticated;

revoke execute on function public.start_attempt(uuid) from public, anon;
revoke execute on function public.get_attempt_paper(uuid) from public, anon;
revoke execute on function public.save_answers(uuid, jsonb) from public, anon;
revoke execute on function public.submit_attempt(uuid) from public, anon;
revoke execute on function public.get_attempt_result(uuid) from public, anon;
revoke execute on function public.finalize_expired_attempts() from public, anon;
grant execute on function public.start_attempt(uuid) to authenticated;
grant execute on function public.get_attempt_paper(uuid) to authenticated;
grant execute on function public.save_answers(uuid, jsonb) to authenticated;
grant execute on function public.submit_attempt(uuid) to authenticated;
grant execute on function public.get_attempt_result(uuid) to authenticated;
grant execute on function public.finalize_expired_attempts() to authenticated;

grant execute on function public.get_demo_exam() to anon, authenticated;
grant execute on function public.grade_demo(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.exams enable row level security;
alter table public.exam_batches enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;

create policy "View published exams of own batches or the demo; admins view all"
  on public.exams for select to anon, authenticated
  using (
    public.is_admin()
    or (status = 'published' and is_public_demo)
    or (status = 'published' and (select auth.uid()) is not null and public.can_take_exam(id))
  );
create policy "Admins can insert exams" on public.exams for insert to authenticated with check (public.is_admin());
create policy "Admins can update exams" on public.exams for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can delete exams" on public.exams for delete to authenticated using (public.is_admin());

create policy "View exam batches of own batches; admins view all"
  on public.exam_batches for select to authenticated
  using (public.is_admin() or public.has_batch_access(batch_id));
create policy "Admins can insert exam batches" on public.exam_batches for insert to authenticated with check (public.is_admin());
create policy "Admins can delete exam batches" on public.exam_batches for delete to authenticated using (public.is_admin());

-- Questions: ADMINS ONLY. Students read them through get_attempt_paper().
create policy "Admins can view questions" on public.questions for select to authenticated using (public.is_admin());
create policy "Admins can insert questions" on public.questions for insert to authenticated with check (public.is_admin());
create policy "Admins can update questions" on public.questions for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can delete questions" on public.questions for delete to authenticated using (public.is_admin());

-- Attempts/answers: read own; all writes go through the functions above.
create policy "Students view own attempts; admins view all"
  on public.attempts for select to authenticated
  using (profile_id = (select auth.uid()) or public.is_admin());
create policy "Admins can delete attempts (reset)"
  on public.attempts for delete to authenticated using (public.is_admin());

-- Answers: admins only. Students see their answers through get_attempt_paper()
-- (during the exam) and get_attempt_result() (review, respecting review_policy).
create policy "Admins can view answers"
  on public.attempt_answers for select to authenticated
  using (public.is_admin());
