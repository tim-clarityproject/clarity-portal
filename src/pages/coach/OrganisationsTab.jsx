import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, SlidePanel, TextBox, TextField, useToast } from '../../components/design';
import ZoneSearch from '../../components/design/ZoneSearch';
import { AddLink, Card, Empty } from '../../components/design/Blocks';
import { newId, removeRow, rowsOf, saveRow } from '../../lib/coach/store';
import { clean, isEmail } from '../../lib/coach/model';
import { orgClients, sessionsUsedTotal } from '../../lib/coach/orgAccount';
import { coachZoneOf } from '../../lib/coach/calendar';
import { deviceZone } from '../../lib/time';
import { countWords } from '../../lib/coach/numbers';
import { PersonRow } from './peopleParts';
import { useCoachPortal } from './parts';

// Organisations (follow-up 16, item 3; the HubSpot and Pipedrive pattern of companies beside people): the owner's list
// of organisations on Clients, each opening its page, and the one form for an organisation's record (Add organisation,
// and Edit on its page): its name, billing contact and email, address, time zone and notes. Only the owner adds or
// changes an organisation (026's rule; 098 adds the record's columns).

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const blank = (org) => ({
  id: org?.id || newId(), name: org?.name || '', contact: org?.billing_contact || '', email: org?.billing_email || '', address: org?.address || '',
  zone: org?.time_zone || null, place: org?.time_zone_place || null, notes: org?.notes || '',
});

/** Add organisation, or Edit its record: one form. `org` is the record being edited, or null for a new one. */
export function OrganisationPanel({ open, onClose, org = null, onSaved }) {
  const { userId, organisations, settings } = useCoachPortal();
  const toast = useToast();
  const [f, setF] = useState(() => blank(org));
  const [problem, setProblem] = useState(null);
  useEffect(() => { if (open) { setF(blank(org)); setProblem(null); } }, [open, org]);
  const set = (change) => { setF((v) => ({ ...v, ...change })); setProblem(null); };
  const save = async () => {
    const name = clean(f.name);
    const email = clean(f.email).toLowerCase();
    if (!name) { setProblem({ at: 'name', line: 'Type the organisation’s name to carry on.' }); return; }
    if (!org && organisations.some((o) => o.name.toLowerCase() === name.toLowerCase())) { setProblem({ at: 'name', line: 'You have an organisation with that name already.' }); return; }
    if (email && !isEmail(email)) { setProblem({ at: 'email', line: 'That email doesn’t look right. Check it and try again.' }); return; }
    const row = {
      ...(org || { created_by: userId }), id: f.id, name: name.slice(0, 120), billing_contact: clean(f.contact).slice(0, 120) || null, billing_email: email || null,
      address: String(f.address || '').trim().slice(0, 500) || null, time_zone: f.zone || null, time_zone_place: f.zone ? f.place || null : null, notes: String(f.notes || '').trim().slice(0, 4000) || null,
    };
    try {
      const status = await saveRow(userId, 'organisations', row);
      toast.saved({ message: status === 'queued' ? 'Will sync' : org ? 'Saved' : `${row.name} is in your organisations`, long: true, onUndo: () => (org ? saveRow(userId, 'organisations', org) : removeRow(userId, 'organisations', row.id)) });
      onClose();
      onSaved?.(row);
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : SAVE_PROBLEM);
    }
  };
  const at = (key) => (problem?.at === key ? <p className="cc-problem" role="alert">{problem.line}</p> : null);
  return (
    <SlidePanel open={open} onClose={onClose} title={org ? `Edit ${org.name}` : 'Add organisation'} draftKey={`organisation:${org?.id || 'new'}`} footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={save}>{org ? 'Save my edit' : 'Add organisation'}</Button></div>}>
      <div className="cc-field"><TextField label="Name" value={f.name} maxLength={120} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />{at('name')}</div>
      <div className="cc-field cc-two">
        <TextField label="Billing contact" value={f.contact} maxLength={120} autoComplete="off" placeholder="Optional" onChange={(e) => set({ contact: e.target.value })} />
        <div><TextField label="Billing email" type="email" value={f.email} autoComplete="off" placeholder="Optional" onChange={(e) => set({ email: e.target.value })} />{at('email')}</div>
      </div>
      <div className="cc-field"><TextBox label="Address" value={f.address} maxLength={500} placeholder="Optional" onChange={(v) => set({ address: typeof v === 'string' ? v : v?.target?.value ?? '' })} /></div>
      <div className="cc-field"><ZoneSearch label="Time zone" zone={f.zone} place={f.place} readerZone={coachZoneOf(settings, deviceZone())} onChange={({ zone, place }) => set({ zone, place })} /></div>
      <div className="cc-field"><TextBox label="Notes" value={f.notes} maxLength={4000} placeholder="Optional" onChange={(v) => set({ notes: typeof v === 'string' ? v : v?.target?.value ?? '' })} /></div>
      <p className="cc-note">Invoices for coaching an organisation funds go to its billing email, unless its billing profile names another.</p>
    </SlidePanel>
  );
}

/** Each organisation's facts as its row shows them ("2 clients", "6 sessions used", its place), by id. */
export function useOrgFacts() {
  const { organisations, clients, state, agreements = [], agreementVersions = [] } = useCoachPortal();
  return useMemo(() => {
    const engagements = rowsOf(state, 'engagements');
    const packs = rowsOf(state, 'engagement_packs');
    return new Map(organisations.map((o) => {
      const people = orgClients({ orgId: o.id, orgName: o.name, clients, engagements, agreements, versions: agreementVersions });
      const used = sessionsUsedTotal(people, packs);
      return [o.id, [people.length ? countWords(people.length, 'client') : 'No clients yet', used ? `${countWords(used, 'session')} used` : null, o.time_zone_place || o.city || null]];
    }));
  }, [organisations, clients, state, agreements, agreementVersions]);
}

/** Clients' Organisations tab (the owner's): each organisation with its clients and sessions used, opening its page. */
export default function OrganisationsTab() {
  const { organisations } = useCoachPortal();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const facts = useOrgFacts();
  const rows = [...organisations].sort((a, b) => a.name.localeCompare(b.name)).map((o) => ({ o, facts: facts.get(o.id) || [] }));
  return (
    <>
      <Card label="Organisations" add={<AddLink label="Add an organisation" onClick={() => setAdding(true)} />}>
        {rows.length === 0 && <Empty>No organisations yet. Add one when an organisation funds someone’s coaching.</Empty>}
        {rows.length > 0 && (
          <div className="ds-rows-list cc-fade">
            {rows.map(({ o, facts }) => <PersonRow key={o.id} name={o.name} facts={facts} href={`/coach/organisations/${o.id}`} onClick={() => navigate(`/coach/organisations/${o.id}`)} />)}
          </div>
        )}
      </Card>
      <OrganisationPanel open={adding} onClose={() => setAdding(false)} onSaved={(row) => navigate(`/coach/organisations/${row.id}`)} />
    </>
  );
}
