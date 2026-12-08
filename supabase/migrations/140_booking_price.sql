-- =============================================================================
-- 140: a client who's charged per booking sees the price as they book (B124; NEXT.md 8 Dec 11:22, Calendly's way).
--
-- "The client sees the price for a per-session engagement on the booking's confirm step, as Calendly does when it
-- takes payment: '£175 for 60 minutes, invoiced after the session'. It shows in their engagement's currency and
-- wording. It doesn't show for packages, retainers or organisation-funded clients, who aren't charged per booking."
--
--   1. public._engagement_session_price(engagement, profile): { minor, currency } when the engagement is invoiced per
--      session (invoicing 'per_session') to the client themselves at the price of a session (price_per null or
--      'session', price_minor above 0, a currency), with no organisation funding any of it (organisation_id, funded_by
--      and split_percent empty) and no signed coaching agreement of theirs billing them instead (engagementInvoice.js's
--      agreementBills: drafting from the engagement stops then); null otherwise. The server's own (no grant).
--   2. my_booking_state() (My coaching's Book a session) and link_open()'s 'book' answer (a one-click booking link)
--      carry it as 'price'. Each is 118's copy word for word but for that one line.
-- The drafted invoice charges the price of a session whatever its length (engagementDrafts' per_session), so the page
-- shows the same price for every length offered. Nothing changes who reads what. Safe to run twice. Needs 114, 118, 131.
-- Tests: supabase/140_booking_price_test.sql.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.my_booking_state()') is null or to_regprocedure('public._engagement_lengths(uuid, integer)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'engagements' and column_name = 'price_per') then
    raise exception '140 needs 114, 118 and 131 first.';
  end if;
end
$$;

create or replace function public._engagement_session_price(p_engagement uuid, p_profile uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('minor', e.price_minor, 'currency', e.currency)
    from public.engagements e
   where e.id = p_engagement
     and e.invoicing = 'per_session'
     and coalesce(e.price_per, 'session') = 'session'
     and e.price_minor > 0
     and e.currency is not null
     and e.organisation_id is null and e.funded_by is null and e.split_percent is null
     and e.kind <> 'pro_bono'
     and not exists (select 1 from public.agreements a where a.profile_id = coalesce(p_profile, e.profile_id) and a.status = 'signed' and a.kind <> 'sponsor');
$$;
revoke all on function public._engagement_session_price(uuid, uuid) from public, anon, authenticated;

create or replace function public.my_booking_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m record;
  w record;
  v_used integer;
  v_offer jsonb;
begin
  select * into m from public._my_coaching();
  if not found then return jsonb_build_object('status', 'no_coach'); end if;
  select * into w from public._engagement_place(m.engagement_id);
  -- 118: the lengths the client may book (the usual one first) and where the sessions are.
  v_offer := jsonb_build_object('lengths', to_jsonb(public._engagement_lengths(m.engagement_id, m.minutes)), 'place_kind', w.place_kind, 'place', w.place,
                                -- 140 (B124): the price a session is invoiced at, only for a client who's charged per booking.
                                'price', public._engagement_session_price(m.engagement_id, m.profile_id));
  if m.engagement_id is null or m.sessions_total is null then
    return jsonb_build_object('status', 'open', 'engaged', m.engagement_id is not null, 'total', null, 'booked_or_held', null) || v_offer;
  end if;
  v_used := coalesce(m.sessions_held, 0) + (select count(*) from public.coach_sessions s where s.engagement_id = m.engagement_id and s.outcome is null)::integer;
  return jsonb_build_object('status', case when v_used >= m.sessions_total then 'none_left' else 'open' end,
                            'engaged', true, 'total', m.sessions_total, 'booked_or_held', v_used) || v_offer;
end;
$$;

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
    'first_name', split_part(l.profile_name, ' ', 1), 'has_account', l.profile_user is not null, 'time_zone', l.profile_zone);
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

revoke all on function public.my_booking_state() from public, anon;
grant execute on function public.my_booking_state() to authenticated;
revoke all on function public.link_open(text, uuid) from public;
grant execute on function public.link_open(text, uuid) to anon, authenticated, service_role;

select public.record_migration(140, '140_booking_price');
