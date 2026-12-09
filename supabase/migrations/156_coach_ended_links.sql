-- =============================================================================
-- 156_coach_ended_links.sql
-- Cycle 24 (alerts), FK14 (NEXT.md 9 Dec 07:22, answer 5): a one-click link the coach has ended (End this link) opens
-- nothing and can't be renewed by whoever holds it. Until now `_link_state` read a coach-ended link as 'run_out' (Claude's
-- call of 1 Dec), so the page offered "Send my new link" to anyone holding it, and ending a link didn't revoke access.
-- Now it reads 'ended', so `link_renew` answers 'ended' (the server's renew refuses it), signing, booking, moving and
-- cancelling refuse it as before, and `link_open` also answers `ended_by` ('coach' for a link the coach ended) so the
-- page says "Alex has ended this link. Ask Alex for a new one." Only a link that ran out by time keeps Send my new link.
-- Replaces `_link_state` (073's, the coach case only) and `link_open` (140's, one key added to its base). Safe to run
-- twice. Needs 073, 080, 118, 137, 140. (A summary link's ended day is read on the app day, public.app_day, rule 13.)
-- Test: supabase/156_coach_ended_links_test.sql (local stand-in only, never anything hosted).
-- =============================================================================

create or replace function public._link_state(l record)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Ended any way (by the coach's End this link, an email change, the client leaving): it opens nothing and is never
  -- renewed from the link (FK14, 9 Dec; replaces 1 Dec's call that a coach-ended link read as run out).
  if l.ended_at is not null then return 'ended'; end if;
  if l.kind = 'summary' then
    if l.summary_off or l.profile_status = 'past'
       or (l.profile_ended_on is not null and l.profile_ended_on < public.app_day(now())) then
      return 'ended';
    end if;
    return 'open';
  end if;
  if l.expires_at is not null and l.expires_at <= now() then return 'run_out'; end if;
  return 'open';
end;
$$;
revoke all on function public._link_state(record) from public, anon, authenticated, service_role;

create or replace function public.link_open(p_token text, p_item uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  m record;
  v_state text;
  v_base jsonb;
  v_out jsonb;
  s record;
  v_zone text;
  v_first record;
  v_sid uuid;
  v_sat timestamptz;
  v_recap text;
begin
  select * into l from public._link_row(p_token);
  if not found then return null; end if;
  v_state := public._link_state(l);
  v_base := jsonb_build_object('kind', l.kind, 'coach_first', l.coach_first, 'coach_full', l.coach_full, 'coach_email', l.coach_email,
    'first_name', split_part(l.profile_name, ' ', 1), 'has_account', l.profile_user is not null, 'time_zone', l.profile_zone,
    'ended_by', case when l.ended_at is not null then l.ended_by end);
  if v_state <> 'open' then
    return v_base || jsonb_build_object('state', v_state);
  end if;
  if (select auth.uid()) is null or (select auth.uid()) is distinct from l.coach_user then
    update public.one_click_links set opened_at = coalesce(opened_at, now()), last_opened_at = now(), opens = least(opens + 1, 1000000)
     where id = l.id;
  end if;

  if l.kind = 'agreement' then
    if not public._link_target_ok(l.profile_id, 'agreement', l.target_id) then
      return v_base || jsonb_build_object('state', 'ended');
    end if;
    if (select auth.uid()) is null or (select auth.uid()) is distinct from l.coach_user then
      insert into public.agreement_link_opens (coach_id, version_id, who) values (l.coach_id, l.target_id, 'client') on conflict do nothing;
    end if;
    select * into v_first from public._link_settle_first(l.profile_id);
    return v_base || jsonb_build_object('state', 'open', 'agreement', public._agreement_client_view(l.target_id),
      'fingerprint', public._link_print(l.target_id),
      'signed_here', exists (select 1 from public.link_signatures g where g.version_id = l.target_id),
      -- The business's name and number (068, Settings, Business), for "This agreement is between …".
      'business', (select jsonb_strip_nulls(jsonb_build_object('company_name', fs.company_name, 'company_number', fs.company_number))
                     from public.finance_settings fs join public.coaches c on c.id = fs.coach_id
                    where c.role = 'owner' order by c.created_at limit 1),
      -- The first invoice to settle after signing (its Stripe page), for a client who settles it themselves.
      'first_invoice', (select jsonb_build_object('hosted_url', i.hosted_url, 'status', i.status, 'total_minor', i.total_minor, 'currency', i.currency)
                          from public.invoices i join public.agreement_versions v on v.id = l.target_id
                         where i.agreement_id = v.agreement_id and i.instalment_n = 1 and i.status in ('sent', 'paid') and v.funded_by is null
                         order by i.created_at limit 1));
  end if;

  if l.kind = 'session' then
    select * into m from public._link_coaching(l.profile_id);
    select x.*, i.meeting_link, i.place_kind, i.location, i.time_zone as item_zone into s
      from public.coach_sessions x left join public.coach_cal_items i on i.session_id = x.id
     where x.id = l.target_id and x.profile_id = l.profile_id;
    if not found then
      return v_base || jsonb_build_object('state', case when l.done = 'cancelled' then 'cancelled' else 'ended' end);
    end if;
    v_zone := coalesce(nullif(s.item_zone, ''), l.profile_zone);
    return v_base || jsonb_build_object('state', 'open', 'session', jsonb_build_object(
      'id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'outcome', s.outcome, 'time_zone', v_zone,
      'place_kind', coalesce(s.place_kind, 'zoom'), 'location', s.location,
      -- The Zoom link only while it can be joined soon (from a day before), never long ahead.
      'meeting_link', case when s.starts_at - now() < interval '1 day' and s.meeting_link ~ '^https://' then s.meeting_link end,
      'has_meeting_link', s.meeting_link ~ '^https://',
      'past', s.starts_at <= now(), 'late', s.starts_at - now() < make_interval(hours => coalesce(m.notice_hours, 24)),
      'notice_hours', coalesce(m.notice_hours, 24),
      'number', case when s.engagement_id is not null then coalesce(m.sessions_held, 0)
                     + (select count(*) from public.coach_sessions y where y.engagement_id = s.engagement_id and y.outcome is null and y.starts_at <= s.starts_at)::integer end,
      'total', m.sessions_total));
  end if;

  if l.kind = 'book' then
    select * into m from public._link_coaching(l.profile_id);
    if not found then return v_base || jsonb_build_object('state', 'ended'); end if;
    select * into v_first from public._link_settle_first(l.profile_id);
    return v_base || jsonb_build_object('state', 'open', 'book', jsonb_build_object(
      'minutes', m.minutes, 'lengths', to_jsonb(public._engagement_lengths(m.engagement_id, m.minutes)),
      'place_kind', (select b.place_kind from public._engagement_place(m.engagement_id) b), 'place', (select b.place from public._engagement_place(m.engagement_id) b),
      -- 140 (B124): the price a session is invoiced at, only for a client who's charged per booking.
      'price', public._engagement_session_price(m.engagement_id, m.profile_id),
      'total', m.sessions_total,
      'next', case when m.engagement_id is not null then coalesce(m.sessions_held, 0)
                   + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null)::integer + 1 end,
      'none_left', m.engagement_id is not null and m.sessions_total is not null
                   and coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions y where y.engagement_id = m.engagement_id and y.outcome is null) >= m.sessions_total,
      'settle_first', coalesce(v_first.blocked, false), 'settle_url', case when v_first.blocked then v_first.hosted_url end,
      'upcoming', (select min(y.starts_at) from public.coach_sessions y where y.profile_id = l.profile_id and y.coach_id = l.coach_id
                    and y.outcome is null and y.starts_at > now()),
      'bookable_from', public._link_bookable_from(l.profile_id),
      'ahead_weeks', public._cal_setting(m.coach_id, 'ahead', 4, 1, 12), 'notice_hours', public._cal_setting(m.coach_id, 'notice', 24, 0, 720),
      'coach_time_zone', public._cal_coach_zone(m.coach_id)));
  end if;

  if l.kind = 'summary' then
    select x.id, x.starts_at, x.recap into v_sid, v_sat, v_recap from public.coach_sessions x
     where (x.profile_id = l.profile_id or x.group_id in (select gm.group_id from public.coach_group_members gm where gm.profile_id = l.profile_id)) and x.coach_id = l.coach_id and x.recap_sent_at is not null and nullif(btrim(coalesce(x.recap, '')), '') is not null
       and (p_item is null or x.id = p_item)
     order by x.starts_at desc limit 1;
    if v_sid is null and p_item is not null then
      return v_base || jsonb_build_object('state', 'open', 'summary', null, 'missing', true);
    end if;
    return v_base || jsonb_build_object('state', 'open',
      'summary', case when v_sid is not null then jsonb_build_object('id', v_sid, 'starts_at', v_sat, 'recap', v_recap,
        'actions', coalesce((select jsonb_agg(jsonb_build_object('title', a.title,
                                 'done', case when exists (select 1 from public.coach_sessions gs where gs.id = v_sid and gs.group_id is not null) then x.done_at is not null else a.done_at is not null end,
                                 'happened', case when exists (select 1 from public.coach_sessions gs where gs.id = v_sid and gs.group_id is not null) then x.happened else a.happened end)
                               order by a.position, a.created_at)
                               from public.coach_session_actions a
                               left join public.coach_session_action_people x on x.action_id = a.id and x.profile_id = l.profile_id
                              where a.session_id = v_sid and a.send), '[]'::jsonb)) end,
      'earlier', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'starts_at', e.starts_at) order by e.starts_at desc)
                            from (select x.id, x.starts_at from public.coach_sessions x
                                   where (x.profile_id = l.profile_id or x.group_id in (select gm.group_id from public.coach_group_members gm where gm.profile_id = l.profile_id)) and x.coach_id = l.coach_id and x.recap_sent_at is not null
                                     and nullif(btrim(coalesce(x.recap, '')), '') is not null and x.id is distinct from v_sid
                                   order by x.starts_at desc limit 60) e), '[]'::jsonb));
  end if;

  if l.kind = 'hours' then
    -- Hours only: no block price or hourly rate (30 Nov 13:57). The block in minutes is worked out here from the
    -- agreement's own figures, each top-up invoiced (not voided) counted, as 065's my_hours() does.
    select v_base || jsonb_build_object('state', 'open', 'hours', jsonb_build_object(
      'work', coalesce(v.terms #>> '{hours,work}', v.terms ->> 'work'),
      'block_minutes', case when coalesce((v.terms #>> '{hours,rateMinor}')::numeric, 0) > 0
                            then floor((v.terms #>> '{hours,blockMinor}')::numeric
                                       * (1 + (select count(*) from public.invoices ti where ti.agreement_id = a.id and ti.kind = 'top_up' and ti.status <> 'void'))
                                       * 60 / (v.terms #>> '{hours,rateMinor}')::numeric)::integer end,
      'used_minutes', coalesce((select sum(greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60)))::integer
                                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), 0),
      'entries', coalesce((select jsonb_agg(jsonb_build_object(
                    'day', (t.started_at at time zone l.profile_zone)::date,
                    'minutes', greatest(0, round(extract(epoch from (t.ended_at - t.started_at)) / 60))::integer,
                    'note', t.note) order by t.started_at desc)
                  from public.time_entries t where t.engagement_id = a.engagement_id and t.ended_at is not null), '[]'::jsonb)))
      into v_out
      from public.agreements a
      join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version and v.status = 'signed'
     where a.id = l.target_id and a.profile_id = l.profile_id and a.agreement_kind = 'hours';
    return coalesce(v_out, v_base || jsonb_build_object('state', 'open', 'hours', null));
  end if;
  return null;
end;
$$;

revoke all on function public.link_open(text, uuid) from public;
grant execute on function public.link_open(text, uuid) to anon, authenticated, service_role;

select public.record_migration(156, '156_coach_ended_links');
