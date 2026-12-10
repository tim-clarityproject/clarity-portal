-- =============================================================================
-- 197: a to-do in a week with no day yet, and the straight-in return email knowing whether the person has an account
-- (cycle 35, helper client; 10 Dec 2026).
--
-- Part 1, B460 (NEXT.md 10 Dec 12:22 answer 3a, and 09:22 answer 4h; Todoist keeps an undated task undated): Quick add
-- for a later week of the sprint with no Strategy (134: such a to-do is never in a sprint week) was filed on that
-- week's first day, a day the person never picked. Now it keeps the week only:
--   todos.planned_week_of   the first day of the week it is planned into ("Week of Mon 14 Dec"), with no day yet; null
--                           otherwise. planned_on, once a day is picked, wins over it.
-- Nothing reads it for a score (134's own to-dos count in no week), so no score changes. The rules on todos are
-- unchanged (a person reads and writes only their own). Before 197 runs the portal keeps filing on that first day.
--
-- Part 2, B446 (NEXT.md 10 Dec 12:22 answer 3q): the server's return email for work saved from a coach's standing tool
-- link offers "Create my free account" only to an email with no account. `tool_link_outbox_take` (186's, whole) and
-- `tool_link_outbox_take_used` (175's, whole) also answer `has_account`, as `_tool_link_view` already does for the
-- browser. Nothing else changes; both stay service role only.
--
-- Safe to run twice. Needs 028, 107, 175 and 186.
-- Tests: supabase/197_week_of_todos_and_return_account_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.todos') is null then
    raise exception '197 needs 028 first.';
  end if;
  if to_regclass('public.tool_link_saves') is null then
    raise exception '197 needs 175 first.';
  end if;
end
$$;

-- ---- part 1: a week with no day ----
alter table public.todos add column if not exists planned_week_of date;

comment on column public.todos.planned_week_of is
  'The first day of the week a to-do with no Strategy and no day is planned into ("Week of Mon 14 Dec"), or null; planned_on wins once a day is picked (197, B460).';

-- ---- part 2: the return email knows about an account ----
create or replace function public.tool_link_outbox_take(p_view text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.tool_link_emails;
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where view_hash = public._tool_link_hash(p_view);
  if s.id is null then
    return jsonb_build_object('ok', false);
  end if;
  select * into e from public.tool_link_emails where save_id = s.id and taken_at is null order by created_at desc limit 1;
  if e.id is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.tool_link_emails set taken_at = now(), link_path = null where id = e.id;
  return jsonb_build_object('ok', true, 'email', e.email, 'link_path', e.link_path, 'tool', s.tool,
    'tool_label', public._tool_link_label(s.tool),
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id),
    'form_data', case when s.tool = 'health-check' then s.form_data else null end,
    'saved_at', s.updated_at,
    'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = lower(btrim(e.email))));
end;
$$;
revoke all on function public.tool_link_outbox_take(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_outbox_take(text) to service_role;

create or replace function public.tool_link_outbox_take_used(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.tool_link_emails;
  s public.tool_link_saves;
begin
  select * into s from public.tool_link_saves where used_hash = public._tool_link_hash(p_token);
  if s.id is null then
    return jsonb_build_object('ok', false);
  end if;
  select * into e from public.tool_link_emails where save_id = s.id and taken_at is null order by created_at desc limit 1;
  if e.id is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.tool_link_emails set taken_at = now(), link_path = null where id = e.id;
  return jsonb_build_object('ok', true, 'email', e.email, 'link_path', e.link_path, 'tool_label', public._tool_link_label(s.tool),
    'coach_name', (select nullif(btrim(c.display_first_name), '') from public.coaches c where c.id = s.coach_id),
    'has_account', exists (select 1 from auth.users u where lower(btrim(u.email)) = lower(btrim(e.email))));
end;
$$;
revoke all on function public.tool_link_outbox_take_used(text) from public, anon, authenticated, service_role;
grant execute on function public.tool_link_outbox_take_used(text) to service_role;

select public.record_migration(197, '197_week_of_todos_and_return_account');
