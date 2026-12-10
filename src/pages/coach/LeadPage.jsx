import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { idFromAddress } from '../../lib/coach/address';
import { Button, PageHeader } from '../../components/design';
import { AddLink, Card, Empty, PageOpening, Row } from '../../components/design/Blocks';
import { leadLine } from '../../content/pageLines/coach';
import './people.css';
import { newId } from '../../lib/coach/store';
import { clean, fieldValue, fieldWords, isEmail, quickContacts } from '../../lib/coach/model';
import { mobileForLinks } from '../../lib/coach/network';
import { bookingLines, coldRows, discoveryRows, isWonLead, LEAD_GONE, LEAD_SOURCES, leadCard, leadOwnFields, leadTimeline, readiness, sourceWords, whereTitle } from '../../lib/coach/crm';
import { leadFirst, leadOrgName, leadPerson, leadWhoLine } from '../../lib/coach/leadWho';
import { CURRENCY_OPTIONS } from '../../lib/agreements/currency';

import OrganisationPick from './OrganisationPick';
import { Back, Detail, EditCell, EditTitle, InlineLink, MenuItem, PopMenu, TextLink, TimelineRow, useCoachPortal } from './parts';
import { MORE, StageBar, useLeadActions, useLeadData, useStartStages } from './leadParts';
import { ColdPanel, EmailPanel, LeadNotePanel, LogCallPanel, NextStepPanel, WherePanel } from './LeadPanels';
import { TagsPanel } from './ClientPanels';
import { FieldPanel } from './Settings';
import './leads.css';
import SendTool from './SendTool';
import { rowsOf } from '../../lib/coach/store';
import { leadQuoteState, leadQuoteWords } from '../../lib/coach/leadQuote';
import { typedOrgNames } from '../../lib/coach/orgTypedNames';

// B415 (cycle 34): a lead's currency reads as every currency choice in the portal does ("Pounds, GBP", CURRENCY_OPTIONS),
// never the bare code.
const currencyLabel = (c) => CURRENCY_OPTIONS.find((o) => o.value === c)?.label || c;

// A lead's own page (M11 seq 77: "A lead", "A lead with emails", "A lead:
// where they are"): who they are and how to reach them (Email and WhatsApp
// open the coach's own apps: nothing is ever sent from here), the next
// step, Log a call, Add note, Mark as won, then where the lead is from the
// discovery call notes (how ready they are, in words, never a score), one
// timeline (a booking, calls, proposals and their opens, notes, emails,
// stage moves), and the details with Referred by. Every rule and word is
// crm.js's.

