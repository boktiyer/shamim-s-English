-- =====================================================================
-- 16. Buying a course unlocks its batch (exams + batch notices)
--
--  * When a course enrollment becomes ACTIVE (admin approves the payment,
--    SSLCommerz confirms it, or admin grants access), the student gets an
--    active batch enrollment in every active batch linked to that course
--    (batches.course_id) or of the same category (HSC 1st/2nd, Admission).
--  * When the course enrollment stops being active, those batch
--    enrollments expire (unless another active course still covers them).
--  * Publishes the 4 homepage courses so they can actually be bought.
-- =====================================================================

create or replace function public.sync_batch_access_from_course()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category public.course_category;
begin
  select category into v_category from public.courses where id = new.course_id;

  if new.status = 'active' then
    insert into public.batch_enrollments (profile_id, batch_id, status, expires_at, approved_at)
    select new.user_id, b.id, 'active', new.expires_at, now()
    from public.batches b
    where b.status = 'active' and (b.course_id = new.course_id or b.category = v_category)
    on conflict (profile_id, batch_id) do update
      set status = 'active',
          expires_at = case
            when excluded.expires_at is null or public.batch_enrollments.expires_at is null then null
            else greatest(excluded.expires_at, public.batch_enrollments.expires_at)
          end;

    -- Give the student a home batch (used for ranks) if they have none.
    update public.profiles p
      set batch_id = (
        select b.id from public.batches b
        where b.status = 'active' and (b.course_id = new.course_id or b.category = v_category)
        order by (b.course_id = new.course_id) desc nulls last, b.created_at desc
        limit 1)
      where p.id = new.user_id and p.batch_id is null;

  elsif tg_op = 'UPDATE' and old.status = 'active' then
    update public.batch_enrollments be
      set status = 'expired'
      where be.profile_id = new.user_id
        and be.status = 'active'
        and be.batch_id in (
          select b.id from public.batches b where b.course_id = new.course_id or b.category = v_category)
        and not exists (
          select 1
          from public.enrollments e
          join public.courses c on c.id = e.course_id
          join public.batches b2 on b2.id = be.batch_id
          where e.user_id = new.user_id and e.id <> new.id and e.status = 'active'
            and (b2.course_id = c.id or b2.category = c.category));
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_batch_access_from_course() from public, anon, authenticated;

create trigger enrollments_sync_batch_access
  after insert or update of status, expires_at on public.enrollments
  for each row execute function public.sync_batch_access_from_course();

-- ---------------------------------------------------------------------
-- Publish the homepage courses (prices as shown on the site; edit them in
-- Admin > Courses). Existing courses with the same slug are left alone.
-- ---------------------------------------------------------------------
insert into public.courses (slug, title, category, price, original_price, duration_weeks, status, is_featured, published_at) values
  ('hsc-2028-regular-batch', 'HSC 2028 Regular Batch: English Preparation', 'hsc_1st', 8000, 10000, 36, 'published', true, now()),
  ('hsc-2027-regular-batch', 'HSC 2027 Regular Batch: English Preparation', 'hsc_2nd', 8000, 10000, 36, 'published', true, now()),
  ('hsc2-full-revision', 'HSC Final Revision Batch', 'hsc_2nd', 4000, 5000, 14, 'published', false, now()),
  ('admission-varsity-english', 'Medical & Varsity Admission English', 'admission', 5500, 7000, 14, 'published', true, now())
on conflict (slug) do nothing;

-- Link each batch to its main course.
update public.batches b set course_id = c.id
from public.courses c
where b.course_id is null
  and ((b.slug = 'hsc-2028' and c.slug = 'hsc-2028-regular-batch')
    or (b.slug = 'hsc-2027' and c.slug = 'hsc-2027-regular-batch')
    or (b.slug = 'admission' and c.slug = 'admission-varsity-english'));

-- Backfill: students who already have an active course get their batch.
update public.enrollments set status = status where status = 'active';
