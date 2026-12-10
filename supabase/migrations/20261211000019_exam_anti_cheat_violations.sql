-- =====================================================================
-- 19. Exam Anti-Cheating / Tab-Switching Detection & Violation Tracking
--
-- Rules enforced server-side & atomically inside PostgreSQL:
--  * 1st tab switch  -> recorded in exam_violations, warning only (1/2),
--                       exam remains in_progress.
--  * 2nd tab switch  -> recorded in exam_violations, latest answers saved,
--                       attempt atomically finalized as 'auto_submitted'
--                       with auto_submitted_reason = 'tab_switch_limit'.
--  * Idempotency     -> duplicate requests with the same (attempt_id, event_id)
--                       return the recorded outcome without incrementing again.
--  * RLS             -> students can read only their own violations and
--                       can never insert, update, or delete violation logs
--                       or modify tab_switch_count directly.
-- =====================================================================

-- 1. Extend public.attempts with violation tracking columns
alter table public.attempts
  add column if not exists tab_switch_count smallint not null default 0 check (tab_switch_count >= 0),
  add column if not exists auto_submitted_reason text check (auto_submitted_reason in ('time_expired', 'tab_switch_limit')),
  add column if not exists last_violation_at timestamptz;

create index if not exists attempts_violations_idx
  on public.attempts (tab_switch_count desc, started_at desc)
  where tab_switch_count > 0;

-- 2. Create public.exam_violations event log
create table if not exists public.exam_violations (
  id                uuid primary key default gen_random_uuid(),
  attempt_id        uuid not null references public.attempts (id) on delete cascade,
  exam_id           uuid not null references public.exams (id) on delete cascade,
  profile_id        uuid references public.profiles (id) on delete set null,
  guest_session_id  uuid references public.guest_exam_sessions (id) on delete set null,
  event_id          text not null check (char_length(event_id) between 8 and 100),
  event_type        text not null default 'visibility_hidden' check (event_type in ('visibility_hidden', 'window_blur')),
  violation_number  smallint not null check (violation_number >= 1),
  action_taken      text not null check (action_taken in ('warning', 'auto_submitted')),
  created_at        timestamptz not null default now(),
  unique (attempt_id, event_id)
);

create index if not exists exam_violations_attempt_idx
  on public.exam_violations (attempt_id, created_at desc);

create index if not exists exam_violations_exam_idx
  on public.exam_violations (exam_id, created_at desc);

create index if not exists exam_violations_created_idx
  on public.exam_violations (created_at desc);

-- Strict RLS: read-only for admin and own student profile; writes ONLY via SECURITY DEFINER / service_role
alter table public.exam_violations enable row level security;

drop policy if exists exam_violations_select_admin on public.exam_violations;
create policy exam_violations_select_admin
  on public.exam_violations
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists exam_violations_select_own on public.exam_violations;
create policy exam_violations_select_own
  on public.exam_violations
  for select
  to authenticated
  using (profile_id = (select auth.uid()));

-- 3. Keep finalize_attempt preserving tab_switch_limit if already set, else default time_expired on auto_submitted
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
    submitted_at = case
      when p_status = 'auto_submitted' and auto_submitted_reason = 'tab_switch_limit' then now()
      when p_status = 'auto_submitted' then least(now(), expires_at)
      else now()
    end,
    auto_submitted_reason = coalesce(
      auto_submitted_reason,
      case when p_status = 'auto_submitted' then 'time_expired' else null end
    ),
    correct_count = v_correct,
    wrong_count = v_wrong,
    skipped_count = greatest(cardinality(question_order) - v_correct - v_wrong, 0),
    score = v_correct * v_marks - v_wrong * v_negative
  where id = p_attempt;
end;
$$;

