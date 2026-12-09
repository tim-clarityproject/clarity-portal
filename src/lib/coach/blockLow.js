// A block of hours running low (cycle 25; NEXT.md 9 Dec 08:22, answer 2, Harvest's budget alert): once a block has
// 2 hours or fewer left, Needs you says so, "Joaquín has 2 hours left. Offer a new block?", and the row opens the
// client's page, where the block and its Edit engagement are. Worked out from the coach's own rows (the engagement's
// hours, its packs, the time logged and the sessions held: model.js's timeCredit), so it shows on every device.
// Plain rules with no window: tests/performance/c25-kinds.test.mjs.
import { BLOCK_LOW_MINUTES, blockLowTitle, firstName, hoursLeftLine, timeCredit } from './model.js';

/**
 * Needs you's rows for the blocks running low: { key, kind: 'block_low', title, line, when, day, data: { to } }. Only an
 * active block of hours (152's 'hours') with hours bought; pro bono too, since its hours still run out.
 */
export function blockLowItems({ engagements = [], packs = [], entries = [], sessions = [], clients = [], now = new Date(), today = null } = {}) {
  const out = [];
  for (const e of engagements || []) {
    if (!e || e.kind !== 'hours' || e.status === 'ended' || !e.profile_id) continue;
    const credit = timeCredit(e, packs, entries, now, sessions);
    if (!credit || credit.left > BLOCK_LOW_MINUTES) continue;
    const client = (clients || []).find((c) => c && (c.id === e.profile_id || c.profile_id === e.profile_id));
    out.push({
      key: `block_low:${e.id}:${credit.total}`,
      kind: 'block_low',
      title: blockLowTitle(firstName(client?.name || ''), credit.left),
      line: hoursLeftLine(credit),
      when: '',
      day: today,
      data: { to: `/coach/clients/${e.profile_id}`, engagementId: e.id },
    });
  }
  return out;
}
