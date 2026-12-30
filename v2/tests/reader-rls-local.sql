-- Test local uniquement. Base jetable. Aucune connexion production.
-- Simule auth.uid() comme Supabase, applique RLS V2 + compte lecteur.

\set ON_ERROR_STOP on

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end $$;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text unique
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
grant usage on schema public to authenticated, anon;

-- IDs de test uniquement (pas des comptes réels)
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'owner-test@example.invalid'),
  ('22222222-2222-4222-8222-222222222222', 'reader-test@example.invalid'),
  ('33333333-3333-4333-8333-333333333333', 'other-test@example.invalid')
on conflict (id) do nothing;