-- 4. Update save_answers & guest_save_answers to safely deduplicate question IDs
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

  with dedup as (
    select distinct on ((x.val ->> 'q')::uuid)
      (x.val ->> 'q')::uuid as qid,
      nullif(upper(x.val ->> 'o'), '') as opt,
      coalesce((x.val ->> 'm')::boolean, false) as marked
    from jsonb_array_elements(p_answers) with ordinality as x(val, ord)
    where (x.val ->> 'q')::uuid = any (v_attempt.question_order)
    order by (x.val ->> 'q')::uuid, x.ord desc
  )
  insert into public.attempt_answers (attempt_id, question_id, selected_option, marked_for_review, updated_at)
  select p_attempt, qid, opt, marked, now() from dedup
  on conflict (attempt_id, question_id) do update
    set selected_option = excluded.selected_option,
        marked_for_review = excluded.marked_for_review,
        updated_at = now();
  get diagnostics v_saved = row_count;
  return jsonb_build_object('ok', true, 'saved', v_saved, 'server_now', now());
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

  with dedup as (
    select distinct on ((x.val ->> 'q')::uuid)
      (x.val ->> 'q')::uuid as qid,
      nullif(upper(x.val ->> 'o'), '') as opt,
      coalesce((x.val ->> 'm')::boolean, false) as marked
    from jsonb_array_elements(p_answers) with ordinality as x(val, ord)
    where (x.val ->> 'q')::uuid = any (v_attempt.question_order)
    order by (x.val ->> 'q')::uuid, x.ord desc
  )
  insert into public.attempt_answers (attempt_id, question_id, selected_option, marked_for_review, updated_at)
  select p_attempt, qid, opt, marked, now() from dedup
  on conflict (attempt_id, question_id) do update
    set selected_option = excluded.selected_option,
        marked_for_review = excluded.marked_for_review,
        updated_at = now();
  get diagnostics v_saved = row_count;
  return jsonb_build_object('ok', true, 'saved', v_saved, 'server_now', now());
end;
$$;

-- 5. Update get_attempt_paper & guest_get_attempt_paper to expose authoritative tab_switch_count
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
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', 'auto_submitted',
      'tab_switch_count', v_attempt.tab_switch_count,
      'auto_submitted_reason', coalesce(v_attempt.auto_submitted_reason, 'time_expired')
    );
  end if;
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'tab_switch_count', v_attempt.tab_switch_count,
      'auto_submitted_reason', v_attempt.auto_submitted_reason
    );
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
    'tab_switch_count', v_attempt.tab_switch_count,
    'auto_submitted_reason', v_attempt.auto_submitted_reason,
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
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', 'auto_submitted',
      'tab_switch_count', v_attempt.tab_switch_count,
      'auto_submitted_reason', coalesce(v_attempt.auto_submitted_reason, 'time_expired')
    );
  end if;
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'tab_switch_count', v_attempt.tab_switch_count,
      'auto_submitted_reason', v_attempt.auto_submitted_reason
    );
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
    'tab_switch_count', v_attempt.tab_switch_count,
    'auto_submitted_reason', v_attempt.auto_submitted_reason,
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

-- 6. Update get_attempt_result & guest_get_attempt_result to return violation fields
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
    'tab_switch_count', v_attempt.tab_switch_count,
    'auto_submitted_reason', v_attempt.auto_submitted_reason,
    'last_violation_at', v_attempt.last_violation_at,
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
    'tab_switch_count', v_attempt.tab_switch_count,
    'auto_submitted_reason', v_attempt.auto_submitted_reason,
    'last_violation_at', v_attempt.last_violation_at,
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

