import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { friendlyError, needsConnection, isOffline } from '../../lib/friendlyError';
import { peekNext, rememberNext, SIGN_IN_PATHS, takeNext } from '../../lib/signIn/addresses';
import { deviceClockLooksWrong } from '../../lib/signIn/clock';
import { continueWithGoogle } from '../../lib/signIn/flow';
import { isCoachPlace } from '../../lib/signIn/coachAuth';
import { appOfSignInPage, noteStartedIn } from '../../lib/signIn/startedIn';
import { emailChangeLink } from '../../lib/signIn/linkSession';
import { rememberEmail } from '../../lib/signIn/remembered';
import { CLOCK_LOOKS_WRONG, DIDNT_SIGN_IN, EMAIL_LINK_OVER_SIGNED_OUT, GOOGLE_DIDNT_WORK, NO_MATCH, ONE_LINK_OPENED, TOO_MANY } from '../../lib/signIn/words';
import { Alt, ContinueWithGoogle, EmailField, MainButton, Message, Note, OrLine, PasswordField, SignInPage, TextLink } from '../../components/signin/SignInParts';
import useEnter, { useAlreadyIn } from '../../components/signin/useEnter';

// Sign in (M26: "Sign in" and "Sign in, details don’t match"; the 25 Nov
// example page draws it: Email and Password with their names inside, Sign
// in, "or", Continue with Google, Forgotten your password?). People always stay signed in on their own
// devices, so there is no "Remember me". After signing in they land where
// their link pointed, otherwise Home.
//
// `coach` makes it the coaches' own page (M26: "Coach sign in"), at its
// own address: the same boxes, its own title, and no Create my account
// link. The authenticator code follows either way (signInStop).
export default function SignIn({ coach = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const enter = useEnter();
  const here = coach ? SIGN_IN_PATHS.coach : SIGN_IN_PATHS.signIn;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState(location.state?.message || null);
  const leaving = useRef(false);
  const busy = useRef(false);

  // Where they were heading when they were asked to sign in.
  // The app this sign-in started in decides where it lands (APP2): Sign in is
  // the client app's, Coach sign in the coach app's, whatever the person's role.
  noteStartedIn(appOfSignInPage(coach));
  useEffect(() => {
    if (location.state?.returnTo) rememberNext(location.state.returnTo);
    // A coach with nowhere else to go lands in the coach portal (Phase 6a).
    else if (coach && !peekNext()) rememberNext('/coach');
    // A coach portal address left over in this tab never takes the client app's sign-in there.
    else if (!coach && isCoachPlace(peekNext())) takeNext();
  }, []);

  // A sign-in from before the owner reset this coach's authenticator
  // (Phase 6a run 5): it is let go here, before anything else, and the
  // page says why.
  const letGo = useRef(Boolean(location.state?.signOut));
  if (letGo.current) leaving.current = true;
  useEffect(() => {
    if (!letGo.current) return;
    letGo.current = false;
    supabase.auth.signOut({ scope: 'local' }).catch(() => null).finally(() => { leaving.current = false; });
    navigate(location.pathname, { replace: true, state: { message: location.state?.message } });
  }, []);

  // Already signed in (another tab, or coming back to this address): on they go.
  useAlreadyIn(leaving);

  // A device clock more than 5 minutes out can sign people out, so the
  // page says so, calmly, above Continue with Google (Tim, 13 Nov).
  const [clockOut, setClockOut] = useState(false);
  // Checked again when they come back to the page (from setting the
  // clock, say), so the line goes once the clock is right.
  useEffect(() => {
    let live = true;
    // One question at a time: coming back to the page tells it twice
    // (shown, then in front), and a slow answer must never land after a
    // newer one and put the line back (the break-it tester, 13 Nov).
    let asking = false;
    const check = () => {
      if (asking) return;
      asking = true;
      deviceClockLooksWrong().then((out) => {
        asking = false;
        if (live) setClockOut(out);
      });
    };
    const back = () => { if (document.visibilityState === 'visible') check(); };
    check();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, []);

  // A change-of-email link opened in a browser that isn't signed in ends
  // up here (its page is inside the portal). Say how the link went.
  const [oneOpened, setOneOpened] = useState(false);
  useEffect(() => {
    let live = true;
    emailChangeLink?.then((outcome) => {
      if (!live || leaving.current) return;
      if (outcome === 'half') setOneOpened(true);
      if (outcome === 'failed') setMessage((now) => now || EMAIL_LINK_OVER_SIGNED_OUT);
    });
    return () => { live = false; };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setMessage(null);
    if (!email.trim() || !password) return setMessage(NO_MATCH);
    if (isOffline()) return setMessage(needsConnection('Signing in'));
    // One sign-in at a time: Enter twice, or a double click, asks once.
    if (busy.current) return undefined;
    busy.current = true;
    leaving.current = true;
    let result;
    try {
      result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    } catch (error) {
      result = { error };
    }
    const { data, error } = result;
    if (!error && data?.user) return enter(data.user);
    busy.current = false;
    leaving.current = false;
    // Supabase only says "not confirmed" when the password was right.
    if (error?.code === 'email_not_confirmed' || /email not confirmed/i.test(error?.message || '')) {
      rememberEmail(email);
      return navigate(SIGN_IN_PATHS.checkEmail, { state: { email: email.trim() } });
    }
    if (error?.status === 429) return setMessage(TOO_MANY);
    // "Doesn’t match" only when that is what Supabase said. Another refusal
    // (the account is switched off, email sign-in is off) must not send
    // someone round and round resetting a password that was right.
    const said = error?.code || '';
    if (said === 'invalid_credentials' || /invalid login credentials/i.test(error?.message || '') || (error?.status === 400 && !said)) return setMessage(NO_MATCH);
    return setMessage(friendlyError(error, DIDNT_SIGN_IN.join(' '), 'Signing in'));
  };

  const google = async () => {
    setMessage(null);
    if (isOffline()) return setMessage(needsConnection('Signing in'));
    if (busy.current) return undefined;
    busy.current = true;
    const { error } = await continueWithGoogle(supabase, { from: here }).catch((err) => ({ error: err }));
    if (error) {
      busy.current = false;
      setMessage(isOffline(error) ? needsConnection('Signing in') : GOOGLE_DIDNT_WORK);
    }
    // On its way to Google the page stays as it is. The buttons work
    // again shortly, for someone who comes back with the browser's Back.
    else setTimeout(() => { busy.current = false; }, 3000);
    return undefined;
  };

  return (
    <SignInPage title={coach ? 'Coach sign in' : 'Sign in'} onSubmit={submit}>
      {clockOut ? <Note>{CLOCK_LOOKS_WRONG}</Note> : null}
      {oneOpened ? <Note>{ONE_LINK_OPENED}</Note> : null}
      <EmailField value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField value={password} onChange={(e) => setPassword(e.target.value)} />
      <Message lines={message} />
      <MainButton>Sign in</MainButton>
      <OrLine />
      <ContinueWithGoogle onClick={google} />
      <Alt><TextLink to={SIGN_IN_PATHS.forgot} state={{ email: email.trim(), coach }}>Forgotten your password?</TextLink></Alt>
      {coach ? null : <Alt>New here? <TextLink to={SIGN_IN_PATHS.create}>Create my account</TextLink></Alt>}
    </SignInPage>
  );
}
