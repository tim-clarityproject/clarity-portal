import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useRefusalInView } from '../refusalInView.js';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Checkbox, Chevron, Loading, PageHeader, TextField, useToast } from '../../../components/design';
import { AddLink, Card, Empty, PageOpening, Row, Rows } from '../../../components/design/Blocks';
import { MONEY_LINES } from '../../../content/pageLines/coach';
import { ask } from '../../../lib/agreements/askClient';
import { moneyText } from '../../../lib/agreements/currency';
import { CHOOSE_SENT_TO, SENT_TO_SAVED, dueOn, evidenceHint, sentToChoices, missingPriceWords, pageCount, pageWords, pricedLines, problems, rate as rateFor, shareWords, totalWords } from '../../../lib/agreements/orgInvoice';
import { profileForm, profileRow, scheduledProfiles, billTo, invoicePeriod, olderWords, openPo, orgInvoiceRows, rowDay, rowHours } from '../../../lib/agreements/duringAgreement';
import { uploadReceipt } from '../../../lib/coach/financeActions';
import { coachZoneOf } from '../../../lib/coach/calendar';
import { keyOf, loadCoach, newId, removeRow, rowsOf, saveRow } from '../../../lib/coach/store';
import { deviceZone } from '../../../lib/time/index.js';
import { Back, TextLink, useCoachPortal } from '../parts';
import { Problem } from '../needsYou/panels';
import InvoicePreview from './InvoicePreview';
import SentToPanel from './SentToPanel';
import { PriceField } from '../engagementParts';
import '../needsYou/needsyou.css';
import '../money/money.css';

// New invoice for an organisation (Phase 6b run 3, Group D; M28 s-inv-new: /coach/organisations/:id/invoices/new;
// brief items 26 to 28 and 34), the owner's: addressed from its billing profile, quoting the PO, the supplier number and
// their reference, from the coaching sessions and hours logged since the last invoice (untick to leave one off), at the
// hourly rate from their profile (or a sponsor agreement's), which can be changed for this invoice alone. A timesheet
// page where they want one, and any screenshot or PDF they need as evidence, all in one PDF (Group E's). It won't send
// while a PO or evidence is missing, each with a calm message (orgInvoice.problems). Its number is taken as it goes
// (064's one CLARITY- run), so the page doesn't promise one beforehand (M28 shows CLARITY-1251).

const EVIDENCE_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];

/**
 * B427 (cycle 33; NEXT.md 10 Dec 06:22 answer 1, in-place editing rule of 8 Dec): a price box opened where it's needed,
 * on the row it prices (a session's price, the hourly rate), focused at once and closed when the box is left.
 */
function PriceInPlace({ label, field, value, currency, onChange, onDone }) {
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector('input')?.focus(); }, []);
  return (
    <div ref={box} className="cc-money-field cc-money-field--row" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onDone(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); onDone(); } }}>
      <PriceField label={label} field={field} value={value} currency={currency} optional={false} currencyShown={false} onChange={(v) => onChange(Number.isInteger(v) && v > 0 ? v : null)} />
    </div>
  );
}