export default function LeadPage() {
  const id = idFromAddress(useParams().id); // any case in the address (tidy follow-up 4)
  const navigate = useNavigate();
  const portal = useCoachPortal();
  const { isOwner, leads, leadEvents, leadFields, organisations, clients, emails, bookings, callTypes, todayKey } = portal;
  useStartStages();
  const { stages, open, values, tagNames, ctx } = useLeadData();
  const actions = useLeadActions();
  const [panel, setPanel] = useState(null); // 'next' | 'call' | 'note' | 'where' | 'cold' | 'tags'
  const [menu, setMenu] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const moreRef = useRef(null);
  const [mail, setMail] = useState(null);
  const [field, setField] = useState(null);

  const kept = leads.find((l) => l.id === id) || null;
  const lead = kept ? open.find((l) => l.id === id) || kept : null;
  const timeline = useMemo(() => {
    if (!lead) return [];
    const mine = leadEvents.filter((e) => e.lead_id === lead.id);
    const booking = lead.booking_id ? bookings.find((b) => b.id === lead.booking_id) || null : null;
    return leadTimeline([...mine, ...bookingLines(lead, { events: mine, booking, callName: callTypes.find((t) => t.key === lead.call_type_key)?.name || '' })], { emails, lead, todayKey, callNames: Object.fromEntries(callTypes.map((t) => [t.key, t.name])), bookings });
  }, [lead, leadEvents, bookings, callTypes, emails, todayKey]);

  if (kept?.merged_into && leads.some((l) => l.id === kept.merged_into)) return <Navigate to={`/coach/leads/${kept.merged_into}`} replace />;
  if (!lead || lead.merged_into) {
    return (
      <div className="cc-page"><div className="cc-col">
        <Back to="Leads" onClick={() => navigate('/coach/leads')} />
        <PageHeader title="Lead" />
        <p className="cc-quiet">{LEAD_GONE}</p>
      </div></div>
    );
  }

  const first = leadFirst(lead, organisations) || 'This lead';
  const card = leadCard(lead, ctx);
  const won = isWonLead(lead, stages);
  const cold = Boolean(lead.cold_at);
  const org = isOwner && lead.organisation_id ? organisations.find((o) => o.id === lead.organisation_id) || null : null;
  const client = lead.won_profile_id ? clients.find((c) => c.id === lead.won_profile_id) || null : null;
  const contacts = quickContacts({ email: lead.email, mobile: mobileForLinks(lead.phone) });
  const coldRow = cold ? coldRows([lead], todayKey)[0] : null;
  const ready = readiness(lead);
  const names = tagNames(lead);
  const person = leadPerson(lead);
  const who = leadWhoLine(lead, organisations);
  // B44: the lead's quote, while the lead stays a lead; once accepted, Make [name] a client is the page's main button.
  const lq = leadQuoteState({ lead, agreements: portal.agreements || [], quotes: rowsOf(portal.state, 'agreement_quotes'), versions: portal.agreementVersions || [] });
  const lqWords = leadQuoteWords(lead, lq.state, lq.kind);
  const quoteOpen = lq.agreement ? (lq.state === 'draft' ? `/coach/agreements/${lq.agreement.id}/edit` : lq.state === 'sent' ? `/coach/agreements/${lq.agreement.id}/sent` : `/coach/agreements/${lq.agreement.id}`) : null;
  const makeClient = async () => {
    const ok = await actions.won(lead);
    if (ok && lead.quote_profile_id) navigate(`/coach/clients/${lead.quote_profile_id}`);
  };
  const saveText = (key, check, line) => (typed) => {
    const v = clean(typed);
    if (v && check && !check(v)) { actions.say(line); return false; }
    actions.saveLead(lead, { ...lead, [key]: (key === 'email' ? v.toLowerCase() : v) || null });
    return true;
  };
  const sources = [...LEAD_SOURCES.map(([value, label]) => ({ value, label })), ...(LEAD_SOURCES.some(([k]) => k === lead.source) ? [] : [{ value: lead.source || 'other', label: sourceWords(lead) }])];
  const bookName = person?.full || lead.name;
  // 12:40 item 4: one main button (Log a call, or Make [name] a client once a quote is accepted), one row of the rest,
  // and More for what is done once (Mark as won, Mark as cold, Booking link, Delete). Edit details went (12:45 item 3):
  // every detail is edited where it shows, the next step in its own small sheet.
  const quoteFree = lq.state === 'none';
  const more = [
    !won && !cold && !lqWords.action && { key: 'won', label: 'Mark as won', go: () => actions.won(lead) },
    !won && !cold && { key: 'cold', label: 'Mark as cold', go: () => setPanel('cold') },
    !won && { key: 'link', label: 'Booking link', go: () => navigate('/coach/calendar', { state: { link: { forName: bookName, forEmail: lead.email || '', purpose: 'discovery', leadId: lead.id } } }) },
    { key: 'delete', label: 'Delete', go: async () => { if (await actions.remove(lead)) navigate(cold ? '/coach/leads/cold' : '/coach/leads'); } },
  ].filter(Boolean);

  return (
    <div className="cc-page">
      <div className="cc-col cc-people">
        <Back to={cold ? 'Cold leads' : 'Leads'} onClick={() => navigate(cold ? '/coach/leads/cold' : '/coach/leads')} />
        <PageOpening
          label={cold ? 'Cold lead' : won ? 'Won' : 'Lead'}
          title={<EditTitle label="Lead’s name" value={lead.name} onSave={(typed) => actions.title(lead, typed)} />}
          line={who ? `${who}.` : leadLine({ first, won, cold })}
          action={lqWords.action && !cold
            ? <Button variant="primary" onClick={makeClient}>{lqWords.action}</Button>
            : <Button variant="primary" onClick={() => setPanel('call')}>Log a call</Button>}
        />
        <div className="cc-lead-acts" data-part="lead-actions">
          {lqWords.action && !cold && <TextLink onClick={() => setPanel('call')}>Log a call</TextLink>}
          <TextLink onClick={() => setPanel('note')}>Add note</TextLink>
          {!won && <TextLink onClick={() => navigate('/coach/calendar/book', { state: { title: bookName, kind: 'chemistry', email: lead.email || '', leadId: lead.id } })}>Book a call</TextLink>}
          <TextLink aria-haspopup="dialog" onClick={() => setSendOpen(true)}>Send a tool</TextLink>
          {quoteFree && !won && <TextLink onClick={() => navigate(`/coach/agreements/new?for=lead:${lead.id}&as=quote`)}>Send a quote</TextLink>}
          {quoteFree && <TextLink onClick={() => navigate(`/coach/agreements/new?for=lead:${lead.id}`)}>New agreement</TextLink>}
          <button type="button" ref={moreRef} className="cc-round cc-lead-more" aria-haspopup="menu" aria-expanded={menu} aria-label={`More for ${lead.name}`} onClick={() => setMenu(true)}>{MORE}</button>
          <PopMenu open={menu} onClose={() => setMenu(false)} anchorRef={moreRef} title="More">
            {more.map((m) => <MenuItem key={m.key} onClick={() => { setMenu(false); m.go(); }}>{m.label}</MenuItem>)}
          </PopMenu>
        </div>
        {!won && !cold && <StageBar lead={lead} stages={stages} first={first} onMove={(st) => actions.moveStage(lead, st)} />}
        {org && <div className="cc-links"><TextLink onClick={() => navigate(`/coach/organisations/${org.id}`)}>{`Open ${org.name}`}</TextLink></div>}
        {contacts.length > 0 && (
          <div className="cc-links">
            {contacts.map((c) => <a key={c.key} className="ds-link" href={c.href} target={c.key === 'whatsapp' ? '_blank' : undefined} rel={c.key === 'whatsapp' ? 'noreferrer' : undefined}>{c.label}</a>)}
          </div>
        )}
        {coldRow && (
          <p className="cc-quiet cc-lead-line"><span>{coldRow.since}. {coldRow.happened} {coldRow.check}.</span><TextLink onClick={() => actions.warm(lead)}>Bring back</TextLink></p>
        )}
        {won && (
          <p className="cc-quiet cc-lead-line"><span>{first} is a client now{card.wonOn ? `, won on ${card.wonOn}` : ''}.</span>{client && <TextLink onClick={() => navigate(`/coach/clients/${client.id}`)}>Open the client’s page</TextLink>}</p>
        )}
        {lqWords.line && (
          <p className="cc-quiet cc-lead-line"><span>{lqWords.line}</span>{quoteOpen && <TextLink onClick={() => navigate(quoteOpen)}>{lq.state === 'draft' ? (lq.kind === 'agreement' ? 'Carry on the agreement' : 'Carry on the quote') : lq.state === 'sent' ? (lq.kind === 'agreement' ? 'Open the agreement sent' : 'Open the quote') : 'Open the agreement'}</TextLink>}</p>
        )}
        {!won && !cold && (
          <Card label="Next step" className="cc-lead-nextbox">
            {/* Tapped, the next step opens its own small sheet: what, its day and its time change together (12:45 item 3). */}
            <button type="button" className="cc-lead-next" aria-haspopup="dialog" aria-label={`Next step, ${card.next.step || 'none yet'}. Edit`} onClick={() => setPanel('next')}>
              <Row name={card.next.step || 'Add'} sub={[card.next.when, card.quiet].filter(Boolean).join('. ') || null} className={card.next.step ? undefined : 'cc-lead-next--empty'} />
            </button>
          </Card>
        )}
        {/* The Friday pack, part 3 (078): Tools sent; its Send a tool is the row's above (one way to one thing). */}
        <SendTool person={{ kind: 'lead', key: `lead:${lead.id}`, id: lead.id, name: lead.name, first, email: lead.email || null, organisation: leadOrgName(lead, organisations) || null }} sendOpen={sendOpen} onSendOpen={setSendOpen} />

        {!won && (
          <Card label={whereTitle(lead)} link={{ children: 'Edit', onClick: () => setPanel('where'), 'aria-label': `Edit where ${first} is` }}>
            <p className="cc-lead-sum">{ready.line}</p>
            <div className="ds-rows-list">
              {discoveryRows(lead).map((r) => <Row key={r.key} name={r.label} value={r.words} className={r.known ? undefined : 'cc-lead-q--no'} />)}
            </div>
          </Card>
        )}

        <Card label="Timeline">
          {timeline.length === 0 && <Empty>A call, a note or an email with {first} will show here.</Empty>}
          <div className="cc-lead-tl">
            {timeline.map((row) => {
              const email = row.emailId ? emails.find((e) => e.id === row.emailId) || null : null;
              return <TimelineRow key={row.id} when={row.when} title={row.title} lines={[row.tag, ...row.lines]} className={email ? 'cc-lead-mail' : ''} onClick={email ? () => setMail(email) : undefined} />;
            })}
          </div>
        </Card>

        {/* 12:45: every value here is edited where it shows (tap it; Enter or away saves, Escape puts it back, Undo in the
            toast); empty ones read "Add". tests/performance/edit-in-place.test.mjs lists any that isn't. */}
        <Card label="Details" add={<AddLink label="Add a field" onClick={() => setField({ id: newId(), name: '', kind: 'text', optionsText: '' })} />}>
          <Detail label="Person" edit><EditCell label="Person’s name" value={person?.full || ''} onSave={(typed) => actions.person(lead, typed)} /></Detail>
          <Detail label="Role" edit><EditCell label="Role" value={lead.job_title || ''} onSave={saveText('job_title')} /></Detail>
          <Detail label="Organisation" edit>
            {isOwner ? <OrgCell lead={lead} organisations={organisations} typedNames={typedOrgNames(portal.leads || [], organisations)} onPick={(pick) => actions.organisation(lead, pick, organisations)} />
              : <EditCell label="Organisation" value={lead.organisation || ''} onSave={saveText('organisation')} />}
          </Detail>
          <Detail label="Email" edit><EditCell label="Email" value={lead.email || ''} onSave={saveText('email', (v) => isEmail(v.toLowerCase()), 'That email doesn’t look right. Check it and try again.')} /></Detail>
          <Detail label="Phone" edit><EditCell label="Phone" value={lead.phone || ''} onSave={saveText('phone')} /></Detail>
          <Detail label="Where they came from" edit><EditCell label="Where they came from" kind="choice" required options={sources} value={lead.source || 'other'} words={sources.find((o) => o.value === (lead.source || 'other'))?.label} onSave={(v) => { actions.saveLead(lead, { ...lead, source: v, referred_by: v === 'referral' ? lead.referred_by : null, referred_by_person: v === 'referral' ? lead.referred_by_person : null }); return true; }} /></Detail>
          {(lead.source === 'referral' || clean(lead.referred_by)) && (
            <Detail label="Referred by" edit>
              <EditCell label="Referred by" value={lead.referred_by || ''} onSave={(typed) => { actions.saveLead(lead, { ...lead, referred_by: clean(typed).slice(0, 120) || null, referred_by_person: null }); return true; }} />
              {lead.referred_by_person && isOwner && <InlineLink onClick={() => navigate(`/coach/contacts?person=${lead.referred_by_person}`)}>In your contacts</InlineLink>}
            </Detail>
          )}
          <Detail label="Value" edit><EditCell label="Value" money value={lead.value == null ? '' : String(lead.value)} words={card.valueWords} empty="Add" onSave={(typed) => actions.value(lead, typed)} /></Detail>
          <Detail label="Currency" edit><EditCell label="Currency" kind="choice" required options={CURRENCY_OPTIONS} value={lead.currency || 'GBP'} words={currencyLabel(lead.currency || 'GBP')} onSave={(v) => { actions.saveLead(lead, { ...lead, currency: v }); return true; }} /></Detail>
          {leadOwnFields(leadFields).map((f) => {
            const v = fieldValue(f, values, lead.id);
            return <Detail key={f.id} label={f.name} edit><EditCell label={f.name} value={v} words={fieldWords(f, v, todayKey)} kind={f.kind} options={f.options || []} onSave={(typed) => actions.field(lead, f, typed, values)} /></Detail>;
          })}
          <Detail label="Tags" edit><button type="button" className={`cc-cell${names.length ? '' : ' cc-cell--empty'}`} aria-label={`Tags, ${names.join(', ') || 'none'}. Edit`} onClick={() => setPanel('tags')}>{names.join(', ') || 'Add'}</button></Detail>
          <Detail label="Notes" edit><EditCell label="Notes" kind="long" value={lead.notes || ''} onSave={(typed) => { actions.saveLead(lead, { ...lead, notes: String(typed || '').trim().slice(0, 6000) || null }); return true; }} /></Detail>
        </Card>
      </div>
      <NextStepPanel lead={panel === 'next' ? lead : null} onClose={() => setPanel(null)} />
      <LogCallPanel lead={panel === 'call' ? lead : null} onClose={() => setPanel(null)} />
      <LeadNotePanel lead={panel === 'note' ? lead : null} onClose={() => setPanel(null)} />
      <WherePanel lead={panel === 'where' ? lead : null} onClose={() => setPanel(null)} />
      <ColdPanel lead={panel === 'cold' ? lead : null} onClose={() => setPanel(null)} />
      <TagsPanel kind="lead" profile={panel === 'tags' ? lead : null} onClose={() => setPanel(null)} />
      <EmailPanel email={mail} onClose={() => setMail(null)} />
      <FieldPanel draft={field} setDraft={setField} appliesTo="lead" />
    </div>
  );
}

