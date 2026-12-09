import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { friendlyError, needsConnection, isOffline } from '../../lib/friendlyError';
import { returnAddress, SIGN_IN_PATHS } from '../../lib/signIn/addresses';
import { continueWithGoogle } from '../../lib/signIn/flow';
import { isLeaked, LEAKED, refusedAsLeaked, refusedAsLong, refusedAsShort, TOO_LONG, TOO_SHORT, tooLong, tooShort } from '../../lib/signIn/password';
import { forgetHandedSignUpEmail, handedSignUpEmail, rememberEmail } from '../../lib/signIn/remembered';
import { termsRecord, TICK_THE_BOX } from '../../lib/signIn/terms';
import { ADD_FIRST_NAME, ALREADY_AN_ACCOUNT, cleanName, EMAIL_NOT_RIGHT, GOOGLE_DIDNT_WORK, looksLikeEmail, TOO_MANY } from '../../lib/signIn/words';
import { Alt, ContinueWithGoogle, EmailField, Field, MainButton, Message, OrLine, PasswordField, SignInPage, TermsRow, TextLink } from '../../components/signin/SignInParts';
import useEnter, { useAlreadyIn } from '../../components/signin/useEnter';
import { inviteTokenOf } from '../../lib/signIn/inviteLink';
import LinkNotWorking from './LinkNotWorking';

// Create my account (M26: "Create my account" and its three messages).
// One page: First name, Email, Password and the one tick box. Google
// sign-ups skip First name, because Google gives the name. Nothing is
// greyed out: pressing Create my account or Continue with Google without
// the tick says "Tick the box to carry on." beside the box. An email
// sign-up confirms its email before it gets in.
export default function CreateAccount() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const enter = useEnter();
  // A guest's or the Health Check's "Create my free account" brings the email with it, on the device and never in the
  // address (fix list 4, w): the router's state from a guest page, the short handover from the Health Check's new tab.
  // An older address's ?email= is ignored, and taken out of the address below.
  const location = useLocation();
  // A guest's Create my free account brings the first name the coach typed (C22-FG1, 154's guest_open), in the router's
  // state like the email; they can still change it.
  const [firstName, setFirstName] = useState(() => { const n = location.state?.firstName; return typeof n === 'string' ? n.trim().slice(0, 80) : ''; });
  const [email, setEmail] = useState(() => {
    const s = location.state?.email;
    return (typeof s === 'string' && s.trim() ? s.trim().slice(0, 254) : '') || handedSignUpEmail();
  });
  useEffect(() => { forgetHandedSignUpEmail(); }, []);
  useEffect(() => {
    if (!searchParams.has('email')) return;
    const q = new URLSearchParams(searchParams);
    q.delete('email');
    const rest = q.toString();
    navigate({ pathname: location.pathname, search: rest ? `?${rest}` : '', hash: location.hash }, { replace: true, state: location.state });
  }, [searchParams, navigate, location.pathname, location.hash, location.state]);
  const [password, setPassword] = useState('');
  const [ticked, setTicked] = useState(false);
  // One message at a time, shown where M26 draws it: { at, lines }.
  const [message, setMessage] = useState(() => (location.state?.message ? { at: 'terms', lines: location.state.message } : null));
  const busy = useRef(false);
  const leaving = useRef(false);

  useAlreadyIn(leaving);

  // A coach's set-up link (the welcome email's "Set my password"; follow-up 5) works for 7 days: once it has ended,
  // Link not working says who to ask for a new one. The page shows as usual while it is asked, and whenever the
  // answer can't be had (no connection, or 064 not run yet).
  const [invite, setInvite] = useState(null);
  const hasInvite = searchParams.has('invite');
  const inviteToken = inviteTokenOf(searchParams);
  useEffect(() => {
    if (!hasInvite) return undefined;
    if (!inviteToken) { setInvite({ state: 'ended', coach: '' }); return undefined; }
    let live = true;
    Promise.resolve(supabase.rpc('client_invite_link_state', { p_token: inviteToken }))
      .then(({ data, error }) => { if (live && !error && data && typeof data.state === 'string') setInvite(data); })
      .catch(() => {});
    return () => { live = false; };
  }, [hasInvite, inviteToken]);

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
    // A name of nothing but spaces, or of characters nobody can see, is no name.
    const name = cleanName(firstName);
    if (!name) return say('name', ADD_FIRST_NAME);
    if (!looksLikeEmail(email)) return say('email', EMAIL_NOT_RIGHT);
    if (tooShort(password)) return say('password', TOO_SHORT);
    if (tooLong(password)) return say('password', TOO_LONG);
    if (!ticked) return say('terms', TICK_THE_BOX);
    if (isOffline()) return say('terms', needsConnection('Creating an account'));
    busy.current = true;
    try {
      if (await isLeaked(password)) return say('password', LEAKED);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: returnAddress('confirmed', window.location.origin),
          data: { first_name: name, ...termsRecord() },
        },
      }).catch((err) => ({ error: err }));
      if (error) {
        if (error.status === 422 && /already|registered|exists/i.test(error.message || '')) return say('email', ALREADY_AN_ACCOUNT);
        if (error.code === 'user_already_exists' || error.code === 'email_exists') return say('email', ALREADY_AN_ACCOUNT);
        if (refusedAsLeaked(error)) return say('password', LEAKED);
        if (refusedAsShort(error)) return say('password', TOO_SHORT);
        if (refusedAsLong(error)) return say('password', TOO_LONG);
        if (error.status === 429) return say('terms', TOO_MANY);
        if (error.code === 'email_address_invalid' || (error.code === 'validation_failed' && /email/i.test(error.message || ''))) return say('email', EMAIL_NOT_RIGHT);
        return say('terms', friendlyError(error, 'That didn’t create your account. Check your connection and try again.', 'Creating an account'));
      }
      // An email that already has an account: Supabase answers as if it
      // had worked, with an account that has no way to sign in.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return say('email', ALREADY_AN_ACCOUNT);
      rememberEmail(email);
      // With email confirmation switched off there is a session at once.
      if (data?.session?.user) {
        leaving.current = true;
        return enter(data.session.user);
      }
      return navigate(SIGN_IN_PATHS.checkEmail, { state: { email: email.trim() } });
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
    const { error } = await continueWithGoogle(supabase, { from: SIGN_IN_PATHS.create, ticked: true }).catch((err) => ({ error: err }));
    if (error) {
      busy.current = false;
      say('terms', isOffline(error) ? needsConnection('Signing in') : GOOGLE_DIDNT_WORK);
    }
    // On its way to Google the page stays as it is. The buttons work
    // again shortly, for someone who comes back with the browser's Back.
    else setTimeout(() => { busy.current = false; }, 3000);
    return undefined;
  };

  const at = (place) => (message?.at === place ? <Message lines={message.lines} /> : null);

  if (invite?.state === 'ended') return <LinkNotWorking coach={invite.coach || ''} />;

  return (
    <SignInPage title="Create your account" onSubmit={submit}>
      <Field label="First name" type="text" name="given-name" autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={80} />
      {at('name')}
      <EmailField value={email} onChange={(e) => setEmail(e.target.value)} />
      {at('email')}
      <PasswordField autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {at('password')}
      <TermsRow checked={ticked} onChange={tick} />
      {at('terms')}
      <MainButton>Create my account</MainButton>
      <OrLine />
      <ContinueWithGoogle onClick={google} />
      <Alt>Already have an account? <TextLink to={SIGN_IN_PATHS.signIn}>Sign in</TextLink></Alt>
    </SignInPage>
  );
}
