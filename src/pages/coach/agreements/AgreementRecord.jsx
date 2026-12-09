import { useEffect, useRef, useState } from 'react';
import { Button, Dropdown, SlidePanel, useToast } from '../../../components/design';
import ZoneSearch from '../../../components/design/ZoneSearch';
import { FundingFields, InvoicingFields, NO_ORG, PriceField, draftFrom, engagementSave } from '../engagementParts';
import { asks } from '../../../lib/coach/engagementForm';
import { saveRows } from '../../../lib/coach/store';
import { coachZoneOf } from '../../../lib/coach/calendar';
import { CURRENCY_LIST } from '../../../lib/agreements/currency';
import { firstName } from '../../../lib/coach/model';
import { possessive } from '../../../lib/possessive';
import { deviceZone } from '../../../lib/time';
import { useCoachPortal } from '../parts';

// The client's record from the agreement's check (NEXT.md 8 Dec 00:35, answer 1; the Stripe pattern of editing the
// customer from the invoice): where they are, who pays, how they're invoiced and the price of a session, each kept
// once, the zone on the client's row and the rest on their engagement. "Edit" on the check opens this sheet; Save my
// edit changes the client's record and the check reads it again (Builder.jsx carries it afresh: fromEngagement.js).
// Fields carry data-field, as the set-up's do, so the browser tests and scenario drivers reach them by name.

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const CURRENCIES = CURRENCY_LIST.map((c) => ({ value: c, label: c }));

/**
 * `profile`: the client's row; `engagement`: the engagement the agreement was made from (or null: then only the zone);
 * `onSaved({ profile, engagement, org })` once the rows are kept.
 */
export default function AgreementRecord({ open, onClose, profile, engagement, currency = null, onSaved }) {
  const p = useCoachPortal();
  const toast = useToast();
  const reader = coachZoneOf(p.settings, deviceZone());
  const [zone, setZone] = useState({ zone: null, place: null });
  const [draft, setDraft] = useState(null);
  const [newOrg, setNewOrg] = useState(NO_ORG);
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  useEffect(() => {
    if (!open) return;
    setZone({ zone: profile?.time_zone || null, place: profile?.time_zone_place || null });
    setDraft(engagement ? { ...draftFrom(engagement), ...(engagement.currency ? {} : { currency: currency || 'GBP' }) } : null);
    setNewOrg(NO_ORG);
    setProblem(null);
  // Only when it opens: what's typed stays while it is open.
  }, [open]);
  if (!profile) return null;
  const first = firstName(profile.name) || 'them';
  const set = (change) => { setDraft((d) => ({ ...d, ...change })); setProblem(null); };
  const priceShown = Boolean(draft) && (asks(draft.kind, 'price') || Boolean(draft.invoicing));

  const save = async () => {
    if (busy.current) return;
    const nextProfile = { ...profile, time_zone: zone.zone || null, time_zone_place: zone.zone ? zone.place || null : null };
    let rows = [];
    let row = null;
    let org = null;
    if (draft) {
      const made = engagementSave({
        draft, newOrg, before: engagement, profile: nextProfile,
        ctx: { userId: p.userId, coach: p.coach, organisations: p.organisations, allSessions: p.sessions, sessionPeople: p.sessionPeople, sessionsOlder: p.sessionsOlder, todayKey: p.todayKey },
      });
      if (made.problem) { setProblem(made.problem); return; }
      rows = made.rows;
      row = made.row;
      org = made.org || null;
      // The currency they settle in, kept on the engagement even while it holds no price (098 allows it).
      if (row && row.price_minor == null && draft.currency) row.currency = draft.currency;
    }
    // One row for the client: the zone, and the organisation they join when one funds them (engagementSave's).
    const joined = rows.find(([table]) => table === 'client_profiles')?.[1];
    const person = joined ? { ...joined, time_zone: nextProfile.time_zone, time_zone_place: nextProfile.time_zone_place } : nextProfile;
    rows = [['client_profiles', person], ...rows.filter(([table]) => table !== 'client_profiles')];
    busy.current = true;
    try {
      await saveRows(p.userId, rows);
    } catch {
      busy.current = false;
      toast.error(SAVE_PROBLEM);
      return;
    }
    busy.current = false;
    onSaved({ profile: person, engagement: row, org });
  };

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      eyebrow="Agreement"
      title={`${possessive(first)} details`}
      className="ab-record"
      footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" data-action="save-record" onClick={save}>Save my edit</Button></div>}
    >
      <div className="cc-field" data-field="zone">
        <ZoneSearch label="Time zone" zone={zone.zone} place={zone.place} readerZone={reader} onChange={({ zone: z, place }) => { setZone({ zone: z, place }); setProblem(null); }} />
      </div>
      {draft && draft.kind !== 'pro_bono' && (
        <FundingFields draft={draft} set={set} newOrg={newOrg} setNewOrg={setNewOrg} problem={problem} who={first} profileId={profile?.id || null} question={`Who pays for ${possessive(first)} coaching?`} />
      )}
      {draft && <InvoicingFields draft={draft} set={set} problem={problem} who={first} />}
      {draft && asks(draft.kind, 'price') && (
        <div className="cc-field"><PriceField value={draft.price} currency={draft.currency || 'GBP'} onChange={(v) => set({ price: v })} onCurrency={(c) => set({ currency: c })} /></div>
      )}
      {draft && !priceShown && (
        <div className="cc-field" data-field="currency"><Dropdown label="Currency" options={CURRENCIES} value={draft.currency || 'GBP'} onChange={(c) => set({ currency: c })} /></div>
      )}
      <p className="cc-note">{`This changes ${possessive(first)} record, so their sessions and invoices follow it too.`}</p>
    </SlidePanel>
  );
}
