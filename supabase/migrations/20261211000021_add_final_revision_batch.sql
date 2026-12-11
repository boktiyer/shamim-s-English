-- =====================================================================
-- 21. Add 4th batch: HSC Final Revision Batch
--
-- Links to course slug 'hsc2-full-revision' so all 4 homepage courses
-- have a dedicated batch in Admin > Students, Admission & Fees, Exams,
-- and Shared Exam Access.
-- =====================================================================

insert into public.batches (name, slug, category, id_prefix, id_digits, status, course_id)
values (
  'HSC Final Revision Batch',
  'hsc-final-revision',
  'hsc_2nd',
  'REV26',
  3,
  'active',
  (select id from public.courses where slug = 'hsc2-full-revision' limit 1)
)
on conflict (slug) do nothing;

update public.batches b
set course_id = c.id
from public.courses c
where b.slug = 'hsc-final-revision'
  and b.course_id is null
  and c.slug = 'hsc2-full-revision';
