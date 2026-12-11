-- =====================================================================
-- 20. Fix Student ID & Batch sync when creating student accounts
--
-- Supabase GoTrue inserts into auth.users first (firing handle_new_user())
-- before raw_app_meta_data is populated in some versions, which caused
-- newly created students to get fallback SE26... IDs and NULL batch_id
-- while the app returned the batch ID (e.g. 2627005).
--
-- This migration adds a service_role-only RPC to atomically finalize
-- student_id, batch_id, contact_email and must_change_password right after
-- auth.admin.createUser(), while keeping protect_profile_fields() locked
-- for students and admins.
-- =====================================================================

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.student_id is distinct from old.student_id then
    if current_setting('app.allow_student_id_init', true) is distinct from 'on' then
      raise exception 'Student ID cannot be changed';
    end if;
  end if;
  if (select auth.uid()) is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Only admins can change user roles';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Email is managed by authentication and cannot be edited here';
    end if;
    if new.account_status is distinct from old.account_status
       or new.batch_id is distinct from old.batch_id
       or new.must_change_password is distinct from old.must_change_password
       or new.last_login_at is distinct from old.last_login_at
       or new.active_session_id is distinct from old.active_session_id
       or new.failed_login_count is distinct from old.failed_login_count
       or new.locked_until is distinct from old.locked_until then
      raise exception 'Only admins can change account settings';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.finalize_created_student_profile(
  p_profile uuid,
  p_student_id text,
  p_batch uuid,
  p_contact_email text default null,
  p_must_change boolean default true
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id text;
begin
  if p_student_id is null or trim(p_student_id) = '' then
    raise exception 'Invalid student ID';
  end if;

  perform set_config('app.allow_student_id_init', 'on', true);

  update public.profiles
  set
    student_id = trim(p_student_id),
    batch_id = p_batch,
    contact_email = nullif(trim(coalesce(p_contact_email, '')), ''),
    must_change_password = coalesce(p_must_change, true)
  where id = p_profile
  returning student_id into v_id;

  if not found then
    raise exception 'Profile not found';
  end if;

  return v_id;
end;
$$;

revoke execute on function public.finalize_created_student_profile(uuid, text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.finalize_created_student_profile(uuid, text, uuid, text, boolean) to service_role;

-- Backfill missing batch_id on existing student profiles from active batch enrollments
-- (Preserves existing student_id values so previously shared credentials stay valid.)
update public.profiles p
set batch_id = be.batch_id
from (
  select distinct on (profile_id) profile_id, batch_id
  from public.batch_enrollments
  where status = 'active'
  order by profile_id, created_at desc
) be
where p.id = be.profile_id
  and p.batch_id is null;
