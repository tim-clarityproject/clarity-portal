import { useEffect, useRef } from 'react';
import { useToast } from '../../components/design';
import { closeRows, engagementToSave, pastWords } from '../../lib/coach/day';
import { rowsOf, saveRows } from '../../lib/coach/store';
import { currentEngagement } from './clientData';
import { useCoachingEnded } from './crmParts';
import { useCoachPortal } from './parts';

// B259: a close planned for after the client's last session (ClosePage's "End after their last session") is carried
// out here on that day, once the last session has passed (closeEnd.js closeDue): the client moves to Past clients with
// the planned day as their end, the engagement ends, and "when coaching ends" runs as a close made by hand. Loaded only
// when one is due (CoachApp's DueCloses), once per client per visit.
export default function DueCloseRun({ due }) {
  const { userId, state, sessions, sessionPeople, sessionsOlder } = useCoachPortal();
  const ended = useCoachingEnded();
  const toast = useToast();
  const done = useRef(new Set());
  useEffect(() => {
    for (const profile of due) {
      if (done.current.has(profile.id)) continue;
      done.current.add(profile.id);
      const day = profile.getting_started.close.ends_on;
      const kept = engagementToSave(currentEngagement(rowsOf(state, 'engagements'), { profileId: profile.id }), sessions, sessionPeople, sessionsOlder);
      const rows = closeRows(profile, kept, day);
      saveRows(userId, [['client_profiles', rows.profile], ...(rows.engagement ? [['engagements', rows.engagement]] : [])])
        .then(() => ended(rows.profile).catch(() => null))
        .then(() => toast.show(pastWords(profile.name)))
        .catch(() => { done.current.delete(profile.id); });
    }
  }, [due, userId, state, sessions, sessionPeople, sessionsOlder, ended, toast]);
  return null;
}
