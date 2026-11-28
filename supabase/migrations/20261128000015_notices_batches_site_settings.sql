-- =====================================================================
-- 15. Batch-targeted notices + editable site settings
-- =====================================================================

-- Notices can target batches. Empty/null = everyone (as before).
alter table public.notices add column batch_ids uuid[];
create index notices_batch_ids_idx on public.notices using gin (batch_ids);

drop policy "View published general notices or notices of enrolled courses" on public.notices;
create policy "View published notices for own courses/batches; admins view all"
  on public.notices for select to anon, authenticated
  using (
    public.is_admin()
    or (
      is_published
      and published_at <= now()
      and (course_id is null or public.is_enrolled(course_id))
      and (
        batch_ids is null or cardinality(batch_ids) = 0
        or exists (select 1 from unnest(batch_ids) as b(id) where public.has_batch_access(b.id))
      )
    )
  );

-- ---------------------------------------------------------------------
-- Site settings: ONE row of public settings (contact, payments, social,
-- stats). The app merges it over the defaults in src/lib/site-config.ts.
-- Never store secrets here: it is publicly readable.
-- ---------------------------------------------------------------------
create table public.site_settings (
  id          smallint primary key default 1 check (id = 1),
  data        jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create index site_settings_updated_by_idx on public.site_settings (updated_by);

create trigger site_settings_set_updated_at
  before update on public.site_settings
  for each row execute function public.set_updated_at();

insert into public.site_settings (id) values (1) on conflict do nothing;

alter table public.site_settings enable row level security;

create policy "Anyone can read site settings"
  on public.site_settings for select to anon, authenticated using (true);
create policy "Admins can update site settings"
  on public.site_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
