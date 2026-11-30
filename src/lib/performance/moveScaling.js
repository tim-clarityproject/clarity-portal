import { deviceKey } from '../deviceStore';
import { saveOrQueue } from '../syncQueue';
import { debriefAnswersOp, loadDebriefRow } from './api';
import { SCALING_KEY, dropScaling, readScaling, scalingKnown, scalingToRow } from './debriefScaling';

// Sign out sends a weekly debrief's scaling pair still kept on the device (Stage E, the functionality tester's P2):
// for each week kept, the week's row is read with select=* (which tells whether 069 is there, with no request of its
// own), and once it is, the pair goes to that row and the device's copy goes. Before 069 they stay, counted as
// waiting, so "Wait" can help once Tim has run it. Quiet; resolves how many went.

function keptWeeks(userId) {
  const prefix = `${deviceKey(SCALING_KEY, userId)}:`;
  const out = [];
  try {
    const store = window.localStorage;
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const name = k.slice(prefix.length);
      const at = name.lastIndexOf(':');
      const week = Number(name.slice(at + 1));
      if (at > 0 && Number.isInteger(week)) out.push({ sprintId: name.slice(0, at), week });
    }
  } catch { /* storage blocked: nothing kept */ }
  return out;
}

export async function moveScaling(userId, { load = loadDebriefRow, save = saveOrQueue } = {}) {
  if (!userId) return 0;
  let moved = 0;
  for (const { sprintId, week } of keptWeeks(userId)) {
    const kept = readScaling(userId, sprintId, week);
    if (!kept || (kept.weekRating == null && !kept.notLower)) { dropScaling(userId, sprintId, week); continue; }
    let row;
    try { row = await load(userId, sprintId, week); } catch { break; } // offline: they wait
    if (!scalingKnown()) break; // before 069: they wait, counted
    if (!row) continue; // no row for that week yet: the debrief page makes it, and sends them with it
    if (row.week_rating != null || row.not_lower) { dropScaling(userId, sprintId, week); continue; }
    try {
      const r = await save(userId, debriefAnswersOp(userId, sprintId, week, scalingToRow(kept)));
      if (r?.status === 'superseded') continue;
      dropScaling(userId, sprintId, week);
      moved += 1;
    } catch {
      break;
    }
  }
  return moved;
}
