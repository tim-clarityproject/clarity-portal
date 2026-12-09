-- 162: an invite link is checked only at Set my password (B224, cycle 25; NEXT.md 9 Dec 09:22 item 2).
--
-- The invite's page used to hand the link's token in the moment it opened, so a mail scanner's check or a reload
-- spent it, and Supabase then refused "Send the invite again" for an account it saw as opened. The page now hands the
-- token in only when the person presses Set my password (or Continue with Google), as Google Workspace's and Slack's
-- invites work. Before that, it still greets them by name with their email filled in: invite_preview reads those two,
-- and who added them, from the link's own token, without spending it.
--
-- The token is the link's secret: whoever holds it can already open the account, so the preview gives nothing the
-- link doesn't. It answers only for an invited account that hasn't been confirmed yet (the token is cleared once
-- used), and only the first name, the email and the words for "who added you". Supabase keeps the token hash in
-- auth.users.confirmation_token (the {{ .TokenHash }} of the invite email) and, on newer versions, in
-- auth.one_time_tokens too; either is read.
--
-- Safe to run twice: create or replace, then the grants.

create or replace function public.invite_preview(p_token_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_email text;
  v_meta jsonb;
  v_role text;
  v_owner text;
  v_coach text;
begin
  if p_token_hash is null or length(p_token_hash) < 20 or length(p_token_hash) > 200 or p_token_hash !~ '^[A-Za-z0-9_-]+$' then
    return null;
  end if;
  select u.id, u.email, u.raw_user_meta_data into v_id, v_email, v_meta
    from auth.users u
   where u.confirmation_token = p_token_hash and u.invited_at is not null and u.email_confirmed_at is null
   limit 1;
  if v_id is null and to_regclass('auth.one_time_tokens') is not null then
    execute 'select u.id, u.email, u.raw_user_meta_data from auth.one_time_tokens t join auth.users u on u.id = t.user_id
              where t.token_hash = $1 and t.token_type::text = ''confirmation_token'' and u.invited_at is not null and u.email_confirmed_at is null
              limit 1'
      into v_id, v_email, v_meta using p_token_hash;
  end if;
  if v_id is null then
    return null;
  end if;
  select c.role into v_role from public.coaches c where c.user_id = v_id and c.active limit 1;
  if v_role is not null then
    select c.display_first_name into v_owner from public.coaches c where c.role = 'owner' and c.active order by c.created_at limit 1;
  else
    select c.display_first_name into v_coach
      from public.coach_clients cc join public.coaches c on c.id = cc.coach_id and c.active
     where cc.client_id = v_id and cc.ended_at is null
     limit 1;
  end if;
  return jsonb_build_object(
    'first_name', nullif(btrim(coalesce(v_meta ->> 'first_name', '')), ''),
    'email', v_email,
    'role', v_role,
    'owner_first', v_owner,
    'coach_first', v_coach);
end;
$$;
revoke all on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

select public.record_migration(162, '162_invite_preview');
