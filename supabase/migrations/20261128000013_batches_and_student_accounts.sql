-- =====================================================================
-- 13. Batches, Student-ID accounts, registration requests
--
--  * batches: each has its own Student ID format (prefix + zero-padded
--    serial). next_student_id() hands out IDs atomically (row lock).
--  * profiles gets account fields (status, batch, forced password change,
--    single-session id, login lock). Passwords stay in Supabase Auth
--    (bcrypt) and are never readable by anyone.
--  * registration_requests: public "join a batch" form. Pending requests
--    have NO login; an admin approves (account created) or rejects.
--  * batch_enrollments: which batch a student may take exams in.
-- =====================================================================

create type public.batch_status as enum ('active', 'archived');
create type public.account_status as enum ('pending', 'active', 'suspended');
create type public.batch_enrollment_status as enum ('pending', 'active', 'expired');
create type public.request_status as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------------
-- Batches
-- ---------------------------------------------------------------------
create table public.batches (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 2 and 120),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category     public.course_category,
  id_prefix    text not null check (id_prefix ~ '^[A-Z0-9]{1,10}$'),
  id_digits    smallint not null default 3 check (id_digits between 2 and 8),
  next_serial  integer not null default 1 check (next_serial >= 1),
  status       public.batch_status not null default 'active',
  start_date   date,
  end_date     date,
  course_id    uuid references public.courses (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint batches_dates_check check (end_date is null or start_date is null or end_date >= start_date)
);

comment on table public.batches is 'Student groups (HSC 1st/2nd year, Admission). Each has its own Student ID format.';

create unique index batches_id_prefix_key on public.batches (id_prefix);
create index batches_course_id_idx on public.batches (course_id);

create trigger batches_set_updated_at
  before update on public.batches
  for each row execute function public.set_updated_at();

-- A prefix may not start another prefix ("26" vs "2627"): IDs could collide.
create or replace function public.check_batch_prefix()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.batches b
    where b.id <> new.id
      and (b.id_prefix like new.id_prefix || '%' or new.id_prefix like b.id_prefix || '%')
  ) then
    raise exception 'ID prefix % overlaps another batch''s prefix', new.id_prefix;
  end if;
  return new;
end;
$$;

create trigger batches_check_prefix
  before insert or update of id_prefix on public.batches
  for each row execute function public.check_batch_prefix();

-- ---------------------------------------------------------------------
-- next_student_id(batch): prefix + padded serial. The UPDATE locks the
-- batch row, so two admins approving at the same moment never get the
-- same number. Skips any ID already taken. SERVER (service role) ONLY.
-- ---------------------------------------------------------------------
create or replace function public.next_student_id(p_batch uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_digits smallint;
  v_serial integer;
  v_candidate text;
begin
  loop
    update public.batches
      set next_serial = next_serial + 1
      where id = p_batch
      returning id_prefix, id_digits, next_serial - 1
      into v_prefix, v_digits, v_serial;
    if not found then
      raise exception 'Batch not found';
    end if;
    -- Never truncate: 1000 with 3 digits stays "1000".
    v_candidate := v_prefix || case
      when length(v_serial::text) >= v_digits then v_serial::text
      else lpad(v_serial::text, v_digits, '0')
    end;
    exit when not exists (select 1 from public.profiles where student_id = v_candidate);
  end loop;
  return v_candidate;
end;
$$;

revoke execute on function public.next_student_id(uuid) from public, anon, authenticated;
grant execute on function public.next_student_id(uuid) to service_role;

-- ---------------------------------------------------------------------
-- Account fields on profiles
-- ---------------------------------------------------------------------
alter table public.profiles
  add column account_status        public.account_status not null default 'active',
  add column batch_id              uuid references public.batches (id) on delete set null,
  add column contact_email         text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column must_change_password  boolean not null default false,
  add column last_login_at         timestamptz,
  add column active_session_id     uuid,
  add column failed_login_count    smallint not null default 0,
  add column locked_until          timestamptz;

create index profiles_batch_id_idx on public.profiles (batch_id);

-- New users: accounts created by the server put trusted values in
-- raw_app_meta_data (only the service role can set it). Public sign-up
-- data (raw_user_meta_data) is still only used for name/phone/college.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, full_name, phone, college, student_id, batch_id, contact_email, must_change_password)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    left(new.raw_user_meta_data ->> 'phone', 20),
    left(new.raw_user_meta_data ->> 'college', 160),
    coalesce(nullif(v_app ->> 'student_id', ''), public.generate_student_id()),
    nullif(v_app ->> 'batch_id', '')::uuid,
    nullif(v_app ->> 'contact_email', ''),
    coalesce((v_app ->> 'must_change_password')::boolean, false)
  );
  return new;
end;
$$;

-- Students may edit their name/phone/college only. Account, security and
-- login fields change only through the server (service role) or an admin.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.student_id is distinct from old.student_id then
    raise exception 'Student ID cannot be changed';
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

