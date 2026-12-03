-- =============================================================================
-- 091: a Health Check partner always sees their guests' answers (Tim's decision of 2 Dec 2026, as the legal text says;
-- the Thursday 3 Dec pack, part 3).
--
-- A partner's guest is never offered "Only you" (the page: health-check.md rule 25). This makes the database agree,
-- whatever is sent to it:
--   1. a trigger on alignment_sessions keeps shared_with_coach true on every partner's link (partner_owned), on every
--      insert and update, by anyone. Every read that filters by it (alignment_coach_answers and so partner_hc_answers,
--      alignment_recipients, alignment_email_check, partner_hc_list, coach_links) therefore treats a partner's link as
--      shared, with nothing else to change;
--   2. alignment_set_sharing (045) on a partner's link keeps it shared and changes nothing else: no new access code
--      (045's Only you replaced the code), no new_code; it answers as a choice of You and the partner would;
--   3. a one-off update shares every partner's link that is private now (guests who chose Only you before this).
--      Their access code stays the one they were sent after choosing Only you. No email is sent here: a finished one's
--      completion email to the partner goes only if the page asks for it again (the email server sends it once).
-- An ordinary coach's link (Tim's or an associate's) is unchanged: its guest still chooses, and Only you still works.
-- Safe to run twice. Needs 044, 045 and 075 (and 081's _alignment_auth, which it calls as 045 did).
-- Tests: supabase/091_partner_answers_always_test.sql and supabase/091_partner_answers_always_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.alignment_set_sharing(text,text,text,boolean)') is null
     or to_regprocedure('public._alignment_auth(text,text,text)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alignment_sessions' and column_name = 'partner_owned') then
    raise exception '091 needs 044, 045 and 075 first.';
  end if;
end
$$;

-- ---------------------------------------------------------------- 1. a partner's link is always shared
create or replace function public.alignment_partner_shared_091()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(new.partner_owned, false) then
    new.shared_with_coach := true;
  end if;
  return new;
end;
$$;
revoke all on function public.alignment_partner_shared_091() from public, anon, authenticated, service_role;

drop trigger if exists alignment_partner_shared_091 on public.alignment_sessions;
create trigger alignment_partner_shared_091
  before insert or update on public.alignment_sessions
  for each row execute function public.alignment_partner_shared_091();

-- ---------------------------------------------------------------- 2. the guest's choice: as 045, but a partner's link stays shared
create or replace function public.alignment_set_sharing(
  p_token  text,
  p_email  text,
  p_code   text,
  p_shared boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a        jsonb;
  s        public.alignment_sessions;
  v_code   text;
  v_new    boolean := false;
begin
  a := public._alignment_auth(p_token, p_email, p_code);
  if not (a ->> 'ok')::boolean then
    return a;
  end if;
  if p_shared is null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select * into s from public.alignment_sessions where id = (a ->> 'id')::uuid for update;

  -- 091: a partner always sees their guests' answers. Only you is kept as You and the partner, with no new code.
  if s.partner_owned then
    if not s.shared_with_coach then
      update public.alignment_sessions set shared_with_coach = true where id = s.id returning * into s;
    end if;
    return jsonb_build_object(
      'ok', true,
      'shared_with_coach', true,
      'status', s.status,
      'notified', s.notified_at is not null,
      'new_code', false
    );
  end if;

  if not p_shared and s.code_reissued_at is null then
    -- The code the coach was given stops here.
    v_code := public._alignment_new_code();
    update public.alignment_sessions
       set shared_with_coach = false,
           replaced_code_hash = access_code_hash,
           access_code_hash = extensions.crypt(v_code, extensions.gen_salt('bf')),
           new_code = v_code,
           code_reissued_at = now(),
           failed_attempts = 0,
           locked_until = null
     where id = s.id
    returning * into s;
    v_new := true;
  else
    update public.alignment_sessions
       set shared_with_coach = p_shared
     where id = s.id
    returning * into s;
  end if;

  return jsonb_build_object(
    'ok', true,
    'shared_with_coach', s.shared_with_coach,
    'status', s.status,
    'notified', s.notified_at is not null,
    -- true: the code has just changed and is on its way to the guest's
    -- email; the code itself is never returned
    'new_code', v_new
  );
end;
$$;

revoke all on function public.alignment_set_sharing(text, text, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.alignment_set_sharing(text, text, text, boolean) to anon, authenticated;

-- ---------------------------------------------------------------- 3. partners' links private now become shared (once)
update public.alignment_sessions set shared_with_coach = true where partner_owned and not shared_with_coach;

select public.record_migration(91, '091_partner_answers_always');
