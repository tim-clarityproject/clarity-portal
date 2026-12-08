-- =============================================================================
-- 114_engagement_invoicing_ways_test.sql
-- Checks supabase/migrations/114_engagement_invoicing_ways.sql. RUN ORDER: after 114 (twice is fine). Dry run only, on
-- a local stand-in, inside a transaction that is rolled back.
--
-- WHAT IT CHECKS
--   a  the columns are there
--   b  the new ways are taken, an unknown one is refused; their numbers are checked; a split needs an organisation
--   c  an invoice's part takes only the known shapes
--   d  a session is on one live invoice for each payer's share, never on a whole one and a share together; voiding
--      (released_at) frees it
--   e  a coach sets their own engagement's new columns under their own rules (when the database has a coach with an
--      engagement: the seeded practice does)
--   f  114 is recorded
-- It ends with 114 CHECKS PASSED, or stops with FAILED.
-- =============================================================================
begin;

create or replace function pg_temp.p114_try(p_sql text) returns text language plpgsql as $f$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return case when n = 0 then 'none' else 'ok' end;
exception when others then
  return sqlstate;
end $f$;

do $t$
declare
  f text[] := '{}';
  e record;
  s record;
  i1 uuid;
  i2 uuid;
  i3 uuid;
  got text;
begin
  -- a
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'engagements'
      and column_name in ('sessions_a_month', 'instalments', 'deposit_percent', 'rest_due_on', 'split_percent')) <> 5 then
    f := f || 'a the engagement columns are there'::text;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoices' and column_name = 'engagement_part') then f := f || 'a invoices.engagement_part'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoice_sources' and column_name = 'share') then f := f || 'a invoice_sources.share'::text; end if;
  if to_regclass('public.invoice_sources_session_once') is not null then f := f || 'a 065''s index is replaced'::text; end if;

  select x.id, x.coach_id, x.profile_id, c.user_id into e from public.engagements x join public.coaches c on c.id = x.coach_id and c.active where x.profile_id is not null limit 1;
  if e.id is not null then
    -- b
    foreach got in array array['instalments', 'deposit', 'monthly_advance', 'monthly', 'per_session', 'up_front'] loop
      if pg_temp.p114_try(format('update public.engagements set invoicing = %L, price_minor = 15000, currency = %L where id = %L', got, 'GBP', e.id)) <> 'ok' then f := f || format('b %s is taken', got); end if;
    end loop;
    got := pg_temp.p114_try(format('update public.engagements set invoicing = %L where id = %L', 'yearly', e.id));
    if got <> '23514' then f := f || format('b an unknown way is refused (23514), got %s', got); end if;
    got := pg_temp.p114_try(format('update public.engagements set instalments = 3, deposit_percent = 30, sessions_a_month = 4, rest_due_on = %L where id = %L', '2027-01-12', e.id));
    if got <> 'ok' then f := f || format('b the numbers are kept, got %s', got); end if;
    if pg_temp.p114_try(format('update public.engagements set instalments = 1 where id = %L', e.id)) <> '23514' then f := f || 'b one instalment is refused'::text; end if;
    if pg_temp.p114_try(format('update public.engagements set deposit_percent = 100 where id = %L', e.id)) <> '23514' then f := f || 'b a deposit of 100% is refused'::text; end if;
    if pg_temp.p114_try(format('update public.engagements set sessions_a_month = 13 where id = %L', e.id)) <> '23514' then f := f || 'b 13 a month is refused'::text; end if;
    if pg_temp.p114_try(format('update public.engagements set organisation_id = null, split_percent = 50 where id = %L', e.id)) <> '23514' then f := f || 'b a split needs an organisation'::text; end if;
    -- c
    insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor, engagement_id, engagement_part)
      values (e.coach_id, e.profile_id, 'one_off', 'draft', 'GBP', 100, e.id, 'deposit') returning id into i1;
    got := pg_temp.p114_try(format('update public.invoices set engagement_part = %L where id = %L', 'month:2027-01', i1));
    if got <> 'ok' then f := f || format('c a month is taken, got %s', got); end if;
    got := pg_temp.p114_try(format('update public.invoices set engagement_part = %L where id = %L', 'everything', i1));
    if got <> '23514' then f := f || format('c an unknown part is refused, got %s', got); end if;
    -- d
    select x.id into s from public.coach_sessions x where x.coach_id = e.coach_id limit 1;
    if s.id is not null then
      delete from public.invoice_sources where session_id = s.id;
      insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor) values (e.coach_id, e.profile_id, 'one_off', 'draft', 'GBP', 100) returning id into i2;
      insert into public.invoices (coach_id, profile_id, kind, status, currency, total_minor) values (e.coach_id, e.profile_id, 'one_off', 'draft', 'GBP', 100) returning id into i3;
      got := pg_temp.p114_try(format('insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes, share) values (%L, %L, %L, 60, %L)', e.coach_id, i1, s.id, 'organisation'));
      if got <> 'ok' then f := f || format('d the organisation''s share, got %s', got); end if;
      got := pg_temp.p114_try(format('insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes, share) values (%L, %L, %L, 60, %L)', e.coach_id, i2, s.id, 'client'));
      if got <> 'ok' then f := f || format('d the client''s share too, got %s', got); end if;
      got := pg_temp.p114_try(format('insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes, share) values (%L, %L, %L, 60, %L)', e.coach_id, i3, s.id, 'client'));
      if got <> '23505' then f := f || format('d a second client''s share is refused (23505), got %s', got); end if;
      got := pg_temp.p114_try(format('insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes) values (%L, %L, %L, 60)', e.coach_id, i3, s.id));
      if got <> '23505' then f := f || format('d a whole invoice beside the shares is refused (23505), got %s', got); end if;
      update public.invoice_sources set released_at = now() where session_id = s.id;
      got := pg_temp.p114_try(format('insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes) values (%L, %L, %L, 60)', e.coach_id, i3, s.id));
      if got <> 'ok' then f := f || format('d released, the session is free for a whole invoice, got %s', got); end if;
      got := pg_temp.p114_try(format('insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes, share) values (%L, %L, %L, 60, %L)', e.coach_id, i2, s.id, 'organisation'));
      if got <> '23505' then f := f || format('d a share beside a whole invoice is refused (23505), got %s', got); end if;
      if pg_temp.p114_try(format('update public.invoice_sources set share = %L where invoice_id = %L', 'half', i3)) <> '23514' then f := f || 'd an unknown share is refused'::text; end if;
    else
      raise notice '114: no session here, so d was skipped';
    end if;
    -- e  as the coach, with the 6-digit code (054)
    update public.engagements set invoicing = null where id = e.id;
    perform set_config('request.jwt.claims', json_build_object('sub', e.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('role', 'authenticated', true);
    got := pg_temp.p114_try(format('update public.engagements set invoicing = %L, deposit_percent = 25, rest_due_on = %L where id = %L', 'deposit', '2027-02-01', e.id));
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claims', '', true);
    if got <> 'ok' then f := f || format('e the coach sets their own engagement''s deposit, got %s', got); end if;
  else
    raise notice '114: no coach with an engagement here, so b to e were skipped';
  end if;
  -- f
  if not exists (select 1 from public.migration_log where number = 114) then f := f || 'f 114 is recorded'::text; end if;
  if cardinality(f) > 0 then raise exception '114 FAILED: %', array_to_string(f, '; '); end if;
  raise notice '114 CHECKS PASSED';
end
$t$;

rollback;
