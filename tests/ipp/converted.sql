-- A converted plan (084's shape) for the IPP browser test, on the local stand-in only: an archived plan row with no
-- Mission of its own, and two earlier versions whose snapshots keep the old plan under oldPlan. Invented words.
-- :uid is replaced with the person's id by tests/ipp/build-plan.mjs.
delete from public.plan_versions where user_id = :uid;
delete from public.performance_plans where user_id = :uid;
insert into public.performance_plans (id, user_id, mission, status, major, minor, created_at)
values (md5('ipp-converted-' || :uid::text)::uuid, :uid, null, 'archived', 1, 1, now() - interval '200 days');
insert into public.plan_versions (plan_id, user_id, major, minor, kind, change_note, snapshot, created_at)
values
  (md5('ipp-converted-' || :uid::text)::uuid, :uid, 1, 0, 'start', null, jsonb_build_object(
    'mission', 'Lead a practice people trust with their hardest year',
    'objectives', '[]'::jsonb, 'habits', '[]'::jsonb,
    'strategies', jsonb_build_array(jsonb_build_object('id', 'old-0', 'name', 'Win work through referrals', 'objectiveIds', '[]'::jsonb)),
    'oldPlan', jsonb_build_object('title', 'Lead a practice people trust with their hardest year', 'reviews', '[]'::jsonb,
      'snapshot', jsonb_build_object('strategies', jsonb_build_array(
        jsonb_build_object('name', 'Win work through referrals', 'tactics', jsonb_build_array(jsonb_build_object('action', 'Ask one past client for an introduction', 'type', 'checkbox'))))))),
    now() - interval '200 days'),
  (md5('ipp-converted-' || :uid::text)::uuid, :uid, 1, 1, 'minor', null, jsonb_build_object(
    'mission', 'Lead a practice people trust with their hardest year',
    'objectives', '[]'::jsonb, 'habits', '[]'::jsonb,
    'strategies', jsonb_build_array(
      jsonb_build_object('id', 'old-0', 'name', 'Win work through referrals', 'objectiveIds', '[]'::jsonb),
      jsonb_build_object('id', 'old-1', 'name', 'Protect two thinking mornings a week', 'objectiveIds', '[]'::jsonb)),
    'oldPlan', jsonb_build_object('title', 'Lead a practice people trust with their hardest year', 'reviews', '[]'::jsonb,
      'snapshot', jsonb_build_object('strategies', jsonb_build_array(
        jsonb_build_object('name', 'Win work through referrals', 'tactics', jsonb_build_array(
          jsonb_build_object('action', 'Ask one past client for an introduction', 'type', 'checkbox'),
          jsonb_build_object('action', 'Send a note to three old contacts', 'type', 'checkbox'))),
        jsonb_build_object('name', 'Protect two thinking mornings a week', 'tactics', jsonb_build_array(
          jsonb_build_object('action', 'Block Tuesday and Thursday mornings', 'type', 'checkbox'))))))),
    now() - interval '40 days');
