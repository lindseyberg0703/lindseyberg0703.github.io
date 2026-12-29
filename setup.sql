-- Mijn planner: database klaarzetten.
-- Plak dit in Supabase bij "SQL Editor" en klik op "Run". Je hoeft dit maar één keer te doen.

create table if not exists public.docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  app text not null,
  path text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, app, path)
);

alter table public.docs enable row level security;

drop policy if exists "alleen eigen gegevens" on public.docs;
create policy "alleen eigen gegevens" on public.docs
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- live bijwerken op al je apparaten
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- foto's: een privé-map per gebruiker
insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
  on conflict (id) do nothing;

drop policy if exists "eigen fotos lezen" on storage.objects;
drop policy if exists "eigen fotos toevoegen" on storage.objects;
drop policy if exists "eigen fotos wijzigen" on storage.objects;
drop policy if exists "eigen fotos verwijderen" on storage.objects;
create policy "eigen fotos lezen" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "eigen fotos toevoegen" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "eigen fotos wijzigen" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "eigen fotos verwijderen" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
