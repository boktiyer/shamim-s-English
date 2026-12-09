-- =====================================================================
-- 17. Student admission fee ledger, due tracking, and printable receipts
--
--  * public.student_fee_accounts: custom agreed fee per student/course
--    (standard_fee vs agreed_fee, paid_amount kept in sync by trigger,
--    generated due_amount = greatest(agreed_fee - paid_amount, 0)).
--  * public.fee_receipts: individual payment installments with unique
--    auto-generated invoice/receipt numbers (INV-YY-00001).
-- =====================================================================

create sequence if not exists public.fee_receipt_seq start 1;

create table public.student_fee_accounts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  course_id      uuid references public.courses (id) on delete set null,
  batch_id       uuid references public.batches (id) on delete set null,
  enrollment_id  uuid references public.enrollments (id) on delete set null,
  course_title   text not null,
  standard_fee   numeric(10, 2) not null check (standard_fee >= 0),
  agreed_fee     numeric(10, 2) not null check (agreed_fee >= 0),
  paid_amount    numeric(10, 2) not null default 0 check (paid_amount >= 0),
  due_amount     numeric(10, 2) generated always as (greatest(agreed_fee - paid_amount, 0)) stored,
  due_date       date,
  notes          text,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index student_fee_accounts_user_idx
  on public.student_fee_accounts (user_id, created_at desc);

create index student_fee_accounts_due_idx
  on public.student_fee_accounts (due_amount desc, due_date asc)
  where due_amount > 0;

create index student_fee_accounts_course_idx
  on public.student_fee_accounts (course_id);

create index student_fee_accounts_batch_idx
  on public.student_fee_accounts (batch_id);

alter table public.student_fee_accounts enable row level security;

create trigger student_fee_accounts_set_updated_at
  before update on public.student_fee_accounts
  for each row execute function public.set_updated_at();

create table public.fee_receipts (
  id              uuid primary key default gen_random_uuid(),
  receipt_no      text not null unique,
  fee_account_id  uuid not null references public.student_fee_accounts (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  amount          numeric(10, 2) not null check (amount > 0),
  method          public.payment_method not null default 'cash',
  transaction_id  text,
  notes           text,
  received_by     uuid references public.profiles (id) on delete set null,
  paid_at         timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

create index fee_receipts_account_idx
  on public.fee_receipts (fee_account_id, paid_at desc);

create index fee_receipts_user_idx
  on public.fee_receipts (user_id, paid_at desc);

create index fee_receipts_paid_at_idx
  on public.fee_receipts (paid_at desc);

alter table public.fee_receipts enable row level security;

-- Force receipt.user_id = parent account.user_id and auto-generate INV-YY-00001
create or replace function public.prepare_fee_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  select user_id into v_user_id
  from public.student_fee_accounts
  where id = new.fee_account_id;

  if v_user_id is null then
    raise exception 'Fee account not found';
  end if;

  new.user_id := v_user_id;

  if new.receipt_no is null or btrim(new.receipt_no) = '' then
    new.receipt_no := 'INV-' || to_char(coalesce(new.paid_at, now()), 'YY') || '-' ||
      lpad(nextval('public.fee_receipt_seq')::text, 5, '0');
  end if;

  return new;
end;
$$;

revoke execute on function public.prepare_fee_receipt() from public, anon, authenticated;

create trigger fee_receipts_prepare
  before insert on public.fee_receipts
  for each row execute function public.prepare_fee_receipt();

-- Keep student_fee_accounts.paid_amount synced whenever receipts change
create or replace function public.sync_student_fee_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    update public.student_fee_accounts
    set paid_amount = coalesce((
      select sum(r.amount)
      from public.fee_receipts r
      where r.fee_account_id = new.fee_account_id
    ), 0)
    where id = new.fee_account_id;
  end if;

  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.fee_account_id is distinct from new.fee_account_id) then
    update public.student_fee_accounts
    set paid_amount = coalesce((
      select sum(r.amount)
      from public.fee_receipts r
      where r.fee_account_id = old.fee_account_id
    ), 0)
    where id = old.fee_account_id;
  end if;

  return null;
end;
$$;

revoke execute on function public.sync_student_fee_paid() from public, anon, authenticated;

create trigger fee_receipts_sync_paid
  after insert or update or delete on public.fee_receipts
  for each row execute function public.sync_student_fee_paid();

-- ---------- RLS Policies ----------
create policy "Students view own fee accounts; admins view all"
  on public.student_fee_accounts for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin());

create policy "Admins manage fee accounts insert"
  on public.student_fee_accounts for insert
  to authenticated
  with check (public.is_admin());

create policy "Admins manage fee accounts update"
  on public.student_fee_accounts for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins manage fee accounts delete"
  on public.student_fee_accounts for delete
  to authenticated
  using (public.is_admin());

create policy "Students view own fee receipts; admins view all"
  on public.fee_receipts for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin());

create policy "Admins manage fee receipts insert"
  on public.fee_receipts for insert
  to authenticated
  with check (public.is_admin());

create policy "Admins manage fee receipts update"
  on public.fee_receipts for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins manage fee receipts delete"
  on public.fee_receipts for delete
  to authenticated
  using (public.is_admin());
