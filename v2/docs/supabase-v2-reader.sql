-- COMMERCEbox V2 — compte lecteur (lecture seule)
-- Projet Supabase V2 uniquement. Ne touche PAS aux tables V1 (coffre_snapshots / coffre_parts).
-- À exécuter APRÈS avoir créé le compte lecteur dans Authentication.
-- Rejouable (idempotent). L’app V2 n’a pas besoin d’être mise à jour.
--
-- AVANT DE LANCER : remplacez les deux placeholders ci-dessous.
--   lecteur        = e-mail OU uuid du compte lecteur (pas le compte d’Alain)
--   propriétaire   = e-mail OU uuid du compte qui utilise l’app V2
-- Ne collez jamais le mot de passe ici.

-- ========== PLACEHOLDERS — à remplacer ==========
-- lecteur      : REMPLACER_PAR_EMAIL_OU_UUID_LECTEUR
-- propriétaire : REMPLACER_PAR_EMAIL_OU_UUID_PROPRIETAIRE
-- ===============================================

-- 1) Table d’autorisation : un lecteur → un propriétaire
create table if not exists public.v2_read_grants (
  reader_id uuid primary key references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint v2_read_grants_distinct check (reader_id <> owner_id)
);

create index if not exists v2_read_grants_owner_idx on public.v2_read_grants (owner_id);

alter table public.v2_read_grants enable row level security;

-- 2) Helpers (auth.uid() = compte connecté)
create or replace function public.v2_is_reader()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.v2_read_grants g
    where g.reader_id = auth.uid()
  );
$$;

create or replace function public.v2_reader_owner_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select g.owner_id
  from public.v2_read_grants g
  where g.reader_id = auth.uid()
  limit 1;
$$;

revoke all on function public.v2_is_reader() from public;
revoke all on function public.v2_reader_owner_id() from public;
grant execute on function public.v2_is_reader() to authenticated;
grant execute on function public.v2_reader_owner_id() to authenticated;

-- 3) Droits table : le lecteur peut seulement SELECT
revoke all on table public.v2_read_grants from public, anon, authenticated;
grant select on table public.v2_read_grants to authenticated;

drop policy if exists "v2_read_grants_select_own" on public.v2_read_grants;
create policy "v2_read_grants_select_own" on public.v2_read_grants
  for select using (auth.uid() = reader_id or auth.uid() = owner_id);

-- 4) SELECT propriétaire : le lecteur voit uniquement les lignes d’Alain
drop policy if exists "v2_store_select_reader" on public.v2_store;
drop policy if exists "v2_parts_select_reader" on public.v2_parts;

create policy "v2_store_select_reader" on public.v2_store
  for select using (
    exists (
      select 1
      from public.v2_read_grants g
      where g.reader_id = auth.uid()
        and g.owner_id = v2_store.user_id
    )
  );

create policy "v2_parts_select_reader" on public.v2_parts
  for select using (
    exists (
      select 1
      from public.v2_read_grants g
      where g.reader_id = auth.uid()
        and g.owner_id = v2_parts.user_id
    )
  );

-- 5) Écriture : le propriétaire garde INSERT/UPDATE/DELETE sur SES lignes.
--    Un compte lecteur ne peut rien écrire, même sur une ligne à son nom.
--    Les policies SELECT « own » d’origine restent en place.
drop policy if exists "v2_store_insert_own" on public.v2_store;
drop policy if exists "v2_store_update_own" on public.v2_store;
drop policy if exists "v2_store_delete_own" on public.v2_store;
drop policy if exists "v2_parts_insert_own" on public.v2_parts;
drop policy if exists "v2_parts_update_own" on public.v2_parts;
drop policy if exists "v2_parts_delete_own" on public.v2_parts;

create policy "v2_store_insert_own" on public.v2_store
  for insert with check (auth.uid() = user_id and not public.v2_is_reader());
create policy "v2_store_update_own" on public.v2_store
  for update using (auth.uid() = user_id and not public.v2_is_reader())
  with check (auth.uid() = user_id and not public.v2_is_reader());