/**
 * The lead's organisation, edited in place (12:45): its name (or "Add" in grey) until tapped, then the organisation
 * search right there; picking one, or making one, saves. Escape or leaving the search puts it back.
 */
function OrgCell({ lead, organisations, onPick, typedNames = [] }) {
  const [editing, setEditing] = useState(false);
  const wrap = useRef(null);
  const name = leadOrgName(lead, organisations);
  useEffect(() => {
    if (!editing) return;
    const box = wrap.current?.querySelector('input');
    box?.focus();
  }, [editing]);
  if (!editing) {
    return <button type="button" className={`cc-cell${name ? '' : ' cc-cell--empty'}`} aria-label={`Organisation, ${name || 'empty'}. Edit`} onClick={() => setEditing(true)}>{name || 'Add'}</button>;
  }
  return (
    <div ref={wrap} className="cc-org-cell" onBlur={(e) => { if (!wrap.current?.contains(e.relatedTarget)) setTimeout(() => setEditing(false), 0); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setTimeout(() => setEditing(false), 0); }}>
      <OrganisationPick label="Organisation" organisations={organisations} value={lead.organisation_id || null} newName={lead.organisation_id ? '' : lead.organisation || ''} canAdd typedNames={typedNames}
        onPick={(pick) => { setEditing(false); onPick(pick); }} />
    </div>
  );
}
