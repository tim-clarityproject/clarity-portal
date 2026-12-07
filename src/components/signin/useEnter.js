import { useCallback, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { sessionManager } from '../../lib/sessionManager';
import { peekNext, rememberNext, takeNext } from '../../lib/signIn/addresses';
import { isCoachPlace } from '../../lib/signIn/coachAuth';
import { goToStop, signInStop } from '../../lib/signIn/flow';
import { landingForApp, startedIn } from '../../lib/signIn/startedIn';
import { playSignInMoment } from './signInMoment';

/** Where this sign-in is heading: where their link pointed, otherwise the landing of the app it started in. */
export function heading() {
  return peekNext() || landingForApp(startedIn());
}

/**
 * Lets someone in once they have proved who they are: first any stop
 * they still owe (the authenticator code, Before you start), then where
 * their link pointed, otherwise Home (Tim, 11 Nov). Going in plays the
 * sign-in moment (polish 1, rule 24), once in a visit; `moment: false`
 * for someone who was already signed in.
 */
export default function useEnter() {
  const navigate = useNavigate();
  return useCallback(async (user, { state, moment = true } = {}) => {
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) sessionManager.saveSessionMetadata(data.session);
    } catch { /* the session's own record is enough */ }
    // A coach heading into the coach portal owes its stops too (Phase 6a
    // run 5): the authenticator set up, its codes saved. Clients never.
    // With nowhere kept, they land by the app the sign-in started in, never
    // by their role (APP2): Sign in lands on Home, Coach sign in in the
    // coach portal, Google's round trip included.
    const next = heading();
    const stop = await signInStop(supabase, user, { coach: isCoachPlace(next) });
    if (stop) {
      // The stop's page carries on to the same place.
      if (stop !== 'signedOut') rememberNext(next);
      await goToStop(supabase, navigate, stop);
    } else {
      if (moment) playSignInMoment();
      navigate(takeNext(next), { replace: true, state });
    }
  }, [navigate]);
}

/**
 * Sign in and Create my account, opened by someone already signed in.
 *   - Someone fully in (another tab, or coming back to this address) is
 *     passed on to where they were heading.
 *   - Someone who signs in elsewhere while this page sits open is passed
 *     on too, through any stop they still owe.
 *   - Someone only half in when the page opened (held at Before you start,
 *     or at Enter your code) came here to start again, perhaps with
 *     another account: that half sign-in is let go on this device, so the
 *     page works. Otherwise they could never reach Sign in again.
 * @param {{ current: boolean }} leaving set by the page while its own sign-in is under way
 */
export function useAlreadyIn(leaving) {
  const { user, isLoading } = useContext(AuthContext);
  const enter = useEnter();
  // Who was signed in when the page opened: null until that is known.
  const opened = useRef(null);
  useEffect(() => {
    if (isLoading) return;
    if (opened.current === null) opened.current = user?.id || 'nobody';
    if (!user || leaving.current) return;
    leaving.current = true;
    (async () => {
      const halfIn = opened.current === user.id ? await signInStop(supabase, user, { coach: isCoachPlace(heading()) }) : null;
      if (!halfIn) return enter(user, { moment: false });
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch { /* the page still works: signing in replaces it */ }
      leaving.current = false;
      return undefined;
    })();
  }, [isLoading, user, enter, leaving]);
}
