-- =============================================================================
-- 079: Prepare for a difficult conversation as a guest tool (the Friday pack, part 4; Tim, 1 Dec 2026).
--
-- The tool is built (Draft 6, src/pages/prepareConversation): signed in it saves in decisions as tool_type
-- 'difficult-conversation' (035 added it), and a guest through a coach's link does the same through 035's functions
-- (guest tool 'prepare-conversation', whose decisions rows 035's guest_save marks 'difficult-conversation'). 078
-- switched the guest tool off until its page was built; this switches it on, with its name.
--
-- Additive and safe to run twice. Needs 035 and 078.
-- Tests: supabase/079_prepare_conversation_guest_test.sql and supabase/079_prepare_conversation_guest_breakit_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.guest_tools') is null or to_regprocedure('public.guest_link_make(text,text,text,uuid,uuid)') is null then
    raise exception '079 needs 035 and 078 first.';
  end if;
end
$$;

insert into public.guest_tools (tool, label, decision_type, sort_order, active)
values ('prepare-conversation', 'Prepare for a difficult conversation', 'difficult-conversation', 3, true)
on conflict (tool) do update set label = excluded.label, decision_type = excluded.decision_type, active = true;

-- 035's decisions guest table already lists the tool among those whose links may write it; kept, in case.
update public.guest_tables set tools = array(select distinct unnest(tools || array['prepare-conversation']))
 where table_name = 'decisions' and not ('prepare-conversation' = any (tools));

select public.record_migration(79, '079_prepare_conversation_guest');
