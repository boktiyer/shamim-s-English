-- =====================================================================
-- 18. Shared Batch Exam Login System (Guest Exam Sessions)
--
-- Security model:
--  * shared_exam_access, shared_exam_access_exams, and guest_exam_sessions
--    are ADMIN-ONLY via RLS (anon and regular students cannot read/write).
--  * Server actions use createAdminClient() (service_role) after verifying
--    scrypt password hashes and signed/HttpOnly guest session cookies.
--  * All guest_* exam RPCs are revoked from public/anon/authenticated and
--    executable ONLY by service_role, validating session + access + schedule.
--  * Existing student/admin login, attempts, and RLS remain untouched.
-- =====================================================================

create table public.shared_exam_access (
  id             uuid primary key default gen_random_uuid(),
  label          text not null check (char_length(label) between 2 and 160),
  username       text not null check (char_length(username) between 3 and 60 and username = lower(btrim(username))),
  password_hash  text not null,
  is_enabled     boolean not null default true,
  batch_id       uuid references public.batches (id) on delete set null,
  attempt_limit  smallint not null default 1 check (attempt_limit between 1 and 50),
  expires_at     timestamptz,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (username)
);

create index shared_exam_access_batch_idx on public.shared_exam_access (batch_id);
create index shared_exam_access_enabled_idx on public.shared_exam_access (is_enabled, expires_at);

create trigger shared_exam_access_set_updated_at
  before update on public.shared_exam_access
  for each row execute function public.set_updated_at();

create table public.shared_exam_access_exams (
  access_id  uuid not null references public.shared_exam_access (id) on delete cascade,
  exam_id    uuid not null references public.exams (id) on delete cascade,
  primary key (access_id, exam_id)
);

create index shared_exam_access_exams_exam_idx on public.shared_exam_access_exams (exam_id);

create table public.guest_exam_sessions (
  id            uuid primary key default gen_random_uuid(),
  access_id     uuid not null references public.shared_exam_access (id) on delete cascade,
  token_hash    text not null unique,
  student_name  text not null check (char_length(student_name) between 2 and 120),
  student_roll  text check (student_roll is null or char_length(student_roll) <= 40),
  batch_id      uuid references public.batches (id) on delete set null,
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);

create index guest_exam_sessions_access_idx on public.guest_exam_sessions (access_id, created_at desc);
create index guest_exam_sessions_expires_idx on public.guest_exam_sessions (expires_at);

-- Extend attempts so each guest student gets isolated attempt records
alter table public.attempts
  alter column profile_id drop not null;

alter table public.attempts
  add column if not exists guest_session_id uuid references public.guest_exam_sessions (id) on delete cascade,
  add column if not exists guest_name text check (guest_name is null or char_length(guest_name) <= 120),
  add column if not exists guest_roll text check (guest_roll is null or char_length(guest_roll) <= 40),
  add column if not exists shared_access_id uuid references public.shared_exam_access (id) on delete set null;

alter table public.attempts
  drop constraint if exists attempts_owner_check;

alter table public.attempts
  add constraint attempts_owner_check check (
    (profile_id is not null and guest_session_id is null)
    or (profile_id is null and guest_session_id is not null)
  );

create unique index attempts_guest_exam_no_idx
  on public.attempts (exam_id, guest_session_id, attempt_no)
  where guest_session_id is not null;

create unique index attempts_guest_one_in_progress
  on public.attempts (exam_id, guest_session_id)
  where status = 'in_progress' and guest_session_id is not null;

create index attempts_guest_session_idx
  on public.attempts (guest_session_id, started_at desc)
  where guest_session_id is not null;

create index attempts_shared_access_idx
  on public.attempts (shared_access_id, started_at desc)
  where shared_access_id is not null;

-- ---------------------------------------------------------------------
-- RLS: strict admin-only on shared login & guest session tables
-- ---------------------------------------------------------------------
alter table public.shared_exam_access enable row level security;
alter table public.shared_exam_access_exams enable row level security;
alter table public.guest_exam_sessions enable row level security;

create policy "Admins manage shared exam access select"
  on public.shared_exam_access for select to authenticated
  using (public.is_admin());
create policy "Admins manage shared exam access insert"
  on public.shared_exam_access for insert to authenticated
  with check (public.is_admin());
create policy "Admins manage shared exam access update"
  on public.shared_exam_access for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage shared exam access delete"
  on public.shared_exam_access for delete to authenticated
  using (public.is_admin());

