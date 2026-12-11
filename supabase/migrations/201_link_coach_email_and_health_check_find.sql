-- =============================================================================
-- 201: the one-click link pages' coach email falls back to the coach's sign-in email (cycle 38, links; B523, (a), J1),
-- and the outside Health Check found by email and access code at a bare /health-check (K60, (a); NEXT.md 10 Dec 22:50).
--
-- 1. _link_row (073's, last made by 188) read only coaches.email, the coach's Settings › Your details "Email clients
--    see" (094). my_coach_email (165) falls back to the coach's sign-in email (auth.users.email) when that is empty, so a
--    coach who never filled it in still had "Email Alex" on My coaching, but not on the one-click link pages: B490's
--    "Email Alex" and "Contact Alex to change it" vanished on a paused booking link and a session link. Now _link_row's
--    coach_email is coaches.email, else the sign-in email, exactly as my_coach_email reads it. Made again exactly as 188
--    left it but for that one column (and the join it needs). The coach's email is what every email from the coach
--    already carries as its Reply-To (094), so the link's person learns nothing new. Signature and grants unchanged.
-- 2. alignment_find(email, code): someone who has lost their Health Check link types their email and access code at
--    the bare /health-check, and gets back the link's token (their own Health Check, which they then open at its own
--    address with the same email and code through alignment_open, so an ended link, a replaced code or a lock says what
--    it always says). Nothing else is returned, and every wrong answer is the same one sentence. A replaced code that
--    is still waiting for its new one finds the link too, so the link's own page can say "Your access code has changed".
--    Guessing is held back as on the link (018): 5 misses for an email lock that email out of alignment_find for 15
--    minutes, counted in alignment_find_misses (by email, so an email with no Health Check locks exactly as one with
--    one, and nothing says which emails have one). Those misses never lock the link's own page (someone typing a
--    stranger's email at the bare address can't shut them out of their link). The table is the server's alone: RLS on,
--    no rules, nothing granted.
-- Safe to run twice. Needs 018, 045, 073 and 188.
-- Test: supabase/201_link_coach_email_and_health_check_find_test.sql (ends 201 CHECKS PASSED).
-- =============================================================================

