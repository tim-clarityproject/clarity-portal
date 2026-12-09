-- READ ONLY. For Tim to run on live himself (the refine loop never touches live): what Fathom actually sent for the
-- summaries waiting on Today (hotfix 3; NEXT.md 8 Dec 16:40, item 1). It changes nothing and names nobody in full:
-- first names only, never an email (only whether one came, and its domain's first letter is not shown either).
--
-- Paste into Supabase's SQL editor on the live project and press Run. It answers, for each waiting recording:
--   received     when it came
--   title_start  the title's words before " - " (the pattern 147 remembers), e.g. "Dan & Tim"
--   invitees     how many invitees Fathom sent, how many with an email, and how many of those emails are a
--                client's or a lead's of yours (147 then matches by itself)
--   first_names  the invitees' first names as Fathom gave them
--   on_calendar  whether a calendar item within an hour of it has any guests (147's calendar match)
begin read only;
select r.received_at::timestamp(0) as received,
       nullif(btrim((regexp_match(r.title, '^(.*?)(\s+[-–—|]\s+|:\s+)'))[1]), '') as title_start,
       jsonb_array_length(r.invitees) as invitees,
       (select count(*) from jsonb_array_elements(r.invitees) x where x ->> 'email' ~ '@') as with_email,
       (select count(*) from jsonb_array_elements(r.invitees) x
         where exists (select 1 from public.client_profiles p where p.coach_id = r.coach_id and lower(p.email) = lower(x ->> 'email'))
            or exists (select 1 from public.coach_leads l where l.coach_id = r.coach_id and lower(l.email) = lower(x ->> 'email'))) as a_client_or_lead,
       (select string_agg(distinct split_part(btrim(x ->> 'name'), ' ', 1), ', ') from jsonb_array_elements(r.invitees) x where coalesce(x ->> 'name', '') <> '') as first_names,
       exists (select 1 from public.coach_cal_items i join public.coach_cal_guests g on g.item_id = i.id
                where i.coach_id = r.coach_id and not i.removed and r.starts_at is not null
                  and i.starts_at between r.starts_at - interval '1 hour' and r.starts_at + interval '1 hour') as on_calendar
  from public.fathom_recordings r
 where r.status = 'waiting'
 order by r.received_at desc;
rollback;