create policy "Admins manage shared exam access exams select"
  on public.shared_exam_access_exams for select to authenticated
  using (public.is_admin());
create policy "Admins manage shared exam access exams insert"
  on public.shared_exam_access_exams for insert to authenticated
  with check (public.is_admin());
create policy "Admins manage shared exam access exams delete"
  on public.shared_exam_access_exams for delete to authenticated
  using (public.is_admin());

create policy "Admins view guest exam sessions"
  on public.guest_exam_sessions for select to authenticated
  using (public.is_admin());
create policy "Admins update guest exam sessions"
  on public.guest_exam_sessions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete guest exam sessions"
  on public.guest_exam_sessions for delete to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------
-- Guest Exam Engine RPCs (service_role only)
-- ---------------------------------------------------------------------

create or replace function public.guest_can_take_exam(p_session uuid, p_exam uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_session public.guest_exam_sessions;
  v_access public.shared_exam_access;
  v_has_explicit boolean;
begin
  select * into v_session from public.guest_exam_sessions where id = p_session;
  if not found or v_session.revoked_at is not null or v_session.expires_at <= now() then
    return false;
  end if;

  select * into v_access from public.shared_exam_access where id = v_session.access_id;
  if not found or not v_access.is_enabled or (v_access.expires_at is not null and v_access.expires_at <= now()) then
    return false;
  end if;

  select exists (select 1 from public.shared_exam_access_exams where access_id = v_access.id)
    into v_has_explicit;

  if v_has_explicit then
    return exists (
      select 1 from public.shared_exam_access_exams sae
      where sae.access_id = v_access.id and sae.exam_id = p_exam
    );
  end if;

  if v_access.batch_id is not null then
    return exists (
      select 1 from public.exam_batches eb
      where eb.exam_id = p_exam and eb.batch_id = v_access.batch_id
    );
  end if;

  return false;
end;
$$;

create or replace function public.guest_start_attempt(p_session uuid, p_exam uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session public.guest_exam_sessions;
  v_access public.shared_exam_access;
  v_exam public.exams;
  v_existing public.attempts;
  v_used integer;
  v_limit integer;
  v_order uuid[];
  v_options jsonb := '{}'::jsonb;
  v_id uuid;
begin
  select * into v_session from public.guest_exam_sessions where id = p_session;
  if not found or v_session.revoked_at is not null or v_session.expires_at <= now() then
    raise exception 'Guest session has expired. Please log in again.';
  end if;

  select * into v_access from public.shared_exam_access where id = v_session.access_id;
  if not found or not v_access.is_enabled or (v_access.expires_at is not null and v_access.expires_at <= now()) then
    raise exception 'Shared exam access is currently disabled';
  end if;

  select * into v_exam from public.exams where id = p_exam;
  if not found or v_exam.status <> 'published' then
    raise exception 'This exam is not available';
  end if;

  if not public.guest_can_take_exam(p_session, p_exam) then
    raise exception 'This exam is not enabled for your batch login';
  end if;

  select * into v_existing from public.attempts
    where exam_id = p_exam and guest_session_id = p_session and status = 'in_progress'
    for update;
  if found then
    if v_existing.expires_at > now() then
      return v_existing.id;
    end if;
    perform public.finalize_attempt(v_existing.id, 'auto_submitted');
  end if;

  if v_exam.start_at is not null and now() < v_exam.start_at then
    raise exception 'This exam has not started yet';
  end if;
  if v_exam.end_at is not null and now() >= v_exam.end_at then
    raise exception 'This exam has ended';
  end if;

  v_limit := least(v_exam.max_attempts, v_access.attempt_limit);
  select count(*) into v_used from public.attempts where exam_id = p_exam and guest_session_id = p_session;
  if v_used >= v_limit then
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

  insert into public.attempts (
    exam_id, profile_id, guest_session_id, guest_name, guest_roll, shared_access_id,
    attempt_no, expires_at, question_order, option_orders
  )
  values (
    p_exam, null, p_session, v_session.student_name, v_session.student_roll, v_access.id,
    v_used + 1,
    least(
      now() + make_interval(mins => v_exam.duration_minutes),
      coalesce(v_exam.end_at, 'infinity'::timestamptz),
      coalesce(v_access.expires_at, 'infinity'::timestamptz)
    ),
    v_order, v_options
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.guest_get_attempt_paper(p_session uuid, p_attempt uuid)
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
  select * into v_attempt from public.attempts where id = p_attempt and guest_session_id = p_session;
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
  if not public.guest_can_take_exam(p_session, v_attempt.exam_id) then
    raise exception 'Shared exam access is no longer active';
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

create or replace function public.guest_save_answers(p_session uuid, p_attempt uuid, p_answers jsonb)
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
  select * into v_attempt from public.attempts where id = p_attempt and guest_session_id = p_session;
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
  if not public.guest_can_take_exam(p_session, v_attempt.exam_id) then
    raise exception 'Shared exam access is no longer active';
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

-- Update existing get_attempt_result so both student & admin (including guest attempts) work seamlessly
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
  if v_attempt.profile_id is not null then
    select batch_id into v_batch from public.profiles where id = v_attempt.profile_id;
  else
    select batch_id into v_batch from public.guest_exam_sessions where id = v_attempt.guest_session_id;
  end if;
  v_total := cardinality(v_attempt.question_order);

  with best as (
    select distinct on (coalesce(a.profile_id, a.guest_session_id))
      coalesce(a.profile_id, a.guest_session_id) as owner_id, a.score
    from public.attempts a
    left join public.profiles p on p.id = a.profile_id
    left join public.guest_exam_sessions gs on gs.id = a.guest_session_id
    where a.exam_id = v_exam.id and a.status <> 'in_progress'
      and (v_batch is null or coalesce(p.batch_id, gs.batch_id) = v_batch)
    order by coalesce(a.profile_id, a.guest_session_id), a.score desc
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

create or replace function public.guest_get_attempt_result(p_session uuid, p_attempt uuid)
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
    where id = p_attempt and guest_session_id = p_session;
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status = 'in_progress' then
    raise exception 'This attempt is not submitted yet';
  end if;
  select * into v_exam from public.exams where id = v_attempt.exam_id;
  select batch_id into v_batch from public.guest_exam_sessions where id = p_session;
  v_total := cardinality(v_attempt.question_order);

  with best as (
    select distinct on (coalesce(a.profile_id, a.guest_session_id))
      coalesce(a.profile_id, a.guest_session_id) as owner_id, a.score
    from public.attempts a
    left join public.profiles p on p.id = a.profile_id
    left join public.guest_exam_sessions gs on gs.id = a.guest_session_id
    where a.exam_id = v_exam.id and a.status <> 'in_progress'
      and (v_batch is null or coalesce(p.batch_id, gs.batch_id) = v_batch)
    order by coalesce(a.profile_id, a.guest_session_id), a.score desc
  )
  select 1 + count(*) filter (where score > v_attempt.score), count(*)
    into v_rank, v_participants
  from best;

  v_show := case v_exam.review_policy
    when 'after_submit' then true
    when 'after_end' then v_exam.end_at is null or now() >= v_exam.end_at
    else false
  end;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'exam_id', v_exam.id,
    'title', v_exam.title,
    'student_name', v_attempt.guest_name,
    'student_roll', v_attempt.guest_roll,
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

create or replace function public.guest_submit_attempt(p_session uuid, p_attempt uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt public.attempts;
begin
  select * into v_attempt from public.attempts where id = p_attempt and guest_session_id = p_session;
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_attempt.status = 'in_progress' then
    perform public.finalize_attempt(
      v_attempt.id,
      case when now() <= v_attempt.expires_at then 'submitted' else 'auto_submitted' end::public.attempt_status
    );
  end if;
  return public.guest_get_attempt_result(p_session, p_attempt);
end;
$$;

-- Also auto-close expired guest attempts when an admin calls finalize_expired_attempts()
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

-- Restrict guest RPCs strictly to service_role (never public/anon/authenticated)
revoke execute on function public.guest_can_take_exam(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.guest_start_attempt(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.guest_get_attempt_paper(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.guest_save_answers(uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.guest_submit_attempt(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.guest_get_attempt_result(uuid, uuid) from public, anon, authenticated;

grant execute on function public.guest_can_take_exam(uuid, uuid) to service_role;
grant execute on function public.guest_start_attempt(uuid, uuid) to service_role;
grant execute on function public.guest_get_attempt_paper(uuid, uuid) to service_role;
grant execute on function public.guest_save_answers(uuid, uuid, jsonb) to service_role;
grant execute on function public.guest_submit_attempt(uuid, uuid) to service_role;
grant execute on function public.guest_get_attempt_result(uuid, uuid) to service_role;