export default function NewInvoice() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const p = useCoachPortal();
  const zone = coachZoneOf(p.settings, deviceZone());
  const org = p.organisations.find((o) => o.id === id) || null;
  const profile = rowsOf(p.state, 'org_billing_profiles').find((r) => r.organisation_id === id && r.coach_id === p.coach.id) || null;
  const po = openPo(p.purchaseOrders, id);
  const all = useMemo(() => orgInvoiceRows({
    organisationId: id, clients: p.clients, sessions: p.sessions, entries: rowsOf(p.state, 'time_entries'), engagements: rowsOf(p.state, 'engagements'),
    sources: rowsOf(p.state, 'invoice_sources'), zone, now: p.now, covered: scheduledProfiles(p.agreements, rowsOf(p.state, 'agreement_versions'), p.clients, rowsOf(p.state, 'engagements')),
  }), [id, p.clients, p.sessions, p.state, p.agreements, zone, p.now]);
  const evidence = rowsOf(p.state, 'invoice_evidence').filter((e) => e.organisation_id === id && !e.invoice_id).sort((a, b) => (a.position || 0) - (b.position || 0));
  const sponsor = p.agreements.map((a) => (a.organisation_id === id ? rowsOf(p.state, 'agreement_versions').find((v) => v.agreement_id === a.id && v.status === 'signed') : null)).find(Boolean);
  const [ticked, setTicked] = useState({});
  const [showOlder, setShowOlder] = useState(false);
  const period = useMemo(() => invoicePeriod(all), [all]);
  const olderKeys = useMemo(() => new Set(period.older.map((r) => r.key)), [period]);
  // The invoice's month starts ticked; older rows start unticked (invoicePeriod).
  const isTicked = (key) => (key in ticked ? ticked[key] : !olderKeys.has(key));
  const [poNumber, setPoNumber] = useState(null);
  const [supplier, setSupplier] = useState(null);
  const [reference, setReference] = useState(null);
  const [typedRate, setTypedRate] = useState(null); // minor units, this invoice only
  const [typedSessionPrice, setTypedSessionPrice] = useState(null); // B427: a session's price, this invoice only
  const [problem, setProblem] = useState(null);
  useRefusalInView(problem); // B371: a refusal is brought into view, its box focused
  const [preview, setPreview] = useState(false);
  const [editing, setEditing] = useState(null);
  // B360 (cycle 36; NEXT.md 10 Dec 17:22 answer 5): who it goes to is asked right here, on the Sent to row.
  const [sentToOpen, setSentToOpen] = useState(false);
  const [sentToProblem, setSentToProblem] = useState(false);
  const fileRef = useRef(null);
  const busy = useRef(false);

  if (!org) {
    if (p.partial || !p.whole) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the invoice" /></div></div>;
    return <div className="cc-page"><div className="cc-col"><Back onClick={() => navigate('/coach/clients')} /><PageHeader title="New invoice" /><p className="cc-quiet">This organisation isn’t here any more.</p></div></div>;
  }
  const profileCurrency = profile?.currency || 'GBP';
  const pon = poNumber ?? po?.number ?? '';
  const sup = supplier ?? profile?.supplier_number ?? '';
  const ref = reference ?? profile?.their_reference ?? '';
  const rateMinor = rateFor(profile, sponsor?.terms, typedRate);
  const sessionPriceMinor = Number(typedSessionPrice) > 0 ? Number(typedSessionPrice) : 0;
  const rows = all.filter((r) => isTicked(r.key));
  // B89 (cycle 6) and B427 (cycle 33): the engagement's price of a session wins, whatever its kind ("£150 a session"),
  // then a price typed for a session here, then the hourly rate; an invoice is in one currency (orgInvoice.js's
  // pricedLines, as the server). A row with no price says so on itself, with its price box there; never a £0 total.
  const priced = pricedLines({ orgName: org.name, rows, engagements: rowsOf(p.state, 'engagements'), organisationId: id, rateMinor, sessionPriceMinor, profileCurrency, timesheet: Boolean(profile?.timesheet) });
  const c = priced.currency;
  const pricedAll = pricedLines({ orgName: org.name, rows: all, engagements: rowsOf(p.state, 'engagements'), organisationId: id, rateMinor, sessionPriceMinor, profileCurrency });
  const needsRate = priced.hourly.some((r) => r.kind !== 'session') || (rows.length === 0 && pricedAll.hourly.some((r) => r.kind !== 'session'));
  const unpricedKeys = new Set(priced.unpriced.map((r) => r.key));
  // The rows that only have a price because one was typed here: each says so, with Edit, so the typed price stays in view.
  const typedKeys = new Set(pricedLines({ rows, engagements: rowsOf(p.state, 'engagements'), organisationId: id, rateMinor: 0, profileCurrency }).unpriced.map((r) => r.key));
  // The first row still without a price: Preview and Send open its price box there, never a red line above the card.
  const askPrice = () => {
    const first = priced.unpriced[0];
    if (!first) return false;
    setProblem(null);
    setPreview(false);
    setEditing(`price:${first.key}`);
    return true;
  };
  const pages = pageCount({ timesheet: Boolean(profile?.timesheet), attachments: evidence.length });
  const body = {
    organisationId: id, sessionIds: rows.filter((r) => r.kind === 'session').map((r) => r.id), entryIds: rows.filter((r) => r.kind === 'entry').map((r) => r.id),
    // B222 (cycle 25): with no hourly rate, no rate is sent at all (null, never 0, which the server refuses); a rate is
    // asked only when an hourly line needs one, on that line (B427).
    poNumber: pon.trim() || null, rateMinor: rateMinor > 0 ? rateMinor : null, sessionPriceMinor: sessionPriceMinor || null, evidenceIds: evidence.map((e) => e.id), supplierNumber: sup.trim() || null, reference: ref.trim() || null,
  };
  const send = async () => {
    const list = problems({ orgName: org.name, profile: profile || {}, rows, poNumber: pon, evidence });
    if (priced.problem) list.unshift(priced.problem);
    if (!list.length && askPrice()) return;
    if (!list.length && askSentTo()) return;
    if (list.length) { setProblem(list[0]); setPreview(false); return; }
    if (busy.current) return;
    busy.current = true;
    try {
      const answer = await ask('billing', 'org_invoice_send', body);
      if (!answer.ok) { setProblem(answer.message); setPreview(false); return; }
      toast.saved({ message: `Sent to ${answer.sentTo || profile.invoices_email} with ${answer.fileName || 'the PDF'} attached.` });
      loadCoach(p.userId, { again: true }).catch(() => {});
      setPreview(false);
      if (answer.invoiceId) navigate(`/coach/invoices/${answer.invoiceId}`);
    } finally { busy.current = false; }
  };
  const addFile = async (file) => {
    if (!file) return;
    if (!EVIDENCE_TYPES.includes(file.type)) { toast.error('Add a PNG or JPEG screenshot, or a PDF.'); return; }
    if (file.size > 10 * 1024 * 1024) { toast.error('That file is over 10 MB. Add a smaller one.'); return; }
    try {
      const path = await uploadReceipt(p.userId, file, 'evidence');
      const row = { id: newId(), coach_id: p.coach.id, organisation_id: id, invoice_id: null, storage_path: path, file_name: String(file.name || 'evidence').slice(0, 160), mime: file.type, bytes: file.size, position: evidence.length };
      await saveRow(p.userId, 'invoice_evidence', row);
      setProblem(null);
      toast.saved({ message: `Added ${row.file_name}.`, long: true, onUndo: () => removeRow(p.userId, 'invoice_evidence', row.id).catch(() => {}) });
    } catch (e) { toast.error(e?.message || 'That file didn’t upload. Check your connection and try again.'); }
  };
  const removeFile = async (e) => {
    try {
      await removeRow(p.userId, 'invoice_evidence', e.id);
      toast.saved({ message: `Removed ${e.file_name}.`, long: true, onUndo: () => saveRow(p.userId, 'invoice_evidence', e).catch(() => {}) });
    } catch { toast.error('That didn’t save. Check your connection and try again.'); }
  };
  const pageOf = (i) => 2 + (profile?.timesheet ? 1 : 0) + i;
  // What the preview makes on this device off the live site (InvoicePreview's localInvoice), as the server would.
  const localInput = () => {
    const sorted = [...rows].sort((x, y) => x.day.localeCompare(y.day));
    const contact = rowsOf(p.state, 'organisation_contacts').find((x) => x.organisation_id === id && /finance|invoice|accounts/i.test(`${x.role || ''} ${x.roles || ''}`));
    return {
      number: null, issuedOn: p.todayKey, dueOn: dueOn(p.todayKey, profile?.terms_days || 30), termsDays: profile?.terms_days || 30, orgName: org.name,
      legalName: profile?.legal_name || '', contact: contact?.name || '', email: profile?.invoices_email || '', address: profile?.billing_address || '',
      poNumber: pon.trim() || null, supplierNumber: sup.trim() || null, theirReference: ref.trim() || null, coachName: p.coach.full_name || p.coach.display_first_name || '',
      lines: priced.lines,
      currency: c, timesheet: profile?.timesheet ? sorted.map((r) => ({ day: r.day, what: r.what, who: r.who || (r.kind === 'session' ? String(r.what).replace(/^Coaching session with /, '') : ''), minutes: r.minutes })) : null,
    };
  };
  const line = (r) => {
    const missing = isTicked(r.key) && unpricedKeys.has(r.key);
    const isSession = r.kind === 'session';
    return (
      <Fragment key={r.key}>
        <div className="ny-qrow cc-money-tick">
          <Checkbox checked={isTicked(r.key)} onChange={(on) => { setTicked((was) => ({ ...was, [r.key]: on })); setProblem(null); }}>{`${rowDay(r.day, p.todayKey)}, ${r.what}`}</Checkbox>
          <span className="ny-qrow-h">{rowHours(r.minutes)}</span>
        </div>
        {/* B462 (cycle 35): a client the organisation funds with them is charged at its share, said under the row. */}
        {isTicked(r.key) && priced.shares?.[r.key] && <p className="cc-money-missing" data-share={r.key}>{shareWords(org.name, priced.shares[r.key])}</p>}
        {/* B427: a row with no price says so on itself, with its price box right there (never £0, never red above the card). */}
        {/* The box stays open while it's being typed in, even once the price makes the row priced. */}
        {!missing && editing !== `price:${r.key}` && isTicked(r.key) && typedKeys.has(r.key) && (isSession ? sessionPriceMinor > 0 : rateMinor > 0) && (
          <p className="cc-money-missing" data-typed-price={r.key}>
            {isSession ? `${moneyText(sessionPriceMinor, c)} a session, on this invoice. ` : `${moneyText(rateMinor, c)} an hour, on this invoice. `}
            <TextLink onClick={() => setEditing(`price:${r.key}`)} aria-label={`Edit the price for ${rowDay(r.day, p.todayKey)}, ${r.what}`}>Edit</TextLink>
          </p>
        )}
        {(missing || editing === `price:${r.key}`) && (editing === `price:${r.key}` ? (
          isSession
            ? <PriceInPlace label="Price of a session" field="session-price" value={typedSessionPrice} currency={c} onChange={setTypedSessionPrice} onDone={() => setEditing(null)} />
            : <PriceInPlace label="Hourly rate for this invoice" field="hourly-rate" value={typedRate} currency={c} onChange={setTypedRate} onDone={() => setEditing(null)} />
        ) : (
          <p className="cc-money-missing" data-missing-price={r.key}>
            {`${missingPriceWords(r)} `}
            <TextLink onClick={() => setEditing(`price:${r.key}`)} aria-label={`Add a price for ${rowDay(r.day, p.todayKey)}, ${r.what}`}>Add one</TextLink>
          </p>
        ))}
      </Fragment>
    );
  };
  // B360: with nowhere to send it (no billing details, or none with an email), Preview and Send say "Choose who this goes
  // to." under the Sent to row and move the coach there, its picker one tap away; never a line with no way on.
  const askSentTo = () => {
    if (profile?.invoices_email) return false;
    setProblem(null);
    setPreview(false);
    setSentToProblem(true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const row = document.querySelector('.cc-money-page [data-row="sent-to"]');
      row?.scrollIntoView?.({ block: 'center', behavior: 'auto' });
      row?.focus?.({ preventScroll: true });
    }));
    return true;
  };
  // What's picked or added is kept on their billing details (a new profile starts from the organisation's own record, as
  // the Billing page's does), with "Saved to their billing details." and Undo.
  const pickSentTo = async (email) => {
    const made = profileRow({ ...profileForm(profile, org), email }, { coachId: p.coach.id, organisationId: id, before: profile });
    if (made.problem) { toast.error(made.problem.words); return false; }
    const before = profile;
    const out = { ...made.row, id: before?.id || newId() };
    try {
      await saveRow(p.userId, 'org_billing_profiles', out);
    } catch { toast.error('That didn’t save. Check your connection and try again.'); return false; }
    setSentToProblem(false);
    toast.saved({ message: SENT_TO_SAVED, long: true, onUndo: () => (before ? saveRow(p.userId, 'org_billing_profiles', before) : removeRow(p.userId, 'org_billing_profiles', keyOf('org_billing_profiles', out))).catch(() => {}) });
    return true;
  };
  // Nothing to invoice: refused at Preview (F7), with no PDF made and no Send offered.
  const openPreview = () => {
    if (!rows.length) {
      setProblem(all.length ? 'Nothing is ticked, so there’s nothing to invoice yet. Tick the coaching sessions to invoice, then preview it.'
        : 'There’s nothing to invoice yet: no coaching sessions or time logged with them since their last invoice.');
      return;
    }
    if (askPrice()) return;
    if (askSentTo()) return;
    setProblem(null);
    setPreview(true);
  };
  // A value that may run long (their reference, the address, the email) sits under its name, so the name never squashes.
  const long = (v) => String(v || '').length > 20;
  const editRow = (key, label, value, field) => (editing === key ? field : (
    // B524 (cycle 38; as B510): a row that opens an edit ends in the row's chevron, its words beside it (or under the name when long).
    <Row key={key} name={label} value={long(value) ? <Chevron direction="right" /> : <><span>{value || 'None'}</span><Chevron direction="right" /></>} sub={long(value) ? value : undefined} onClick={() => setEditing(key)} label={`${label}, ${value || 'none'}. Edit`} data-row={key} />
  ));

  // Polish 1, Stage C (C2; M28 v6 "invoice"): the page opening with its one button (Preview and send), then the coaching
  // sessions to tick with their total and the attached pages on the left, what goes on the invoice on the right.
  return (
    <div className="cc-page">
      <div className="cc-col cc-money-page">
        <Back to={org.name} onClick={() => navigate(`/coach/organisations/${org.id}/billing`)} />
        <PageOpening label={`For ${org.name}`} title="New invoice" line={MONEY_LINES.newInvoice}
          action={<Button variant="primary" onClick={openPreview}>Preview and send</Button>} />
        <Problem>{problem}</Problem>
        <div className="ds-cols ds-cols--needs-first">
          <div>
            <Card label="Coaching sessions" className="cc-money-ticks">
              {all.length === 0 ? <Empty action={{ children: 'Open your calendar', onClick: () => navigate('/coach/calendar') }}>Nothing is logged since the last invoice.</Empty> : (
                <div role="group" aria-label="Coaching sessions">
                  {period.recent.map(line)}
                  {period.older.length > 0 && (
                    <>
                      <div className="cc-acts cc-money-older"><TextLink aria-expanded={showOlder} aria-controls="ny-older" onClick={() => setShowOlder((v) => !v)}>{showOlder ? 'Hide older' : olderWords(period.older.length)}</TextLink></div>
                      <div id="ny-older" hidden={!showOlder}>{showOlder && period.older.map(line)}</div>
                    </>
                  )}
                  <Row name="Total" value={rows.length ? totalWords(priced, c) : 'Nothing ticked'} className="cc-money-total" />
                </div>
              )}
            </Card>
            <Card label="Attached pages" add={<AddLink label="Add a screenshot or PDF" onClick={() => fileRef.current?.click()} />}>
              {evidence.length === 0 ? (
                <p className="cc-money-quiet">{profile?.evidence_required ? evidenceHint(org.name) : `Nothing attached. ${org.name} doesn’t need evidence.`}</p>
              ) : (
                <Rows label="Attached pages">
                  {evidence.map((e, i) => (
                    <Row key={e.id} name={e.file_name} sub={`Added as page ${pageOf(i)}`} value={<TextLink onClick={() => removeFile(e)} aria-label={`Remove ${e.file_name}`}>Remove</TextLink>} />
                  ))}
                </Rows>
              )}
              <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf" hidden onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = ''; }} />
            </Card>
          </div>
          <div>
            <Card label="On the invoice" className="cc-money-oninv">
              <div className="cc-money-field">
                <TextField label="What’s the purchase order?" value={pon} maxLength={80} autoComplete="off" onChange={(e) => { setPoNumber(e.target.value); setProblem(null); }} />
              </div>
              <Rows>
                {editRow('supplier', 'Supplier number', sup, (
                  <div key="supplier" className="cc-money-field cc-money-field--row"><TextField label="What’s your supplier number?" value={sup} maxLength={80} autoComplete="off" autoFocus onChange={(e) => setSupplier(e.target.value)} onBlur={() => setEditing(null)} /></div>
                ))}
                {editRow('reference', 'Their reference', ref, (
                  <div key="reference" className="cc-money-field cc-money-field--row"><TextField label="Do they have a reference?" value={ref} maxLength={160} autoComplete="off" autoFocus onChange={(e) => setReference(e.target.value)} onBlur={() => setEditing(null)} /></div>
                ))}
                {/* B427: the hourly rate opens its box in place, on its own row ("Add" while there's none). */}
                {needsRate && (editing === 'rate'
                  ? <PriceInPlace key="rate" label="Hourly rate for this invoice" field="hourly-rate" value={rateMinor || null} currency={c} onChange={setTypedRate} onDone={() => setEditing(null)} />
                  : <Row key="rate" name="Hourly rate" value={<><span>{rateMinor ? `${moneyText(rateMinor, c)}/hour` : 'Add'}</span><Chevron direction="right" /></>} onClick={() => setEditing('rate')} label={rateMinor ? `Hourly rate, ${moneyText(rateMinor, c)} an hour. Edit` : 'Add an hourly rate'} />)}
                <Row name="Payment terms" value={`${profile?.terms_days || 30} days`} />
                <Row name="Timesheet page" value={profile?.timesheet ? 'Included' : 'Not included'} />
                <Row name="Addressed to" sub={profile ? billTo(profile, org.name).join(', ') : 'No billing details yet'} value={<Chevron direction="right" />} onClick={() => navigate(`/coach/organisations/${org.id}/billing`)} label={profile ? 'Edit their billing details' : 'Add their billing details'} />
                {/* B360: Sent to opens the picker of their contacts with an email, "Add an email" at its foot. */}
                <Row name="Sent to" sub={profile?.invoices_email ? <span className="ds-address">{profile.invoices_email}</span> : 'Not set yet'}
                  value={<Chevron direction="right" />} onClick={() => setSentToOpen(true)} aria-haspopup="dialog" data-row="sent-to"
                  label={profile?.invoices_email ? `Sent to ${profile.invoices_email}. Edit who this goes to` : 'Sent to, not set yet. Choose who this goes to'} />
                {sentToProblem && !profile?.invoices_email && <Problem>{CHOOSE_SENT_TO}</Problem>}
                <Row name="The PDF" value={`One file, ${pageWords(pages)}`} />
              </Rows>
            </Card>
          </div>
        </div>
      </div>
      <InvoicePreview open={preview} onClose={() => setPreview(false)} body={body} onSend={send} sendLabel={`Send to ${org.name}`} local={localInput()} coachName={p.coach.full_name || ''} />
      <SentToPanel open={sentToOpen} onClose={() => setSentToOpen(false)} current={profile?.invoices_email || ''}
        choices={sentToChoices({ organisation: org, contacts: rowsOf(p.state, 'organisation_contacts') })} onPick={pickSentTo} />
    </div>
  );
}