do $$
begin
  if to_regprocedure('public._link_row(text)') is null or to_regprocedure('public._cal_hours_zone(uuid)') is null
     or to_regclass('public.alignment_sessions') is null
     or not exists (select 1 from public.migration_log where number = 188) then
    raise exception '201 needs 018, 073, 185 and 188 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. the link's row (188's), the coach's email else their sign-in email
create or replace function public._link_row(p_token text)
returns table (id uuid, coach_id uuid, profile_id uuid, kind text, target_id uuid, email text, expires_at timestamptz,
               ended_at timestamptz, ended_by text, cancelled jsonb, renewed_at timestamptz, done text, profile_name text, profile_email text, profile_user uuid,
               profile_status text, profile_ended_on date, summary_off boolean, profile_zone text, coach_first text, coach_full text,
               coach_user uuid, coach_email text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.coach_id, l.profile_id, l.kind, l.target_id, l.email, l.expires_at, l.ended_at, l.ended_by, l.cancelled, l.renewed_at, l.done,
         p.name, p.email, p.user_id, p.status, p.ended_on, p.summary_links_off,
         case when public.zone_is_real(p.time_zone) then p.time_zone else public._cal_hours_zone(p.coach_id) end,
         left(coalesce(c.display_first_name, ''), 60), nullif(btrim(coalesce(c.full_name, '')), ''), c.user_id,
         coalesce(nullif(btrim(c.email), ''), nullif(btrim(u.email::text), ''))
  from public.one_click_links l
  join public.client_profiles p on p.id = l.profile_id and p.coach_id = l.coach_id and p.merged_into is null
  join public.coaches c on c.id = l.coach_id and c.active
  left join auth.users u on u.id = c.user_id
  where p_token is not null and p_token ~ '^[0-9a-f]{64}$' and l.token = p_token;
$$;
revoke all on function public._link_row(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. the Health Check found by email and access code
create table if not exists public.alignment_find_misses (
  email        text primary key check (email = lower(btrim(email)) and length(email) <= 320),
  failed       integer not null default 0 check (failed >= 0),
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
comment on table public.alignment_find_misses is
  'K60 (201): wrong access codes typed at the bare /health-check, by email; 5 lock that email out of alignment_find for 15 minutes. The server''s alone.';
alter table public.alignment_find_misses enable row level security;
revoke all on table public.alignment_find_misses from public, anon, authenticated;

create or replace function public.alignment_find(p_email text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_code  text := upper(btrim(coalesce(p_code, '')));
  m       public.alignment_find_misses;
  v_token text;
  v_wrong constant text := 'Those details don’t match. Check the email and access code you were sent.';
begin
  if v_email = '' or length(v_email) > 320 or v_email !~ '^[^@\s]+@[^@\s]+$' or v_code !~ '^[A-Z0-9]{6}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', v_wrong);
  end if;

  -- Old misses go once their lock (or their quarter of an hour) has passed.
  delete from public.alignment_find_misses
   where updated_at < now() - interval '1 day' and (locked_until is null or locked_until < now());

  select * into m from public.alignment_find_misses where email = v_email for update;
  if found and m.locked_until is not null and m.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'message', 'Too many attempts. Please try again in a few minutes.');
  end if;

  -- The newest of this email's Health Checks that the code opens (or a replaced code that still waits for its new one).
  select s.token into v_token
    from public.alignment_sessions s
   where s.respondent_email = v_email
     and not s.link_disabled
     and (extensions.crypt(v_code, s.access_code_hash) = s.access_code_hash
          or (s.new_code is not null and s.replaced_code_hash is not null
              and extensions.crypt(v_code, s.replaced_code_hash) = s.replaced_code_hash))
   order by s.updated_at desc nulls last
   limit 1;

  if v_token is not null then
    delete from public.alignment_find_misses where email = v_email;
    return jsonb_build_object('ok', true, 'token', v_token);
  end if;

  -- A miss: counted, and the fifth locks the email for 15 minutes (as the link's own lockout, 018).
  insert into public.alignment_find_misses as x (email, failed, locked_until, updated_at)
  values (v_email, 1, null, now())
  on conflict (email) do update
     set failed = case when x.locked_until is not null and x.locked_until <= now() then 1 else x.failed + 1 end,
         locked_until = null,
         updated_at = now();
  update public.alignment_find_misses
     set failed = 0, locked_until = now() + interval '15 minutes'
   where email = v_email and failed >= 5;
  return jsonb_build_object('ok', false, 'error', 'invalid', 'message', v_wrong);
end;
$$;
revoke all on function public.alignment_find(text, text) from public;
grant execute on function public.alignment_find(text, text) to anon, authenticated;

-- B527 (cycle 38 lead; NEXT.md 10 Dec 22:22 answer 5): link_pause returns the pause today is inside (198, unchanged),
-- else the next pause still to come of the client's signed coaching agreement ({from, to}, to null when open-ended),
-- its days on the coach's clock, so the session link's Move says "Coaching pauses from …" above the times. Only the
-- session link's Move reads it; a pause whose first day is after today never closes Move.
create or replace function public.link_pause(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_today date;
begin
  select * into l from public._link_row(p_token);
  if not found or public._link_state(l) <> 'open' or l.kind not in ('book', 'session') then return null; end if;
  select * into m from public._link_coaching(l.profile_id);
  if not found then return null; end if;
  v_today := (now() at time zone public._cal_coach_zone(m.coach_id))::date;
  return coalesce(public._client_pause_on(l.profile_id, v_today),
                  (select jsonb_build_object('from', a.paused_from, 'to', a.paused_to)
                     from public.agreements a
                    where a.profile_id = l.profile_id and a.kind = 'coaching' and a.status = 'signed'
                      and a.paused_from is not null and a.paused_from > v_today
                    order by a.paused_from
                    limit 1));
end;
$$;
revoke all on function public.link_pause(text) from public;
grant execute on function public.link_pause(text) to anon, authenticated;

select public.record_migration(201, '201_link_coach_email_and_health_check_find');