create policy "v2_store_delete_own" on public.v2_store
  for delete using (auth.uid() = user_id and not public.v2_is_reader());

create policy "v2_parts_insert_own" on public.v2_parts
  for insert with check (auth.uid() = user_id and not public.v2_is_reader());
create policy "v2_parts_update_own" on public.v2_parts
  for update using (auth.uid() = user_id and not public.v2_is_reader())
  with check (auth.uid() = user_id and not public.v2_is_reader());
create policy "v2_parts_delete_own" on public.v2_parts
  for delete using (auth.uid() = user_id and not public.v2_is_reader());

-- 6) Filet de sécurité : même si une policy était trop large, le lecteur ne peut
--    ni écrire v2_store / v2_parts, ni toucher active_device_id / heartbeat_at.
create or replace function public.v2_forbid_reader_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.v2_is_reader() then
    raise exception 'compte lecteur : écriture interdite (lecture seule, pas de verrou appareil)';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists v2_store_forbid_reader_write on public.v2_store;
create trigger v2_store_forbid_reader_write
  before insert or update or delete on public.v2_store
  for each row execute function public.v2_forbid_reader_write();

drop trigger if exists v2_parts_forbid_reader_write on public.v2_parts;
create trigger v2_parts_forbid_reader_write
  before insert or update or delete on public.v2_parts
  for each row execute function public.v2_forbid_reader_write();

-- 7) Enregistrer le lecteur (placeholders à remplacer)
do $$
declare
  lecteur_ref text := 'REMPLACER_PAR_EMAIL_OU_UUID_LECTEUR';
  proprietaire_ref text := 'REMPLACER_PAR_EMAIL_OU_UUID_PROPRIETAIRE';
  lecteur_id uuid;
  proprietaire_id uuid;
begin
  if lecteur_ref like 'REMPLACER_%' or proprietaire_ref like 'REMPLACER_%' then
    raise exception 'Remplacez REMPLACER_PAR_EMAIL_OU_UUID_LECTEUR et REMPLACER_PAR_EMAIL_OU_UUID_PROPRIETAIRE avant d''exécuter ce SQL.';
  end if;

  if lecteur_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    lecteur_id := lecteur_ref::uuid;
  else
    select u.id into lecteur_id
    from auth.users u
    where lower(u.email) = lower(lecteur_ref)
    limit 1;
  end if;

  if proprietaire_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    proprietaire_id := proprietaire_ref::uuid;
  else
    select u.id into proprietaire_id
    from auth.users u
    where lower(u.email) = lower(proprietaire_ref)
    limit 1;
  end if;

  if lecteur_id is null then
    raise exception 'Compte lecteur introuvable. Créez-le d''abord dans Authentication.';
  end if;
  if proprietaire_id is null then
    raise exception 'Compte propriétaire introuvable.';
  end if;
  if lecteur_id = proprietaire_id then
    raise exception 'Le compte lecteur doit être distinct du compte propriétaire.';
  end if;
  if not exists (select 1 from auth.users u where u.id = lecteur_id) then
    raise exception 'UUID lecteur inconnu dans Authentication.';
  end if;
  if not exists (select 1 from auth.users u where u.id = proprietaire_id) then
    raise exception 'UUID propriétaire inconnu dans Authentication.';
  end if;

  insert into public.v2_read_grants (reader_id, owner_id)
  values (lecteur_id, proprietaire_id)
  on conflict (reader_id) do update
    set owner_id = excluded.owner_id;
end $$;

-- Rappels :
--   Le lecteur lit v2_store + v2_parts du propriétaire (SELECT).
--   INSERT / UPDATE / DELETE restent refusés pour le lecteur.
--   Le lecteur ne doit PAS ouvrir l’app V2 : l’app prendrait le verrou appareil.
--   Lecture agent = GET API seulement (voir v2/docs/compte-lecteur.md).
--   Si vous rejouez supabase-v2-rls.sql plus tard, rejouez ensuite CE fichier.
--   Accès lecture/écriture d’Alain et verrou 1 appareil : inchangés.