-- 7. Atomic, idempotent violation RPC for authenticated students
create or replace function public.record_tab_violation(
  p_attempt uuid,
  p_event_id text,
  p_event_type text default 'visibility_hidden',
  p_answers jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event_id text := trim(coalesce(p_event_id, ''));
  v_attempt public.attempts;
  v_existing public.exam_violations;
  v_new_count smallint;
  v_action text;
begin
  if char_length(v_event_id) < 8 or char_length(v_event_id) > 100 then
    raise exception 'Invalid event ID';
  end if;
  if p_event_type not in ('visibility_hidden', 'window_blur') then
    raise exception 'Invalid event type';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 500 then
    raise exception 'Invalid answers';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt and profile_id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  -- Idempotency check: duplicate event_id returns previous result without incrementing again
  select * into v_existing
  from public.exam_violations
  where attempt_id = p_attempt and event_id = v_event_id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'violation_count', v_attempt.tab_switch_count,
      'action', v_existing.action_taken,
      'status', v_attempt.status,
      'auto_submitted', v_attempt.status <> 'in_progress',
      'auto_submitted_reason', v_attempt.auto_submitted_reason,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  -- Already finalized before this event arrived
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'ok', true,
      'duplicate', false,
      'violation_count', v_attempt.tab_switch_count,
      'action', 'auto_submitted',
      'status', v_attempt.status,
      'auto_submitted', true,
      'auto_submitted_reason', v_attempt.auto_submitted_reason,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  -- If timer already expired, finalize due to time_expired
  if now() > v_attempt.expires_at then
    perform public.finalize_attempt(v_attempt.id, 'auto_submitted');
    select * into v_attempt from public.attempts where id = p_attempt;
    return jsonb_build_object(
      'ok', true,
      'duplicate', false,
      'violation_count', v_attempt.tab_switch_count,
      'action', 'auto_submitted',
      'status', v_attempt.status,
      'auto_submitted', true,
      'auto_submitted_reason', v_attempt.auto_submitted_reason,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  if not public.can_take_exam(v_attempt.exam_id) then
    raise exception 'You no longer have access to this exam';
  end if;

  -- Persist latest available answers atomically inside the same transaction
  if jsonb_array_length(p_answers) > 0 then
    with dedup as (
      select distinct on ((x.val ->> 'q')::uuid)
        (x.val ->> 'q')::uuid as qid,
        nullif(upper(x.val ->> 'o'), '') as opt,
        coalesce((x.val ->> 'm')::boolean, false) as marked
      from jsonb_array_elements(p_answers) with ordinality as x(val, ord)
      where (x.val ->> 'q')::uuid = any (v_attempt.question_order)
      order by (x.val ->> 'q')::uuid, x.ord desc
    )
    insert into public.attempt_answers (attempt_id, question_id, selected_option, marked_for_review, updated_at)
    select p_attempt, qid, opt, marked, now() from dedup
    on conflict (attempt_id, question_id) do update
      set selected_option = excluded.selected_option,
          marked_for_review = excluded.marked_for_review,
          updated_at = now();
  end if;

  v_new_count := v_attempt.tab_switch_count + 1;
  v_action := case when v_new_count >= 2 then 'auto_submitted' else 'warning' end;

  insert into public.exam_violations (
    attempt_id, exam_id, profile_id, guest_session_id,
    event_id, event_type, violation_number, action_taken
  )
  values (
    v_attempt.id, v_attempt.exam_id, v_attempt.profile_id, v_attempt.guest_session_id,
    v_event_id, p_event_type, v_new_count, v_action
  );

  update public.attempts
  set tab_switch_count = v_new_count,
      last_violation_at = now()
  where id = v_attempt.id;

  if v_new_count >= 2 then
    update public.attempts
    set auto_submitted_reason = 'tab_switch_limit'
    where id = v_attempt.id;

    perform public.finalize_attempt(v_attempt.id, 'auto_submitted');
  end if;

  select * into v_attempt from public.attempts where id = p_attempt;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'violation_count', v_attempt.tab_switch_count,
    'action', v_action,
    'status', v_attempt.status,
    'auto_submitted', v_attempt.status <> 'in_progress',
    'auto_submitted_reason', v_attempt.auto_submitted_reason,
    'submitted_at', v_attempt.submitted_at
  );
end;
$$;

-- 8. Atomic, idempotent violation RPC for shared batch guest exams (service_role only)
create or replace function public.guest_record_tab_violation(
  p_session uuid,
  p_attempt uuid,
  p_event_id text,
  p_event_type text default 'visibility_hidden',
  p_answers jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event_id text := trim(coalesce(p_event_id, ''));
  v_attempt public.attempts;
  v_existing public.exam_violations;
  v_new_count smallint;
  v_action text;
begin
  if char_length(v_event_id) < 8 or char_length(v_event_id) > 100 then
    raise exception 'Invalid event ID';
  end if;
  if p_event_type not in ('visibility_hidden', 'window_blur') then
    raise exception 'Invalid event type';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 500 then
    raise exception 'Invalid answers';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt and guest_session_id = p_session
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  select * into v_existing
  from public.exam_violations
  where attempt_id = p_attempt and event_id = v_event_id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'violation_count', v_attempt.tab_switch_count,
      'action', v_existing.action_taken,
      'status', v_attempt.status,
      'auto_submitted', v_attempt.status <> 'in_progress',
      'auto_submitted_reason', v_attempt.auto_submitted_reason,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'ok', true,
      'duplicate', false,
      'violation_count', v_attempt.tab_switch_count,
      'action', 'auto_submitted',
      'status', v_attempt.status,
      'auto_submitted', true,
      'auto_submitted_reason', v_attempt.auto_submitted_reason,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  if now() > v_attempt.expires_at then
    perform public.finalize_attempt(v_attempt.id, 'auto_submitted');
    select * into v_attempt from public.attempts where id = p_attempt;
    return jsonb_build_object(
      'ok', true,
      'duplicate', false,
      'violation_count', v_attempt.tab_switch_count,
      'action', 'auto_submitted',
      'status', v_attempt.status,
      'auto_submitted', true,
      'auto_submitted_reason', v_attempt.auto_submitted_reason,
      'submitted_at', v_attempt.submitted_at
    );
  end if;

  if not public.guest_can_take_exam(p_session, v_attempt.exam_id) then
    raise exception 'Shared exam access is no longer active';
  end if;

  if jsonb_array_length(p_answers) > 0 then
    with dedup as (
      select distinct on ((x.val ->> 'q')::uuid)
        (x.val ->> 'q')::uuid as qid,
        nullif(upper(x.val ->> 'o'), '') as opt,
        coalesce((x.val ->> 'm')::boolean, false) as marked
      from jsonb_array_elements(p_answers) with ordinality as x(val, ord)
      where (x.val ->> 'q')::uuid = any (v_attempt.question_order)
      order by (x.val ->> 'q')::uuid, x.ord desc
    )
    insert into public.attempt_answers (attempt_id, question_id, selected_option, marked_for_review, updated_at)
    select p_attempt, qid, opt, marked, now() from dedup
    on conflict (attempt_id, question_id) do update
      set selected_option = excluded.selected_option,
          marked_for_review = excluded.marked_for_review,
          updated_at = now();
  end if;

  v_new_count := v_attempt.tab_switch_count + 1;
  v_action := case when v_new_count >= 2 then 'auto_submitted' else 'warning' end;

  insert into public.exam_violations (
    attempt_id, exam_id, profile_id, guest_session_id,
    event_id, event_type, violation_number, action_taken
  )
  values (
    v_attempt.id, v_attempt.exam_id, v_attempt.profile_id, v_attempt.guest_session_id,
    v_event_id, p_event_type, v_new_count, v_action
  );

  update public.attempts
  set tab_switch_count = v_new_count,
      last_violation_at = now()
  where id = v_attempt.id;

  if v_new_count >= 2 then
    update public.attempts
    set auto_submitted_reason = 'tab_switch_limit'
    where id = v_attempt.id;

    perform public.finalize_attempt(v_attempt.id, 'auto_submitted');
  end if;

  select * into v_attempt from public.attempts where id = p_attempt;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'violation_count', v_attempt.tab_switch_count,
    'action', v_action,
    'status', v_attempt.status,
    'auto_submitted', v_attempt.status <> 'in_progress',
    'auto_submitted_reason', v_attempt.auto_submitted_reason,
    'submitted_at', v_attempt.submitted_at
  );
end;
$$;

-- Restrict RPC execute privileges strictly
revoke execute on function public.record_tab_violation(uuid, text, text, jsonb) from public, anon;
grant execute on function public.record_tab_violation(uuid, text, text, jsonb) to authenticated;

revoke execute on function public.guest_record_tab_violation(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.guest_record_tab_violation(uuid, uuid, text, text, jsonb) to service_role;