-- ---------------------------------------------------------------------
-- Registration requests (public form -> admin approval)
-- ---------------------------------------------------------------------
create table public.registration_requests (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null check (char_length(full_name) between 3 and 120),
  phone           text not null check (phone ~ '^01[3-9][0-9]{8}$'),
  email           text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  college         text check (char_length(college) <= 160),
  batch_id        uuid not null references public.batches (id) on delete cascade,
  payment_method  public.payment_method,
  transaction_id  text check (char_length(transaction_id) <= 40),
  status          public.request_status not null default 'pending',
  profile_id      uuid references public.profiles (id) on delete set null,
  reviewed_by     uuid references public.profiles (id) on delete set null,
  reviewed_at     timestamptz,
  admin_note      text check (char_length(admin_note) <= 500),
  created_at      timestamptz not null default now()
);

create index registration_requests_status_idx on public.registration_requests (status, created_at desc);
create index registration_requests_batch_id_idx on public.registration_requests (batch_id);
create index registration_requests_phone_idx on public.registration_requests (phone);
create index registration_requests_profile_id_idx on public.registration_requests (profile_id);
create index registration_requests_reviewed_by_idx on public.registration_requests (reviewed_by);

-- Public entry point (anon). Validates input and limits spam: at most
-- 3 pending requests per phone number.
create or replace function public.submit_registration(
  p_full_name text, p_phone text, p_email text, p_college text,
  p_batch uuid, p_payment_method public.payment_method, p_transaction_id text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.batches where id = p_batch and status = 'active') then
    raise exception 'This batch is not open for registration';
  end if;
  if (select count(*) from public.registration_requests where phone = p_phone and status = 'pending') >= 3 then
    raise exception 'A request with this phone number is already pending';
  end if;
  insert into public.registration_requests (full_name, phone, email, college, batch_id, payment_method, transaction_id)
  values (trim(p_full_name), p_phone, nullif(lower(trim(p_email)), ''), nullif(trim(p_college), ''),
          p_batch, p_payment_method, nullif(upper(trim(p_transaction_id)), ''))
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.submit_registration(text, text, text, text, uuid, public.payment_method, text) from public;
grant execute on function public.submit_registration(text, text, text, text, uuid, public.payment_method, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Batch enrollments
-- ---------------------------------------------------------------------
create table public.batch_enrollments (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  batch_id        uuid not null references public.batches (id) on delete cascade,
  status          public.batch_enrollment_status not null default 'pending',
  expires_at      timestamptz,
  payment_method  public.payment_method,
  transaction_id  text check (char_length(transaction_id) <= 40),
  approved_by     uuid references public.profiles (id) on delete set null,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (profile_id, batch_id)
);

create index batch_enrollments_batch_id_idx on public.batch_enrollments (batch_id, status);
create index batch_enrollments_approved_by_idx on public.batch_enrollments (approved_by);

create trigger batch_enrollments_set_updated_at
  before update on public.batch_enrollments
  for each row execute function public.set_updated_at();

-- True when the logged-in student is active and has a current, active
-- enrollment in the batch.
create or replace function public.has_batch_access(p_batch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.batch_enrollments e
    join public.profiles p on p.id = e.profile_id
    where e.profile_id = (select auth.uid())
      and e.batch_id = p_batch
      and e.status = 'active'
      and (e.expires_at is null or e.expires_at > now())
      and p.account_status = 'active'
  );
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.batches enable row level security;
alter table public.registration_requests enable row level security;
alter table public.batch_enrollments enable row level security;

create policy "Anyone can view active batches; admins view all"
  on public.batches for select to anon, authenticated
  using (status = 'active' or public.is_admin());
create policy "Admins can insert batches"
  on public.batches for insert to authenticated with check (public.is_admin());
create policy "Admins can update batches"
  on public.batches for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can delete batches"
  on public.batches for delete to authenticated using (public.is_admin());

-- Requests: admins only (the public uses submit_registration()).
create policy "Admins can view registration requests"
  on public.registration_requests for select to authenticated using (public.is_admin());
create policy "Admins can update registration requests"
  on public.registration_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can delete registration requests"
  on public.registration_requests for delete to authenticated using (public.is_admin());

create policy "Students view own batch enrollments; admins view all"
  on public.batch_enrollments for select to authenticated
  using (profile_id = (select auth.uid()) or public.is_admin());
create policy "Admins can insert batch enrollments"
  on public.batch_enrollments for insert to authenticated with check (public.is_admin());
create policy "Admins can update batch enrollments"
  on public.batch_enrollments for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins can delete batch enrollments"
  on public.batch_enrollments for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- Default batches (all editable in Admin > Batches)
-- ---------------------------------------------------------------------
insert into public.batches (name, slug, category, id_prefix, id_digits) values
  ('Admission Batch', 'admission', 'admission', 'SE25', 3),
  ('HSC 2nd Year (HSC 2027)', 'hsc-2027', 'hsc_2nd', '2627', 3),
  ('HSC 1st Year (HSC 2028)', 'hsc-2028', 'hsc_1st', '2628', 3)
on conflict (slug) do nothing;
