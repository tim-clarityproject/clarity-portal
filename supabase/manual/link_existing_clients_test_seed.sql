-- Invented accounts for link_existing_clients.sql's scratch test (never run on a hosted project).
--   node tests/scale/db.mjs --from <base.tar> supabase/manual/link_existing_clients_test_seed.sql \
--     supabase/manual/link_existing_clients.sql supabase/manual/link_existing_clients_test.sql
insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, raw_user_meta_data, deleted_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'owner@example.com',      'authenticated', 'authenticated', now(), '2026-01-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000a2', 'othercoach@example.com', 'authenticated', 'authenticated', now(), '2026-01-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000a3', 'partner@example.com',    'authenticated', 'authenticated', now(), '2026-01-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000b1', 'Ada.Quill@Example.com',  'authenticated', 'authenticated', now(), '2026-03-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000b2', 'bram@example.com',       'authenticated', 'authenticated', now(), '2026-04-01', '{"full_name": "Bram Ostler"}', null),
  ('00000000-0000-4000-8000-0000000000b3', 'cleo@example.com',       'authenticated', 'authenticated', null,  '2026-05-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000b4', 'dov@example.com',        'authenticated', 'authenticated', now(), '2026-06-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000b5', 'esme@example.com',       'authenticated', 'authenticated', now(), '2026-07-01', '{}', null),
  ('00000000-0000-4000-8000-0000000000c1', 'late@example.com',       'authenticated', 'authenticated', now(), '2026-12-07 10:40:00+00', '{}', null),
  ('00000000-0000-4000-8000-0000000000c2', 'gone@example.com',       'authenticated', 'authenticated', now(), '2026-02-01', '{}', now())
on conflict (id) do nothing;
insert into public.profiles (id, email) select id, email from auth.users where email like '%example.com' on conflict (id) do nothing;
update public.profiles set first_name = 'Ada', last_name = 'Quill' where id = '00000000-0000-4000-8000-0000000000b1';
update public.profiles set first_name = 'Dov', last_name = null where id = '00000000-0000-4000-8000-0000000000b4';
insert into public.person_settings (user_id, time_zone) values ('00000000-0000-4000-8000-0000000000b1', 'Europe/London'), ('00000000-0000-4000-8000-0000000000b4', 'not a zone')
on conflict (user_id) do nothing;
insert into public.coaches (id, user_id, role, display_first_name, email) values
  ('00000000-0000-4000-8000-00000000c0a1', '00000000-0000-4000-8000-0000000000a1', 'owner',   'Olive', 'owner@example.com'),
  ('00000000-0000-4000-8000-00000000c0a2', '00000000-0000-4000-8000-0000000000a2', 'coach',   'Otto',  'othercoach@example.com'),
  ('00000000-0000-4000-8000-00000000c0a3', '00000000-0000-4000-8000-0000000000a3', 'partner', 'Pia',   'partner@example.com');
-- Esme is already coached by Otto (left alone). Cleo is in the owner's list from Add a client, not yet linked (linked, not doubled).
select set_config('clarity.linking', 'on', false);
insert into public.client_profiles (coach_id, user_id, name, email, status) values
  ('00000000-0000-4000-8000-00000000c0a2', '00000000-0000-4000-8000-0000000000b5', 'Esme', 'esme@example.com', 'active'),
  ('00000000-0000-4000-8000-00000000c0a1', null, 'Cleo Vance', 'cleo@example.com', 'active');
insert into public.coach_clients (client_id, coach_id) values ('00000000-0000-4000-8000-0000000000b5', '00000000-0000-4000-8000-00000000c0a2');
select set_config('clarity.linking', '', false);
