-- Assertions RLS locales. À lancer en superuser après seed + SQL lecteur.
\set ON_ERROR_STOP on

-- Seed métier (superuser, hors RLS)
insert into public.v2_store (
  user_id, device, clients, vehicles, parts, revision, updated_at, active_device_id, heartbeat_at
) values (
  '11111111-1111-4111-8111-111111111111',
  'Mac-test',
  2, 1, 1, 7, now(),
  'device-alain-test',
  '2026-12-30 12:00:00+00'
) on conflict (user_id) do update set
  device = excluded.device,
  clients = excluded.clients,
  vehicles = excluded.vehicles,
  parts = excluded.parts,
  revision = excluded.revision,
  active_device_id = excluded.active_device_id,
  heartbeat_at = excluded.heartbeat_at;

insert into public.v2_parts (user_id, idx, data) values
  ('11111111-1111-4111-8111-111111111111', 0, '{"clients":[{"id":"c1"},{"id":"c2"}],"vehicles":[{"id":"v1"}]}')
on conflict (user_id, idx) do update set data = excluded.data;

insert into public.v2_store (user_id, clients, vehicles, parts, revision)
values ('33333333-3333-4333-8333-333333333333', 9, 9, 1, 1)
on conflict (user_id) do nothing;

insert into public.v2_parts (user_id, idx, data) values
  ('33333333-3333-4333-8333-333333333333', 0, '{"clients":[{"id":"other"}],"vehicles":[]}')
on conflict (user_id, idx) do nothing;

grant select, insert, update, delete on public.v2_store to authenticated;
grant select, insert, update, delete on public.v2_parts to authenticated;
grant select on public.v2_read_grants to authenticated;

-- Helper : exécuter une requête comme un compte
create or replace function public._test_as(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end;
$$;

-- 1) Propriétaire lit et écrit sa ligne, verrou compris
begin;
select public._test_as('11111111-1111-4111-8111-111111111111');
do $$
declare n int; lock text;
begin
  select count(*) into n from public.v2_store where user_id = '11111111-1111-4111-8111-111111111111';
  if n <> 1 then raise exception 'owner select store failed'; end if;
  select count(*) into n from public.v2_parts where user_id = '11111111-1111-4111-8111-111111111111';
  if n <> 1 then raise exception 'owner select parts failed'; end if;
  select count(*) into n from public.v2_store where user_id = '33333333-3333-4333-8333-333333333333';
  if n <> 0 then raise exception 'owner must not see other store'; end if;

  update public.v2_store
     set heartbeat_at = '2026-12-30 12:05:00+00',
         active_device_id = 'device-alain-test',
         revision = 8
   where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'owner update lock failed'; end if;

  update public.v2_parts set data = data where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'owner update parts failed'; end if;
end $$;
commit;

-- 2) Lecteur : SELECT propriétaire seulement
begin;
select public._test_as('22222222-2222-4222-8222-222222222222');
do $$
declare n int; lock text; hb timestamptz;
begin
  select count(*) into n from public.v2_store;
  if n <> 1 then raise exception 'reader should see exactly owner store, got %', n; end if;
  select count(*) into n from public.v2_parts;
  if n <> 1 then raise exception 'reader should see exactly owner parts, got %', n; end if;
  select count(*) into n from public.v2_store where user_id = '33333333-3333-4333-8333-333333333333';
  if n <> 0 then raise exception 'reader saw other user'; end if;
  select active_device_id, heartbeat_at into lock, hb
    from public.v2_store
   where user_id = '11111111-1111-4111-8111-111111111111';
  if lock <> 'device-alain-test' then raise exception 'reader select changed lock'; end if;
  if hb <> '2026-12-30 12:05:00+00' then raise exception 'reader select changed heartbeat'; end if;
  if not public.v2_is_reader() then raise exception 'reader flag missing'; end if;
  if public.v2_reader_owner_id() <> '11111111-1111-4111-8111-111111111111' then
    raise exception 'reader owner mismatch';
  end if;
end $$;
commit;

-- 3) Lecteur : écritures refusées, verrou inchangé
begin;
select public._test_as('22222222-2222-4222-8222-222222222222');
do $$
declare n int; failed boolean;
begin
  failed := false;
  begin
    insert into public.v2_store (user_id, clients, vehicles, parts, revision)
    values ('22222222-2222-4222-8222-222222222222', 0, 0, 0, 0);
  exception when others then failed := true;
  end;
  if not failed then raise exception 'reader insert own store should fail'; end if;

  failed := false;
  begin
    insert into public.v2_parts (user_id, idx, data)
    values ('11111111-1111-4111-8111-111111111111', 1, '{}');
  exception when others then failed := true;
  end;
  if not failed then raise exception 'reader insert owner parts should fail'; end if;

  update public.v2_store
     set active_device_id = 'device-agent', heartbeat_at = now()
   where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'reader update lock should affect 0 rows'; end if;

  update public.v2_parts set data = '{"hack":true}'
   where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'reader update parts should affect 0 rows'; end if;

  delete from public.v2_parts where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'reader delete parts should affect 0 rows'; end if;

  delete from public.v2_store where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'reader delete store should affect 0 rows'; end if;
end $$;
commit;

-- 4) Verrou propriétaire intact après tentatives lecteur
begin;
select public._test_as('11111111-1111-4111-8111-111111111111');
do $$
declare lock text; hb timestamptz; rev bigint; n int;
begin
  select active_device_id, heartbeat_at, revision into lock, hb, rev
    from public.v2_store
   where user_id = '11111111-1111-4111-8111-111111111111';
  if lock <> 'device-alain-test' then raise exception 'owner lock stolen'; end if;
  if hb <> '2026-12-30 12:05:00+00' then raise exception 'owner heartbeat changed by reader'; end if;
  if rev <> 8 then raise exception 'owner revision changed by reader'; end if;
  select count(*) into n from public.v2_parts where user_id = '11111111-1111-4111-8111-111111111111';
  if n <> 1 then raise exception 'owner parts deleted by reader'; end if;
end $$;
commit;

-- 5) Autre compte : ni lecture propriétaire, ni écriture propriétaire
begin;
select public._test_as('33333333-3333-4333-8333-333333333333');
do $$
declare n int;
begin
  select count(*) into n from public.v2_store where user_id = '11111111-1111-4111-8111-111111111111';
  if n <> 0 then raise exception 'other user saw owner store'; end if;
  update public.v2_store set heartbeat_at = now()
   where user_id = '11111111-1111-4111-8111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'other user updated owner lock'; end if;
end $$;
commit;

-- 6) Propriétaire peut encore supprimer / réécrire ses parts
begin;
select public._test_as('11111111-1111-4111-8111-111111111111');
do $$
declare n int;
begin
  delete from public.v2_parts where user_id = '11111111-1111-4111-8111-111111111111' and idx = 0;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'owner delete own parts failed'; end if;
  insert into public.v2_parts (user_id, idx, data)
  values ('11111111-1111-4111-8111-111111111111', 0, '{"clients":[{"id":"c1"},{"id":"c2"}],"vehicles":[{"id":"v1"}]}');
end $$;
commit;

select 'reader-rls-local: ok' as result;
