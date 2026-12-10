-- DRAFT TEST PART FOR 198 (cycle 36, helper "leads"): B485's booking fills an empty lead email, and never an email the
-- lead has. Runs in a transaction that is rolled back; raises on any failure.
begin;
do $$
declare
  v_coach uuid := (select id from public.coaches order by created_at limit 1);
  v_empty uuid := gen_random_uuid();
  v_has uuid := gen_random_uuid();
  v_got text;
begin
  if not exists (select 1 from pg_trigger where tgname = 'coach_bookings_fill_lead_email') then
    raise exception 'B485: the trigger coach_bookings_fill_lead_email is missing';
  end if;
  insert into public.coach_leads (id, coach_id, name, email, source) values (v_empty, v_coach, 'Ilse Varga-Okafor', null, 'other');
  insert into public.coach_leads (id, coach_id, name, email, source) values (v_has, v_coach, 'Tomas Reinholt', 'tomas.typed@example.com', 'other');
  insert into public.coach_bookings (coach_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
  values (v_coach, v_empty, 'Ilse Varga-Okafor', 'ilse.booked@example.com', 'America/Lima', now() + interval '20 days', now() + interval '20 days 30 minutes', 'link');
  select email into v_got from public.coach_leads where id = v_empty;
  if v_got is distinct from 'ilse.booked@example.com' then raise exception 'B485: an empty lead email was not filled (%).', v_got; end if;
  insert into public.coach_bookings (coach_id, lead_id, name, email, time_zone, starts_at, ends_at, source)
  values (v_coach, v_has, 'Tomas Reinholt', 'other@example.com', 'Europe/London', now() + interval '21 days', now() + interval '21 days 30 minutes', 'link');
  select email into v_got from public.coach_leads where id = v_has;
  if v_got is distinct from 'tomas.typed@example.com' then raise exception 'B485: a lead''s own email was replaced (%).', v_got; end if;
  raise notice 'B485 198 part: 2 checks passed';
end;
$$;
rollback;
