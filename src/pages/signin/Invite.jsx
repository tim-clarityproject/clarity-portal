import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { friendlyError, needsConnection, isOffline } from '../../lib/friendlyError';
import { rememberNext, SIGN_IN_PATHS } from '../../lib/signIn/addresses';
import { continueWithGoogle, takeOffStrangers } from '../../lib/signIn/flow';
import { stillSignedInAs } from '../../lib/signIn/linkRules';
import { handInInvite, inviteTokenOf, useLinkSession } from '../../lib/signIn/linkSession';
import { isLeaked, LEAKED, refusedAsLeaked, refusedAsLong, refusedAsShort, TOO_LONG, TOO_SHORT, tooLong, tooShort } from '../../lib/signIn/password';
import { invitedNotSetUp, termsRecord, TICK_THE_BOX } from '../../lib/signIn/terms';
import { DIDNT_SAVE, GOOGLE_DIDNT_WORK, inviteIsFor, inviteLine } from '../../lib/signIn/words';
import { ContinueWithGoogle, EmailField, Line, MainButton, Message, OrLine, PasswordField, SignInPage, TermsRow, Wait } from '../../components/signin/SignInParts';
import useEnter from '../../components/signin/useEnter';
import LinkNotWorking from './LinkNotWorking';

// Setting up from the coach's invite (M26: "Set up from your coach’s
// invite"). The coach has already added the first name, so there is no
// First name box: "Welcome, Sam", "Tim has set up your account." (the
// client's own coach), Continue with Google or a password, the one tick
// box, then Set my password and straight in to Home.
//
// The page sets a password without asking for the old one, so it is only
// ever shown to the account an invite link has just brought, or to one a
// coach set up that hasn't been finished yet. Anyone else who is signed
// in and opens this address is passed on in (the functionality tester,
// 13 Nov).
/** The invited person's names for the page, read as them once signed in: their first name, and who added them. */
async function namesFor(user) {
  let first = (user.user_metadata?.first_name || '').trim();
  let coach = '';
  let role = null;
  let owner = '';
  try {
    if (!first) {
      const { data } = await supabase.from('profiles').select('first_name').eq('id', user.id).maybeSingle();
      first = (data?.first_name || '').trim();
    }
    // An invited coach or Health Check partner (B138): their own coaches row, read before the code (049's own row),
    // and the owner's first name from 053's state, which needs no code either.
    const { data: mine } = await supabase.from('coaches').select('role, active').eq('user_id', user.id).limit(1);
    const own = Array.isArray(mine) ? mine[0] : null;
    if (own?.active) {
      role = own.role || 'coach';
      const { data: state } = await supabase.rpc('coach_auth_state');
      owner = (state?.owner_first_name || '').trim();
    } else {
      const { data: coaches } = await supabase.rpc('my_coach');
      const row = Array.isArray(coaches) ? coaches[0] : coaches;
      coach = (row?.display_first_name || row?.first_name || '').trim();
    }
  } catch { /* the page reads well without them */ }
  return { first, coach, role, owner };
}

