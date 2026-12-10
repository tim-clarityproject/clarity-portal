import { createContext, useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Loading } from '../../components/design';
import { useAppToday } from './dayZone';
import { localToday } from './rows';

// B429 widened (cycle 33; NEXT.md 10 Dec 10:22 answer 3): every client page that fixes "today" when it opens (the
// Monthly review, the Dashboard, Peak moments, the Travel plan) fixes it only once the person's saved zone is known, as
// the Daily plan and review do (dayZone.js): a Chicago device on a London account at 23:45 is on London's day. The gate
// waits (the device's copy of the zone at once, else one read of the settings row, at most DAY_ZONE_WAIT_MS), then hands
// the day down; when the saved zone changes afterwards, the day handed down follows it.

const TodayContext = createContext(null);

/**
 * Shows a page's loading state until the person's saved zone is known, then its children with today. `children` may
 * be a function of today (a page that should start again on a new day keys itself by it).
 */
export function AppTodayGate({ label = 'Loading your day', children }) {
  const { user } = useContext(AuthContext);
  const today = useAppToday(user?.id);
  if (!today) return <div className="ui-root plan-builder-wait"><Loading label={label} className="ds-loading--page" /></div>;
  return <TodayContext.Provider value={today}>{typeof children === 'function' ? children(today) : children}</TodayContext.Provider>;
}

/** Today under an AppTodayGate (the app's day on the saved zone); outside one, the app's day as it reads now. */
export function useGatedToday() {
  return useContext(TodayContext) || localToday();
}
