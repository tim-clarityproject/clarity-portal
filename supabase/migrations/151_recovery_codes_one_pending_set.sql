-- =============================================================================
-- 151_recovery_codes_one_pending_set.sql
-- Cycle 8, c56 (NEXT.md 8 Dec 15:22, part 3 item 1; sweep slice 2's C56,
-- item 69 / S10): recovery codes a coach was shown always work.
--
-- THE BUG
--   053's coach_recovery_codes_make() made a NEW set each time it was asked,
--   and the old set stopped working at once. The codes page asked it every
--   time it opened without codes in its memory: a second tab, a reload, the
--   app's own quiet update reload while the page was hidden, a phone dropping
--   a tab while the coach saved the codes in another app, or any coach page
--   (the stop sent it to the codes page, which made another set). Only the
--   last set worked, so a coach who downloaded the first set shown was
--   refused on a new device ("That recovery code didn't work."): a lockout.
--
-- THE FIX: ONE PENDING SET, MADE ONCE AND READ BACK
--   coach_recovery_pending   one row a coach at most: the set's id, its ten
--     codes and when it was made. Nobody signed in can read it (no grant);
--     only these functions do, and only at aal2.
--   coach_recovery_codes_make()   answers the pending set when there is one
--     (the same codes, the same set id, in every tab and after a reload);
--     makes one only when there is none. It never touches the codes in
--     force: until the new set is saved, the old codes keep working.
--   coach_recovery_codes_saved(set)  "I've saved them somewhere safe." and
--     Done: the pending set becomes the codes in force (hashed with bcrypt,
--     cost 10, as 053's), the old codes stop working, and the plain codes
--     are deleted. The set already in force answers 'saved' again (another
--     tab saved it first). Any other set answers 'replaced'.
--   coach_recovery_codes_cancel(set)  "Keep my old codes": the pending set
--     is deleted and the old codes keep working. With no codes in force (a
--     first set-up) there is nothing to keep, so nothing is cancelled
--     ('nothing_to_keep').
--   coach_recovery_code_use(code)  055's, which also takes a code from the
--     pending set: a coach who saved the codes shown but never ticked the
--     box is never locked out. That set then becomes the codes in force,
--     with the code used.
--   coach_auth_state()  055's, with 'codes_pending' (a set is waiting).
--   The owner's reset (053's coach_authenticator_reset) also deletes the
--     pending set: a trigger on coach_authenticators.last_reset_at.
--
-- ALSO (B140, C54's bugs, the same helper): coach_invite_states(), the owner's
-- view of each invited coach: when invited, and when set up (Settings, Coaches).
--
-- WHY THE PLAIN CODES ARE KEPT A WHILE
--   The set has to be read back, the same in every tab and after a reload,
--   and a bcrypt hash can't be read back. So the ten plain codes wait in a
--   table nobody signed in can read, only until the coach saves or cancels
--   them (normally a minute). They are readable only through make(), at
--   aal2 (a password alone never shows them), by the coach themselves.
--
-- Additive and safe to run twice. Needs 053, 054 and 055. Ends by recording
-- itself. Test: supabase/151_recovery_codes_one_pending_set_test.sql.
-- =============================================================================

do $need$
begin
  if to_regclass('public.coach_recovery_codes') is null or to_regprocedure('public._coach_signed_in()') is null
     or to_regprocedure('public._coach_auth_ended(timestamptz)') is null then
    raise exception '151 needs 053, 054 and 055 first';
  end if;
end
$need$;

-- ---------------------------------------------------------------- the pending set
create table if not exists public.coach_recovery_pending (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  set_id   uuid not null,
  codes    text[] not null check (cardinality(codes) = 10),
  made_at  timestamptz not null default now()
);
comment on table public.coach_recovery_pending is
  'A coach''s new recovery codes, shown but not yet saved (151): one set a coach, the same in every tab and after a reload, until "I''ve saved them somewhere safe." makes them the codes in force (hashed) or Keep my old codes deletes them. Read only by the coach''s own functions at aal2; nobody signed in can select it.';
alter table public.coach_recovery_pending enable row level security;
revoke all on public.coach_recovery_pending from public, anon, authenticated;
grant all on public.coach_recovery_pending to service_role;

-- ---------------------------------------------------------------- the pending set becomes the codes in force
-- The coach's row is locked by the caller. Answers the set id now in force, or null when nothing was waiting.
create or replace function public._coach_codes_promote(p_user uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.coach_recovery_pending;
  i integer;
begin
  select * into p from public.coach_recovery_pending where user_id = p_user;
  if p.user_id is null then
    return null;
  end if;
  delete from public.coach_recovery_codes where user_id = p_user;
  for i in 1..10 loop
    insert into public.coach_recovery_codes (user_id, set_id, position, code_hash, made_at)
    values (p_user, p.set_id, i, extensions.crypt(public._coach_code_plain(p.codes[i]), extensions.gen_salt('bf', 10)), p.made_at);
  end loop;
  delete from public.coach_recovery_pending where user_id = p_user;
  update public.coach_authenticators
     set codes_made_at = p.made_at, codes_saved_at = now(), updated_at = now()
   where user_id = p_user;
  return p.set_id;
end;
$$;
revoke all on function public._coach_codes_promote(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- make: once, then read back
create or replace function public.coach_recovery_codes_make()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz023456789';  -- 32: no i, l, o or 1
  v_codes text[] := '{}';
  v_plain text;
  b bytea;
  j integer;
  a public.coach_authenticators;
  p public.coach_recovery_pending;
begin
  if me is null or not public._coach_signed_in() then
    raise exception 'coaches only' using errcode = '42501';
  end if;
  if not public._coach_auth_aal2() then
    return jsonb_build_object('status', 'needs_code');
  end if;
  a := public._coach_auth_lock(me);
  if not public._coach_auth_session_ok(a.last_reset_at) then
    return jsonb_build_object('status', 'signed_out');
  end if;
  -- One pending set: asked again (another tab, a reload, another page), the same set comes back.
  select * into p from public.coach_recovery_pending where user_id = me;
  if p.user_id is null then
    while cardinality(v_codes) < 10 loop
      b := extensions.gen_random_bytes(8);
      v_plain := '';
      for j in 0..7 loop
        v_plain := v_plain || substr(alphabet, (get_byte(b, j) % 32) + 1, 1);
      end loop;
      continue when (left(v_plain, 4) || '-' || right(v_plain, 4)) = any (v_codes);
      v_codes := v_codes || (left(v_plain, 4) || '-' || right(v_plain, 4));
    end loop;
    insert into public.coach_recovery_pending (user_id, set_id, codes) values (me, gen_random_uuid(), v_codes)
    returning * into p;
  end if;
  return jsonb_build_object('status', 'made', 'codes', to_jsonb(p.codes), 'made_at', p.made_at, 'set_id', p.set_id,
                            'pending', true,
                            -- Old codes to keep: saved ones still unused (Make new codes). A set shown but never
                            -- ticked (a first set-up) isn't kept: the page reads as a first set-up.
                            'keeps_old', a.codes_saved_at is not null
                                         and exists (select 1 from public.coach_recovery_codes where user_id = me and used_at is null));
end;
$$;

-- ---------------------------------------------------------------- saved: the pending set in force
create or replace function public.coach_recovery_codes_saved(p_set uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  a public.coach_authenticators;
  v_pending uuid;
begin
  if me is null or not public._coach_signed_in() then
    raise exception 'coaches only' using errcode = '42501';
  end if;
  a := public._coach_auth_lock(me);
  if not public._coach_auth_session_ok(a.last_reset_at) then
    return jsonb_build_object('status', 'signed_out');
  end if;
  select set_id into v_pending from public.coach_recovery_pending where user_id = me;
  if v_pending is not null and (p_set is null or p_set = v_pending) then
    -- Saving them puts them in force, so it asks for this sign-in's code as making them did.
    if not public._coach_auth_aal2() then
      return jsonb_build_object('status', 'needs_code');
    end if;
    perform public._coach_codes_promote(me);
    return jsonb_build_object('status', 'saved');
  end if;
  if not exists (select 1 from public.coach_recovery_codes where user_id = me) then
    return jsonb_build_object('status', 'none');
  end if;
  if p_set is not null and not exists (select 1 from public.coach_recovery_codes where user_id = me and set_id = p_set) then
    return jsonb_build_object('status', 'replaced');
  end if;
  -- The set in force (saved in another tab, or a set made before 151): ticked again, nothing else changes.
  update public.coach_authenticators set codes_saved_at = coalesce(codes_saved_at, now()), updated_at = now() where user_id = me;
  return jsonb_build_object('status', 'saved');
end;
$$;

-- ---------------------------------------------------------------- cancel: keep the old codes
create or replace function public.coach_recovery_codes_cancel(p_set uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  a public.coach_authenticators;
  v_pending uuid;
begin
  if me is null or not public._coach_signed_in() then
    raise exception 'coaches only' using errcode = '42501';
  end if;
  if not public._coach_auth_aal2() then
    return jsonb_build_object('status', 'needs_code');
  end if;
  a := public._coach_auth_lock(me);
  if not public._coach_auth_session_ok(a.last_reset_at) then
    return jsonb_build_object('status', 'signed_out');
  end if;
  select set_id into v_pending from public.coach_recovery_pending where user_id = me;
  if v_pending is null then
    -- Saved or cancelled in another tab: nothing waits.
    return jsonb_build_object('status', 'none');
  end if;
  if p_set is not null and p_set <> v_pending then
    return jsonb_build_object('status', 'replaced');
  end if;
  if a.codes_saved_at is null or not exists (select 1 from public.coach_recovery_codes where user_id = me and used_at is null) then
    -- A first set-up (or every old code used, or none ever saved): there are no old codes to keep, so the new ones stay.
    return jsonb_build_object('status', 'nothing_to_keep');
  end if;
  delete from public.coach_recovery_pending where user_id = me;
  return jsonb_build_object('status', 'kept');
end;
$$;

-- ---------------------------------------------------------------- a code, used (055's, with the pending set)
create or replace function public.coach_recovery_code_use(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  a public.coach_authenticators;
  v_plain text := public._coach_code_plain(p_code);
  v_hit uuid;
  v_left integer;
  v_removed jsonb;
  v_sid uuid;
  v_sessions integer;
  v_pos integer;
  r record;
begin
  if me is null or not public._coach_signed_in() then
    raise exception 'coaches only' using errcode = '42501';
  end if;
  -- One at a time for this coach: a second tab waits here, then finds the code used.
  a := public._coach_auth_lock(me);
  if not public._coach_auth_session_ok(a.last_reset_at) then
    return jsonb_build_object('status', 'signed_out');
  end if;
  if a.wait_until is not null and a.wait_until > now() then
    return jsonb_build_object('status', 'wait', 'wait_seconds', ceil(extract(epoch from (a.wait_until - now())))::integer);
  end if;
  if v_plain ~ '^[a-z0-9]{8}$' then
    for r in select id, code_hash from public.coach_recovery_codes where user_id = me and used_at is null order by position loop
      if extensions.crypt(v_plain, r.code_hash) = r.code_hash then
        v_hit := r.id;
        exit;
      end if;
    end loop;
    -- Shown and saved but never ticked: the waiting set's codes work too, and that set comes into force.
    if v_hit is null then
      select s.n into v_pos
        from public.coach_recovery_pending p, unnest(p.codes) with ordinality as s(c, n)
       where p.user_id = me and public._coach_code_plain(s.c) = v_plain
       limit 1;
      if v_pos is not null then
        perform public._coach_codes_promote(me);
        select id into v_hit from public.coach_recovery_codes where user_id = me and position = v_pos and used_at is null;
      end if;
    end if;
  end if;
  if v_hit is null then
    -- Wrong or already used: the same answer either way, so it tells a guesser nothing.
    if a.wrong_tries + 1 >= 5 then
      update public.coach_authenticators set wrong_tries = 0, wait_until = now() + interval '30 seconds', updated_at = now() where user_id = me;
      return jsonb_build_object('status', 'wait', 'wait_seconds', 30, 'started', true);
    end if;
    update public.coach_authenticators set wrong_tries = a.wrong_tries + 1, updated_at = now() where user_id = me;
    return jsonb_build_object('status', 'no_match', 'tries_left', 4 - a.wrong_tries);
  end if;
  update public.coach_recovery_codes set used_at = now() where id = v_hit and used_at is null;
  select count(*) into v_left from public.coach_recovery_codes where user_id = me and used_at is null;
  -- The phone is lost: its factor goes, so the new phone can be set up.
  v_removed := public._coach_auth_remove(me, false);
  -- And it may be in someone else's hands: every other sign-in ends, this one carries on.
  begin
    v_sid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  exception when others then v_sid := null;
  end;
  v_sessions := public._coach_auth_end_others(me, v_sid);
  update public.coach_authenticators
     set wrong_tries = 0, wait_until = null, recovered_at = now(), turned_on_at = null, factor_id = null,
         others_ended_at = case when v_sid is null then others_ended_at else now() end,
         kept_session = case when v_sid is null then kept_session else v_sid end,
         updated_at = now()
   where user_id = me;
  return jsonb_build_object('status', 'used', 'codes_left', v_left, 'factors_removed', v_removed -> 'factors',
                            'others_ended', v_sid is not null, 'sessions_removed', v_sessions);
end;
$$;

-- ---------------------------------------------------------------- what the screens read (055's, with codes_pending)
create or replace function public.coach_auth_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.coaches;
  a public.coach_authenticators;
  v_left integer;
  v_total integer;
  v_owner text;
  v_ended text;
begin
  if me is null then
    raise exception 'signed in only' using errcode = '42501';
  end if;
  select * into c from public.coaches where user_id = me and active;
  if c.id is null then
    return jsonb_build_object('coach', false);
  end if;
  select * into a from public.coach_authenticators where user_id = me;
  select count(*) filter (where used_at is null), count(*) into v_left, v_total
    from public.coach_recovery_codes where user_id = me;
  select o.display_first_name into v_owner from public.coaches o
    where o.role = 'owner' and o.active order by o.created_at limit 1;
  v_ended := public._coach_auth_ended(a.last_reset_at);
  return jsonb_build_object(
    'coach', true,
    'owner', c.role = 'owner',
    'owner_first_name', v_owner,
    'turned_on_at', a.turned_on_at,
    'codes_left', v_left,
    'codes_total', v_total,
    'codes_made_at', a.codes_made_at,
    'codes_saved', a.codes_saved_at is not null and v_total > 0,
    'codes_pending', exists (select 1 from public.coach_recovery_pending where user_id = me),
    'wait_seconds', greatest(0, ceil(extract(epoch from (a.wait_until - now()))))::integer,
    'recovered_at', a.recovered_at,
    'last_reset_at', a.last_reset_at,
    'session_ok', v_ended is null,
    'ended_by', v_ended
  );
end;
$$;

-- ---------------------------------------------------------------- the owner's reset deletes the waiting set too
create or replace function public._coach_reset_drops_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.coach_recovery_pending where user_id = new.user_id;
  return new;
end;
$$;
revoke all on function public._coach_reset_drops_pending() from public, anon, authenticated;
drop trigger if exists coach_reset_drops_pending on public.coach_authenticators;
create trigger coach_reset_drops_pending
  after update of last_reset_at on public.coach_authenticators
  for each row when (new.last_reset_at is distinct from old.last_reset_at)
  execute function public._coach_reset_drops_pending();

-- ---------------------------------------------------------------- B140: an invited coach's state, for the owner
-- Settings, Coaches (Google Workspace's Pending and Active): "Invited Tue 8 Dec, not set up yet" until the coach has
-- turned their authenticator on (053's record), then "Set up Tue 8 Dec". The owner only, at aal2. Dates only, never
-- anything else of the person's account.
create or replace function public.coach_invite_states()
returns table (coach_id uuid, invited_at timestamptz, set_up_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() or not public.coach_code_ok() then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  return query
  select c.id, u.invited_at,
         case when a.user_id is null then null else coalesce(a.turned_on_at, a.codes_saved_at, a.updated_at) end
    from public.coaches c
    join auth.users u on u.id = c.user_id
    left join public.coach_authenticators a on a.user_id = c.user_id
   where c.role <> 'owner';
end;
$$;

-- ---------------------------------------------------------------- who may call
do $grants$
declare fn text;
begin
  foreach fn in array array[
    'public.coach_auth_state()',
    'public.coach_recovery_codes_make()',
    'public.coach_recovery_codes_saved(uuid)',
    'public.coach_recovery_codes_cancel(uuid)',
    'public.coach_recovery_code_use(text)',
    'public.coach_invite_states()'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end
$grants$;

select public.record_migration(151, '151_recovery_codes_one_pending_set');