export default function Invite() {
  const enter = useEnter();
  const { status, user: linkUser, fromLink, kind, landing } = useLinkSession(SIGN_IN_PATHS.invite);
  // B224: an invite's link is handed in only when they act (Set my password, Continue with Google). Until then the page
  // greets them from the link's token (162's invite_preview, which spends nothing); `handed` is the account it brought.
  const token = inviteTokenOf(landing);
  const waiting = status === 'waiting';
  const [handed, setHanded] = useState(null);
  const [dead, setDead] = useState(false);
  const [email, setEmail] = useState('');
  const user = handed || linkUser;
  // True once the device's sign-in is no longer the invited account's
  // (someone else signed in, in another tab, while this page sat open).
  const [over, setOver] = useState(false);
  const mine = (waiting && !over) || (status === 'ready' && Boolean(user) && !over && ((fromLink && kind === 'invite') || invitedNotSetUp(user)));
  const leaving = useRef(false);
  // `role`: an invited coach's or partner's coaches row (B138, B139), null for a client; `owner`: the owner's first name.
  const [names, setNames] = useState({ first: '', coach: '', role: null, owner: '' });
  const [password, setPassword] = useState('');
  const [ticked, setTicked] = useState(false);
  const location = useLocation();
  // Back from Google: it didn't work (said by the box, as before), or the
  // Google account they picked isn't the invited one (said under the
  // Google button, with whose invite it is).
  const [message, setMessage] = useState(() => {
    if (location.state?.wrongGoogle) return { at: 'google', lines: null };
    return location.state?.message ? { at: 'terms', lines: location.state.message } : null;
  });
  const busy = useRef(false);

  useEffect(() => {
    if (status !== 'ready' || !user || mine || leaving.current) return;
    leaving.current = true;
    enter(user);
  }, [status, user, mine, enter]);

  useEffect(() => {
    if (!mine) return undefined;
    let live = true;
    (async () => {
      if (waiting) {
        // Before 162, or should the preview not know the link, the page still opens ("Welcome"); the link itself is
        // checked when they press Set my password.
        const { data } = await supabase.rpc('invite_preview', { p_token_hash: token }).then((r) => r, () => ({ data: null }));
        if (!live || !data) return;
        setEmail(String(data.email || ''));
        setNames({ first: String(data.first_name || '').trim(), coach: String(data.coach_first || '').trim(), role: data.role || null, owner: String(data.owner_first || '').trim() });
        return;
      }
      const got = await namesFor(user);
      if (live) setNames(got);
    })();
    return () => { live = false; };
  }, [mine, user, waiting, token]);

  if (status === 'checking' || (status === 'ready' && !mine)) {
    return <SignInPage><Wait>Signing you in</Wait></SignInPage>;
  }
  if (dead || (status !== 'ready' && !waiting)) {
    // A new invite comes from the coach; a reset link sets a password too.
    return <LinkNotWorking />;
  }

  const say = (at, lines) => {
    setMessage({ at, lines });
    return undefined;
  };
  const tick = (next) => {
    setTicked(next);
    if (next && message?.at === 'terms') setMessage(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy.current) return undefined;
    setMessage(null);
    if (tooShort(password)) return say('password', TOO_SHORT);
    if (tooLong(password)) return say('password', TOO_LONG);
    if (!ticked) return say('terms', TICK_THE_BOX);
    if (isOffline()) return say('terms', needsConnection('Setting your password'));
    busy.current = true;
    try {
      if (await isLeaked(password)) return say('password', LEAKED);
      // B224: the link is handed in now, once, and only now; a link already used or run out says so here.
      let who = user;
      let role = names.role;
      if (!who) {
        const session = await handInInvite();
        if (!session?.user) return setDead(true);
        who = session.user;
        setHanded(who);
        ({ role } = await namesFor(who));
      }
      // A save goes to whoever is signed in on this device now: only ever
      // the account this page was opened for. Anyone else is passed on in.
      const now = await supabase.auth.getSession().catch(() => null);
      if (!stillSignedInAs(now?.data?.session, who.id)) return setOver(true);
      // A Google account with another email, left joined by an earlier
      // try, never stays on an account that is being finished.
      await takeOffStrangers(supabase, who);
      const { data, error } = await supabase.auth.updateUser({ password, data: termsRecord() }).catch((err) => ({ error: err }));
      if (error) {
        if (refusedAsLeaked(error)) return say('password', LEAKED);
        if (refusedAsShort(error)) return say('password', TOO_SHORT);
        if (refusedAsLong(error)) return say('password', TOO_LONG);
        return say('terms', friendlyError(error, DIDNT_SAVE.join(' '), 'Setting your password'));
      }
      try {
        await supabase.from('profiles').update({ terms_accepted: true }).eq('id', who.id);
      } catch { /* filled in on the next sign-in */ }
      leaving.current = true;
      // B139: an invited coach or partner goes straight on to the coach portal's own stops (Set up your authenticator),
      // never the client's Home (Google Workspace takes a new user straight into the product).
      if (role) rememberNext('/coach');
      return enter(data?.user || who);
    } finally {
      busy.current = false;
    }
  };

  const google = async () => {
    setMessage(null);
    if (!ticked) return say('terms', TICK_THE_BOX);
    if (isOffline()) return say('terms', needsConnection('Signing in'));
    if (busy.current) return undefined;
    busy.current = true;
    // B224: the link is handed in now, as for a password.
    let who = user;
    let role = names.role;
    if (!who) {
      const session = await handInInvite();
      if (!session?.user) { busy.current = false; return setDead(true); }
      who = session.user;
      setHanded(who);
      ({ role } = await namesFor(who));
    }
    // Google is joined to whoever is signed in on this device now: only
    // ever the account this page was opened for (as for a password).
    const now = await supabase.auth.getSession().catch(() => null);
    if (!stillSignedInAs(now?.data?.session, who.id)) {
      busy.current = false;
      return setOver(true);
    }
    // Google is joined to the invited account, so no second account is made. A coach comes back to the coach portal (B139).
    if (role) rememberNext('/coach');
    const { error } = await continueWithGoogle(supabase, { from: SIGN_IN_PATHS.invite, ticked: true, joinTo: who.email }).catch((err) => ({ error: err }));
    if (error) {
      busy.current = false;
      say('terms', isOffline(error) ? needsConnection('Signing in') : GOOGLE_DIDNT_WORK);
    }
    // On its way to Google the page stays as it is. The buttons work
    // again shortly, for someone who comes back with the browser's Back.
    else setTimeout(() => { busy.current = false; }, 3000);
    return undefined;
  };

  const at = (place) => {
    if (message?.at !== place) return null;
    return <Message lines={place === 'google' ? inviteIsFor(user?.email || email) : message.lines} />;
  };

  return (
    <SignInPage title={names.first ? `Welcome, ${names.first}` : 'Welcome'} onSubmit={submit}>
      <Line>{inviteLine({ role: names.role, ownerFirst: names.owner, coachFirst: names.coach })}</Line>
      {(user?.email || email) && <EmailField value={user?.email || email} readOnly />}
      <PasswordField autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {at('password')}
      <TermsRow checked={ticked} onChange={tick} />
      {at('terms')}
      <MainButton>Set my password</MainButton>
      <OrLine />
      <ContinueWithGoogle onClick={google} />
      {at('google')}
    </SignInPage>
  );
}
