import { useEffect, useState } from 'react';
import { holdSelection, selectAll } from '../../lib/selectOnFocus';
import { Button, DatePicker, Dropdown, InlineChoice, MultiChoice, SlidePanel, SwitchRow, TextField, useToast } from '../../components/design';
import OrganisationPick from './OrganisationPick';
import { ownerFirst } from '../../lib/coach/orgAsks';
import {
  agreementChoiceWords, alsoLengths, asks, asksOf, BLOCK_PRICE_ASKS, blockPricePick, monthCountOf, asksPrice, sameNameOrg, draftOf, HOUR_COUNTS, NOBODY, nobodyPays, payerOfDraft, PER_MONTH, takesExtras, draftProblem, endAfterMonths, invoicingMissing, engagementRow, fundable, fundingAgreements, howOften, keepPriceUnit, coveringAgreement, coveredByLine, alreadyCoveredLine, KIND_ASKS, LENGTHS, lengthPriceRows, lengthWords, priceSummary, otherLengths, placeAsks, RUN_MONTHS, SESSION_COUNTS,
  placeQuestion,
} from '../../lib/coach/engagementForm';
import { agreementBills, DEPOSIT_PERCENTS, INSTALMENT_COUNTS, invoicingLine, invoicingOptions, MONTH_COUNTS, orgStartWay, PRICE_LABELS, priceUnit, restDueDefault, SPLIT_PERCENTS } from '../../lib/coach/engagementInvoice';
import { possessive } from '../../lib/possessive';
import { CURRENCY, CURRENCY_LIST, moneyText, toMajor, toMinor } from '../../lib/agreements/currency';
import { clean, firstName, isEmail } from '../../lib/coach/model';
import { engagementToSave, theyCallLine, WHO_CALLS } from '../../lib/coach/day';
import { keyOf, newId, removeRow, rowsOf, saveRow, saveRows } from '../../lib/coach/store';
import { countWords } from '../../lib/coach/numbers';
import { dayOfInstant } from '../../lib/time';
import { payerCurrency, placeCountry } from '../../lib/agreements/fromEngagement';
import { currencyLineWords, orgMadeWithCurrency } from '../../lib/billing/invoiceCurrency';
import { TextLink, useCoachPortal } from './parts';
import './engagement.css';

// Add engagement and Edit engagement, one form (follow-up 16, item 2): each kind asks only its own questions, nothing
// that doesn't apply is filled in, lengths, rhythms, counts and dates are picked, and "Funded by" is an organisation
// picked from a search or made in place, with its own agreement (item 3). The rules: src/lib/coach/engagementForm.js.
// Follow-up 17 (items 2 and 3): the form's parts are their own pieces, so Add a client's guided set-up asks exactly the
// same questions one step at a time (KindFields, FundingFields, InvoicingFields), and "How are they invoiced?" joins the
// form: picked once, with the price of a session, every invoice is then drafted from the engagement (engagementInvoice.js).
// Every input carries data-field (and its step data-step in the set-up), so a scenario runner drives it by name.

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const MONEY_CURRENCIES = CURRENCY_LIST.map((c) => ({ value: c, label: c }));

// The money-with-currency pattern (an amount in its currency's minor units, beside the currency picked): a session's
// price here, and a lead's value (cycle 4, B32), named by `label`.
export function PriceField({ value, currency, onChange, onCurrency, optional = true, label = 'Price of a session', field = 'price', currencyShown = true, currencyPick = false }) {
  const [typing, setTyping] = useState(null);
  const shown = typing ?? (value != null && Number.isFinite(value) ? moneyText(Number(value), currency) : '');
  return (
    <div className="cc-two cc-price" data-field={field}>
      <TextField
        label={label}
        inputMode="decimal"
        value={shown}
        placeholder={optional ? 'Optional' : 'For example 150'}
        onFocus={(e) => { setTyping(value != null && Number.isFinite(value) ? String(toMajor(Number(value), currency)) : ''); selectAll(e); }}
        onMouseUp={holdSelection}
        onBlur={() => setTyping(null)}
        onChange={(e) => {
          const raw = e.target.value;
          setTyping(raw);
          const n = parseFloat(raw.replace(/[^\d.]/g, ''));
          onChange(raw.trim() === '' ? null : Number.isFinite(n) ? toMinor(n, currency) : NaN);
        }}
      />
      {/* A second amount in the same engagement (a deposit, 131) is in its price's currency: no second picker. */}
      {currencyShown && !currencyPick && <div data-field="currency"><Dropdown label="Currency" options={MONEY_CURRENCIES} value={currency} onChange={onCurrency} /></div>}
      {/* M30 (NEXT.md 8 Dec 19:24 §4 h4): on an engagement the currency is a visible pick beside the price, "US$ · Edit",
          so a coach can't miss which currency it is; Edit opens the list itself (one press, then the pick). */}
      {currencyShown && currencyPick && <CurrencyEdit currency={currency} onCurrency={onCurrency} />}
    </div>
  );
}

/**
 * M30's currency beside an amount, "US$ · Edit" (NEXT.md 8 Dec 19:24 §4 h4): Edit opens the list itself (one press,
 * then the pick), and however the list closes (a pick, the same pick again, Escape) the compact line comes back (B211).
 * `options`: the currencies offered (every money currency by default).
 */
// `oneLine` (New invoice; NEXT.md 10 Dec 02:22 answer 3): the label and the code on one line, "Currency: CAD · Edit".
// B441 (NEXT.md 10 Dec 09:22): the line names the currency in full with its code and says why it was chosen, "Currency:
// Canadian dollars (CAD), as Priya is in Toronto · Edit"; after a pick by hand (`why` null), "Currency: Canadian dollars (CAD) · Edit".
export function CurrencyEdit({ currency, onCurrency, options = MONEY_CURRENCIES, oneLine = false, why = null }) {
  const [editCurrency, setEditCurrency] = useState(false);
  return (
    <div data-field="currency" data-currency={currency} className="cc-currency-pick">
      {editCurrency
        ? <Dropdown label="Currency" options={options} value={currency} startOpen onChange={(c) => { onCurrency(c); setEditCurrency(false); }} onClosed={() => setEditCurrency(false)} />
        : oneLine ? (
          <p className="cc-currency-line cc-currency-line--words" data-line="invoice-currency">
            <span data-line="currency-shown" data-code={currency}>{currencyLineWords(currency, why)}</span>
            {' '}
            <span className="cc-currency-edit"><span aria-hidden="true">·{'\u00a0'}</span><TextLink data-action="edit-currency" aria-label={`Edit the currency, ${currencyWords(currency)}`} onClick={() => setEditCurrency(true)}>Edit</TextLink></span>
          </p>
        ) : (
          <>
            <span className="cc-field-label">Currency</span>
            <p className="cc-currency-line">
              <span data-line="currency-shown">{currencySymbol(currency)}</span>
              <span aria-hidden="true"> · </span>
              <TextLink data-action="edit-currency" aria-label={`Edit the currency, ${currencyWords(currency)}`} onClick={() => setEditCurrency(true)}>Edit</TextLink>
            </p>
          </>
        )}
    </div>
  );
}

/** A currency's symbol as the price shows it ("US$", "£", "CHF"), and its name ("US dollars"). */
const currencySymbol = (c) => (CURRENCY[c]?.symbol || c || '').trim();
const currencyWords = (c) => CURRENCY[c]?.name || c;

/**
 * The other lengths' prices (19:24 §4 h4): each length offered besides the usual one, pro rata unless a price is set
 * for it ("90 minutes · £262.50, pro rata · Edit"); Edit types that length's own price, and "Use pro rata" goes back.
 */
function LengthPrices({ draft, set }) {
  const [open, setOpen] = useState(null);
  const rows = lengthPriceRows(draft);
  if (!rows.length) return null;
  const c = draft.currency || 'GBP';
  const put = (m, minor) => {
    const next = { ...(draft.lengthPrices || {}) };
    if (minor == null) delete next[String(m)]; else next[String(m)] = minor;
    set({ lengthPrices: next });
  };
  return (
    <div className="cc-field cc-length-prices" data-field="length-prices">
      <span className="cc-field-label">Other lengths</span>
      {rows.map((r) => (
        <div key={r.minutes} className="cc-length-price" data-length={r.minutes}>
          {open === r.minutes
            ? (
              <>
                <PriceField label={`Price of a ${r.minutes}-minute session`} field={`price-${r.minutes}`} value={r.set ? r.minor : null} currency={c} optional={false} currencyShown={false}
                  onChange={(v) => put(r.minutes, Number.isInteger(v) && v > 0 ? v : null)} />
                <div className="cc-acts">
                  <TextLink onClick={() => setOpen(null)}>Done</TextLink>
                  {r.set && <TextLink onClick={() => { put(r.minutes, null); setOpen(null); }}>Use pro rata</TextLink>}
                </div>
              </>
            )
            : (
              <p className="cc-currency-line" data-line="length-price">
                <span>{`${r.minutes} minutes · ${moneyText(r.minor, c)}${r.set ? '' : ', pro rata'}`}</span>
                <span aria-hidden="true"> · </span>
                <TextLink aria-label={`Edit the price of a ${r.minutes}-minute session`} onClick={() => setOpen(r.minutes)}>Edit</TextLink>
              </p>
            )}
        </div>
      ))}
    </div>
  );
}

/**
 * A count picked in one tap (cycle 24; the usual length's own pattern: the common answers as answer boxes, then Other
 * opening the whole list, so nothing is typed and the usual pick is one press, not a list opened and chosen).
 * `quick`: the answers shown; `all`: every answer Other offers; `words(n)`: the list's words for n.
 */
export function QuickCount({ label, quick, all, words, value, onChange, field }) {
  const [other, setOther] = useState(false);
  const inQuick = value != null && quick.includes(value);
  const shownOther = other || (value != null && !inQuick);
  const choice = shownOther ? 'other' : value == null ? null : String(value);
  return (
    <>
      <InlineChoice label={label} options={[...quick.map((n) => ({ value: String(n), label: String(n) })), { value: 'other', label: 'Other' }]} value={choice}
        onChange={(v) => { if (v === 'other') { setOther(true); return; } setOther(false); onChange(Number(v)); }} />
      {shownOther && (
        <div className="cc-field" data-field={`${field}-other`}>
          <Dropdown label="Another number" placeholder="Choose how many" options={all.concat(value != null && !all.includes(value) ? [value] : []).map((n) => ({ value: String(n), label: words(n) }))}
            value={value == null || inQuick ? null : String(value)} onChange={(v) => onChange(Number(v))} />
        </div>
      )}
    </>
  );
}
/** The counts most set (cycle 24): sessions, hours. Every other count is one Other away. */
export const QUICK_SESSIONS = Object.freeze([1, 3, 6, 8, 10, 12]);
export const QUICK_HOURS = Object.freeze([5, 10, 15, 20, 30]);

export const NO_ORG = { name: '', contact: '', email: '' };
const COVERED = 'covered';
const problemLine = (problem, key) => (problem?.at === key ? <p className="cc-problem" role="alert">{problem.line}</p> : null);

/** The kind of engagement and only its own fields (follow-up 16). `before`: the engagement being edited, or null. */
export function KindFields({ draft, set, problem, before = null, showKind = true, phone = '' }) {
  const need = (f) => asksOf(draft, f);
  const lengthChoice = draft.minutes == null ? null : LENGTHS.includes(draft.minutes) ? String(draft.minutes) : 'other';
  const [alsoOpen, setAlsoOpen] = useState(false);
  const at = (k) => problemLine(problem, k);
  const coachMobile = useCoachPortal().coach?.mobile || null;
  return (
    <>
      {showKind && <div className="cc-field" data-field="kind"><InlineChoice label="What kind of engagement?" options={KIND_ASKS} value={draft.kind || null} onChange={(v) => set(keepPriceUnit(draft, { kind: v }))} />{at('kind')}</div>}
      {need('sessions') && (
        <div className="cc-field" data-field="sessions">
          <QuickCount label="How many sessions?" field="sessions" quick={QUICK_SESSIONS} all={[...SESSION_COUNTS]} words={(n) => countWords(n, 'session')}
            value={draft.sessions == null ? null : Number(draft.sessions)} onChange={(n) => set({ sessions: n })} />
          {at('sessions')}
        </div>
      )}
      {/* 152: a retainer's sessions a month, and a block of hours' hours, each picked. */}
      {need('perMonth') && (
        <div className="cc-field" data-field="perMonth">
          {/* Cycle 24: six answers, so answer boxes (one tap), an older saved count kept as one more. */}
          <InlineChoice label="How many sessions a month?" options={PER_MONTH.concat(draft.perMonth && !PER_MONTH.includes(draft.perMonth) ? [draft.perMonth] : []).map((n) => ({ value: String(n), label: String(n) }))}
            value={draft.perMonth == null ? null : String(draft.perMonth)} onChange={(v) => set({ perMonth: Number(v) })} />
          {at('perMonth')}
        </div>
      )}
      {need('hours') && (
        <div className="cc-field" data-field="hours">
          <QuickCount label="How many hours?" field="hours" quick={QUICK_HOURS} all={[...HOUR_COUNTS]} words={(n) => (n === 1 ? '1 hour' : `${n} hours`)}
            value={draft.hours == null ? null : Number(draft.hours)} onChange={(n) => set({ hours: n })} />
          <p className="cc-note">Each session held, and any time you log, comes off the hours.</p>
          {at('hours')}
        </div>
      )}
      {need('every') && <div className="cc-field" data-field="every"><InlineChoice label="How often?" options={howOften(before?.every_weeks ?? null)} value={draft.every} onChange={(v) => set({ every: v })} />{at('every')}</div>}
      {need('minutes') && (
        <div className="cc-field" data-field="minutes">
          <InlineChoice
            label={draft.kind === 'workshop' ? 'How long is it?' : 'Usual length'}
            options={[...LENGTHS.map((m) => ({ value: String(m), label: `${m} min` })), { value: 'other', label: 'Other' }]}
            value={lengthChoice}
            onChange={(v) => set({ minutes: v === 'other' ? (lengthChoice === 'other' ? draft.minutes : 120) : Number(v) })}
          />
          {lengthChoice === 'other' && (
            <div className="cc-field"><Dropdown label="How long?" options={otherLengths(draft.minutes, draft.kind === 'workshop' ? 480 : 240).map((m) => ({ value: String(m), label: lengthWords(m) }))} value={String(draft.minutes)} onChange={(v) => set({ minutes: Number(v) })} /></div>
          )}
          {at('minutes')}
          {/* Item 61: other lengths they may book too (Calendly's several durations); the usual one comes first. */}
          {draft.minutes != null && draft.kind !== 'workshop' && !(draft.also || []).length && !alsoOpen && (
            <div className="cc-acts" data-field="also-open"><TextLink aria-expanded={false} onClick={() => setAlsoOpen(true)}>They can book other lengths too</TextLink></div>
          )}
          {draft.minutes != null && ((draft.also || []).length > 0 || alsoOpen) && (
            <div className="cc-field" data-field="also">
              <MultiChoice label="Other lengths they can book" columns options={alsoLengths(draft.minutes, draft.also || []).map((m) => ({ value: String(m), label: `${m} minutes` }))} values={(draft.also || []).filter((m) => m !== draft.minutes).map(String)} onChange={(vs) => set({ also: vs.map(Number) })} />
            </div>
          )}
        </div>
      )}
      {need('place') && (
        <div className="cc-field" data-field="place">
          <InlineChoice label={placeQuestion(draft.kind)} options={placeAsks(draft.kind)} value={draft.placeKind || 'zoom'} onChange={(v) => set({ placeKind: v, place: v === (draft.placeKind || 'zoom') ? draft.place : v === 'phone' ? phone : '' })} />
          {draft.placeKind === 'phone' && <div className="cc-field" data-field="who-calls"><InlineChoice label="Who calls?" options={WHO_CALLS} value={draft.whoCalls || 'coach'} onChange={(v) => set({ whoCalls: v })} /></div>}
          {draft.placeKind === 'phone' && (draft.whoCalls || 'coach') === 'coach' && <div className="cc-field" data-field="place-detail"><TextField label="Their phone number" type="tel" value={draft.place || ''} maxLength={200} autoComplete="off" placeholder="Optional, for example +44 7700 900123" onChange={(e) => set({ place: e.target.value })} /></div>}
          {draft.placeKind === 'phone' && draft.whoCalls === 'client' && <p className="cc-note" data-field="place-detail">{theyCallLine(coachMobile)}</p>}
          {draft.placeKind === 'in_person' && <div className="cc-field" data-field="place-detail"><TextField label="Where is it?" value={draft.place || ''} maxLength={200} autoComplete="off" onChange={(e) => set({ place: e.target.value })} /></div>}
          {at('place')}
        </div>
      )}
      {need('price') && <div className="cc-field"><PriceField currencyPick value={draft.price} currency={draft.currency || 'GBP'} optional={!draft.invoicing} onChange={(v) => set({ price: v })} onCurrency={(c) => set({ currency: c, currencyPicked: true })} />{at('price')}</div>}
      {(need('starts') || need('ends')) && (
        <div className="cc-field cc-two">
          {need('starts') && <div data-field="starts"><DatePicker label={draft.kind === 'workshop' ? 'When is it?' : 'Starts'} value={draft.starts || null} min="2000-01-01" onChange={(k) => set({ starts: k, startsPicked: true })} />{at('starts')}</div>}
          {need('ends') && <div data-field="ends"><DatePicker label="Ends" value={draft.ends || null} min={draft.starts || '2000-01-01'} onChange={(k) => set({ ends: k })} />{at('ends')}</div>}
        </div>
      )}
      {/* Cycle 5 (r1): a fixed period's usual lengths are one tap each (the agreement's own 3, 6 and 12 months), the end
          worked out from the start; a day of its own is still picked above. Six taps of "next month" was the way before. */}
      {need('ends') && (
        <div className="cc-field" data-field="runs">
          <InlineChoice label="How long does it run?" options={RUN_MONTHS.map((n) => ({ value: String(n), label: n === 12 ? '1 year' : `${n} months` }))}
            value={RUN_MONTHS.find((n) => draft.ends && draft.ends === endAfterMonths(draft.starts, n)) ? String(RUN_MONTHS.find((n) => draft.ends === endAfterMonths(draft.starts, n))) : null}
            onChange={(v) => set({ ends: endAfterMonths(draft.starts, Number(v)) })} />
        </div>
      )}
    </>
  );
}

/**
 * Who funds it: the client, or an organisation picked from a search or made in place (with its billing contact), and
 * that organisation's own agreement where there is one. `who`: the client's first name, or null.
 */
export function FundingFields({ draft, set, newOrg, setNewOrg, problem, who = null, question = 'Who funds it?', profileId = null }) {
  const { state, organisations, isOwner, coaches, agreementVersions } = useCoachPortal();
  const orgs = organisations || [];
  // B155: the organisation's running agreement that already covers this client is offered and linked (never billed
  // per session on top of it); "Covered by CLARITY-AG-0022" says so.
  const named = draft.funder === 'org' && draft.orgId ? coveringAgreement({ profileId, orgId: draft.orgId, agreements: rowsOf(state, 'agreements'), versions: agreementVersions || [] }) : null;
  // C27-ELENA (176): an agreement they've left covers them no more (picking it under "Under which agreement?" takes them back).
  const covering = named && named.id !== draft.leftAgreementId ? named : null;
  const agreements = [...(covering && covering.kind !== 'sponsor' ? [covering] : []), ...fundingAgreements(rowsOf(state, 'agreements'), draft.orgId)];
  const coveringId = covering?.id || null;
  useEffect(() => {
    if ((draft.covering?.id || null) === coveringId) return;
    if (!coveringId) { set({ covering: null }); return; }
    // Linked unless another agreement was picked; the organisation's own "Billed to the organisation" start goes, as its
    // agreement bills them.
    set({ covering: { id: coveringId, reference: covering.reference || null }, ...(draft.agreementId ? {} : { agreementId: coveringId }), ...((draft.invoicingFromOrg && draft.invoicing === 'organisation') || draft.invoicingDefault ? { invoicing: null, invoicingFromOrg: false, invoicingDefault: false } : {}) });
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [coveringId]);
  // Cycle 6 (C5-4): an associate can't make an organisation, so with no match they ask the owner, and the engagement
  // keeps the name asked (funded_by) until the owner adds it (orgAsks.js; 126 links it then).
  const owner = isOwner ? null : ownerFirst(coaches) || 'the owner';
  const asked = !isOwner && !draft.orgId && Boolean(draft.fundedText);
  const sameNamed = !draft.orgId && draft.fundedText ? sameNameOrg(orgs, draft.fundedText) : null;
  const pickOrg = (p) => {
    if (p.id) { set({ orgId: p.id, agreementId: null, fundedText: null }); setNewOrg(NO_ORG); return; }
    if (p.ask) { set({ orgId: null, agreementId: null, fundedText: p.ask }); setNewOrg(NO_ORG); return; }
    set({ orgId: null, agreementId: null });
    setNewOrg({ ...newOrg, name: p.newName });
  };
  return (
    <div className="cc-field" data-field="funder">
      {/* B29 (cycle 4): an organisation funding starts on "Billed to the organisation"; the other ways stay pickable. */}
      {/* 114 (cycle 5, F17.3): Both, an organisation and the client sharing the cost, each invoiced for its own share. */}
      <InlineChoice
        label={question}
        options={[{ value: 'self', label: who ? `${who} does` : 'They do' }, { value: 'org', label: 'An organisation' }, { value: 'both', label: 'Both' }, { value: NOBODY, label: 'Pro bono' }]}
        value={draft.funder === 'org' && draft.split ? 'both' : draft.funder}
        onChange={(v) => set(keepPriceUnit(draft, v === 'both'
          ? { funder: 'org', split: draft.split || 50, ...(draft.invoicing === 'organisation' ? { invoicing: null } : {}) }
          : { funder: v, split: null, ...(v !== 'org' && draft.invoicing === 'organisation' ? { invoicing: null } : {}), ...(v === 'org' && !draft.invoicing && fundable(draft.kind) && orgStartWay(draft.kind) ? { invoicing: orgStartWay(draft.kind), invoicingFromOrg: true } : {}) }))}
      />
      {/* 152 (NEXT.md 8 Dec 14:22 §4): pro bono is who pays, not a kind: nobody, and any kind can be. */}
      {nobodyPays(draft) && <p className="cc-note" data-line="pro-bono">Nobody pays: it isn’t invoiced, and their agreement has no money in it.</p>}
      {draft.funder === 'org' && (
        <>
          <div className="cc-field" data-field="organisation">
            <OrganisationPick label="Funded by" organisations={orgs} value={draft.orgId} newName={draft.orgId ? '' : asked ? draft.fundedText : newOrg.name} canAdd={isOwner} askOwner={owner} asked={asked} onPick={pickOrg} />
            {isOwner && !draft.orgId && !newOrg.name && draft.fundedText && (sameNamed
              // B215 (cycle 24; NEXT.md 9 Dec 07:22): an organisation of that very name is on record, so it's one tap.
              ? <p className="cc-currency-line" data-line="link-funder"><span>{`Typed before: “${draft.fundedText}”.`}</span> <TextLink data-action="link-funder" onClick={() => pickOrg({ id: sameNamed.id })}>{`Link ${sameNamed.name}`}</TextLink></p>
              : <p className="cc-note">{`Typed before: “${draft.fundedText}”. Pick the organisation to link it.`}</p>)}
          </div>
          {draft.orgId && isOwner && !orgs.find((o) => o.id === draft.orgId)?.billing_email && (
            // The organisation's billing email, where its record has none yet: the invoices for this coaching go there.
            <div className="cc-field" data-field="billing-email"><TextField label="Billing email" type="email" value={newOrg.email} autoComplete="off" placeholder="Optional" onChange={(e) => setNewOrg({ ...newOrg, email: e.target.value })} /></div>
          )}
          {!draft.orgId && newOrg.name && (
            <div className="cc-field cc-two">
              <div data-field="billing-contact"><TextField label="Billing contact" value={newOrg.contact} maxLength={120} autoComplete="off" placeholder="Optional" onChange={(e) => setNewOrg({ ...newOrg, contact: e.target.value })} /></div>
              <div data-field="billing-email"><TextField label="Billing email" type="email" value={newOrg.email} autoComplete="off" placeholder="Optional" onChange={(e) => setNewOrg({ ...newOrg, email: e.target.value })} /></div>
            </div>
          )}
          {covering && draft.agreementId === covering.id && <p className="cc-note" data-line="covered-by">{coveredByLine(covering)}</p>}
          {draft.orgId && (agreements.length
            ? <div className="cc-field" data-field="funding-agreement"><InlineChoice label="Under which agreement?" options={[...agreements.map((a) => ({ value: a.id, label: agreementChoiceWords(a) })), { value: '', label: 'None yet' }]} value={draft.agreementId || ''} onChange={(v) => set({ agreementId: v || null })} /></div>
            : <p className="cc-note">{`${orgs.find((o) => o.id === draft.orgId)?.name || 'This organisation'} has no agreement in the portal yet. Make one from its page, then link it here.`}</p>)}
          {problemLine(problem, 'org')}
          {draft.split ? (
            <div className="cc-field" data-field="split">
              <Dropdown label={`How much does ${orgs.find((o) => o.id === draft.orgId)?.name || newOrg.name || 'the organisation'} pay?`} options={SPLIT_PERCENTS.map((n) => ({ value: String(n), label: `${n}%` }))}
                value={String(draft.split)} onChange={(v) => set({ split: Number(v) })} />
              {problemLine(problem, 'split')}
              <p className="cc-note">{`Each invoice is drafted twice: the organisation’s share to its billing contact, and ${who ? possessive(who) : 'the client’s'} share to ${who || 'them'}.`}</p>
            </div>
          ) : <p className="cc-note">{`Invoices for this coaching go to the organisation, and ${who || 'the client'} never sees the money.`}</p>}
        </>
      )}
    </div>
  );
}

/**
 * How they're invoiced (follow-up 17, item 3): a package up front, monthly, per session, or billed to the organisation,
 * with the price of a session (asked here unless the kind asks it already). Nothing to choose for pro bono.
 */
export function InvoicingFields({ draft, set, problem, who = null }) {
  const funded = fundable(draft.kind) && draft.funder === 'org';
  const { todayKey, organisations } = useCoachPortal();
  const orgName = (organisations || []).find((o) => o.id === draft.orgId)?.name || '';
  // B562 (cycle 41): how they're invoiced depends on the kind, so it waits until a kind is picked.
  if (!draft.kind) return null;
  const ways = invoicingOptions(draft.kind, payerOfDraft(draft), { split: funded && Boolean(draft.split), keep: draft.keptInvoicing });
  // Pro bono (152) says so once, under Who pays?.
  if (!ways.length) return nobodyPays(draft) ? null : <p className="cc-note">Pro bono coaching isn’t invoiced.</p>;
  // B155: covered by the organisation's running agreement, that is the first answer, and chosen until another is.
  const covered = Boolean(funded && draft.covering && draft.agreementId === draft.covering.id);
  const options = covered ? [{ value: COVERED, label: `Covered by ${draft.covering.reference || 'its agreement'}` }, ...ways] : ways;
  const ownPrice = asks(draft.kind, 'price');
  // 131 (Claude, 8 Dec 08:35 answer 2): the price in its own unit: a fixed period's package price, ongoing coaching's
  // monthly price, else a session's.
  const unit = draft.invoicing ? priceUnit(draft.kind, draft.invoicing, draft.pricePer) : 'session';
  const line = draft.invoicing ? invoicingLine(draft.invoicing, unit, draft.kind) : null;
  // A deposit picked as a share, or Other: an amount in the engagement's currency (131).
  const depositOther = draft.depositMinor != null;
  return (
    <>
      <div className="cc-field" data-field="invoicing">
        <InlineChoice label="How are they invoiced?" options={options} value={options.some((o) => o.value === draft.invoicing) ? draft.invoicing : covered ? COVERED : null} onChange={(v) => set(keepPriceUnit(draft, { invoicing: v === COVERED ? null : v, invoicingDefault: false, invoicingFromOrg: false }))} />
        {line && <p className="cc-note">{line}</p>}
        {/* B155: picking a way of invoicing for a client the organisation's agreement already covers says so before saving. */}
        {draft.covering && draft.agreementId === draft.covering.id && draft.invoicing && (
          <p className="cc-note" data-line="already-covered">{alreadyCoveredLine(orgName, who)}</p>
        )}
        {problemLine(problem, 'invoicing')}
      </div>
      {/* A block of hours (cycle 25; 08:22 answer 2): "Hourly rate" or "Price for the block", a two-way pick; the sum
          under the box works out the other, and the agreement takes the block price from it. */}
      {draft.invoicing && !ownPrice && draft.kind === 'hours' && (
        <div className="cc-field" data-field="block-price-by">
          <InlineChoice label="How is the block priced?" options={BLOCK_PRICE_ASKS} value={draft.pricePer === 'package' ? 'package' : 'hour'} onChange={(v) => set(blockPricePick(draft, v))} />
        </div>
      )}
      {draft.invoicing && !ownPrice && <div className="cc-field"><PriceField currencyPick label={draft.kind === 'hours' ? (draft.pricePer === 'package' ? 'Price for the block' : 'Hourly rate') : PRICE_LABELS[unit]} value={draft.price} currency={draft.currency || 'GBP'} optional={false} onChange={(v) => set({ price: v })} onCurrency={(c) => set({ currency: c, currencyPicked: true })} />{problemLine(problem, 'price')}</div>}
      {['up_front', 'instalments', 'deposit'].includes(draft.invoicing) && unit === 'session' && !asks(draft.kind, 'sessions') && problemLine(problem, 'sessions')}
      {/* 114: what each way asks, every answer picked (how many instalments, the deposit and the rest's day, sessions a month). */}
      {draft.invoicing === 'instalments' && (
        <div className="cc-field" data-field="instalments">
          {/* Cycle 24: five answers, so answer boxes (one tap). */}
          <InlineChoice label="How many instalments?" options={INSTALMENT_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
            value={draft.instalments ? String(draft.instalments) : null} onChange={(v) => set({ instalments: Number(v) })} />
          {problemLine(problem, 'instalments')}
        </div>
      )}
      {draft.invoicing === 'deposit' && (
        <>
          <div className="cc-field" data-field="deposit">
            <InlineChoice label="Deposit" options={[...DEPOSIT_PERCENTS.map((n) => ({ value: String(n), label: `${n}%` })), { value: 'other', label: 'Other' }]}
              value={depositOther ? 'other' : draft.depositPercent ? String(draft.depositPercent) : null}
              onChange={(v) => set(v === 'other' ? { depositMinor: draft.depositMinor ?? 0, depositPercent: null } : { depositPercent: Number(v), depositMinor: null })} />
            {/* Other (131): an amount, in the engagement's own currency, so no deposit is impossible. */}
            {depositOther && (
              <div className="cc-field" data-field="deposit-amount">
                <PriceField label={`Deposit amount, in ${draft.currency || 'GBP'}`} field="deposit-minor" value={draft.depositMinor || null} currency={draft.currency || 'GBP'} optional={false}
                  currencyShown={false} onChange={(v) => set({ depositMinor: v == null ? 0 : v })} />
              </div>
            )}
            {problemLine(problem, 'deposit')}
          </div>
          <div className="cc-field" data-field="rest-due"><DatePicker label="The rest is due" value={draft.restDue || restDueDefault(draft.starts, todayKey)} min={draft.starts || '2000-01-01'} onChange={(k) => set({ restDue: k })} /></div>
        </>
      )}
      {draft.invoicing === 'monthly_advance' && unit === 'session' && (
        <div className="cc-field" data-field="month-count">
          <Dropdown label="Sessions a month" options={MONTH_COUNTS.map((n) => ({ value: String(n), label: n === 1 ? '1 session' : `${n} sessions` }))}
            value={String(monthCountOf(draft))} onChange={(v) => set({ sessionsAMonth: Number(v) })} />
          {problemLine(problem, 'month-count')}
        </div>
      )}
      {draft.invoicing && priceSummary(draft) && <p className="cc-note" data-line="price-summary">{priceSummary(draft)}</p>}
      {/* Package plus extras (152): extra sessions bought as they go, each at its own price, invoiced after it's held. */}
      {takesExtras(draft) && (
        <div className="cc-field" data-field="extras">
          <SwitchRow label="They can buy extra sessions" checked={Boolean(draft.extras)} onChange={(on) => set({ extras: on, ...(on ? {} : { extraPrice: null }) })} />
          {draft.extras && (
            <div className="cc-field" data-field="extra-price-box">
              <PriceField label="Price of an extra session" field="extra-price" value={draft.extraPrice} currency={draft.currency || 'GBP'} optional={false} currencyShown={false}
                onChange={(v) => set({ extraPrice: v })} />
              <p className="cc-note">{`Each extra session is invoiced after it’s held${draft.currency && CURRENCY[draft.currency] ? `, in ${CURRENCY[draft.currency].name}` : ''}.`}</p>
            </div>
          )}
          {problemLine(problem, 'extra-price')}
        </div>
      )}
      {draft.invoicing && <LengthPrices draft={draft} set={set} />}
      {draft.invoicing && <p className="cc-note">Every invoice is drafted for you to check, and nothing is sent until you press Send.</p>}
    </>
  );
}

/**
 * The rows that save an engagement draft (and an organisation made in place, and the client joining it), with Undo.
 * Answers { rows, undo, row } or { problem }.
 */
export function engagementSave({ draft, newOrg, before, profile = null, group = null, ctx }) {
  const { userId, coach, organisations, allSessions, sessionPeople, sessionsOlder, todayKey } = ctx;
  const wrong = draftProblem(draft, { orgName: newOrg.name });
  if (wrong) return { problem: wrong };
  if (Number.isNaN(draft.price)) return { problem: { at: 'price', line: 'Type the price of a session.' } };
  const email = clean(newOrg.email).toLowerCase();
  if (draft.funder === 'org' && (draft.orgId || newOrg.name) && email && !isEmail(email)) return { problem: { at: 'org', line: 'That email doesn’t look right. Check it and try again.' } };
  const orgs = organisations || [];
  // An organisation made in place (the owner's): the record first, then the engagement that names it.
  let org = draft.orgId ? orgs.find((o) => o.id === draft.orgId) || null : null;
  let made = null;
  if (fundable(draft.kind) && draft.funder === 'org' && !org && clean(newOrg.name)) {
    const name = clean(newOrg.name).slice(0, 120);
    org = orgs.find((o) => o.name.toLowerCase() === name.toLowerCase()) || null;
    if (!org) {
      // B31 (cycle 4): an organisation made in place from a client takes the client's zone as its own (a club made from
      // a Dubuque client is in Dubuque until its record says otherwise), so its currency and times start right.
      const where = profile && profile.time_zone ? { time_zone: profile.time_zone, time_zone_place: profile.time_zone_place || null } : {};
      // B181 (cycle 23): and the client's city and country, so its page never says "Not added yet" for what the set-up knew.
      made = { id: newId(), name, created_by: userId, billing_contact: clean(newOrg.contact).slice(0, 120) || null, billing_email: email || null, ...where, ...orgPlaceOf(profile) };
      org = made;
    }
  }
  // The count is never edited here: it goes with its base, as it stands now (day.js's engagementToSave).
  const row = engagementToSave(engagementRow(draft, before, { coachId: coach.id, profileId: profile ? profile.id : null, groupId: group ? group.id : null, org, today: todayKey }), allSessions, sessionPeople, sessionsOlder);
  // A client funded by an organisation is one of its people (its page lists them): their profile names it, unless it names one already.
  const joins = profile && org && !profile.organisation_id ? { ...profile, organisation_id: org.id } : null;
  // An organisation picked whose record has no billing email takes the one typed (its invoices go there).
  const billed = !made && org && fundable(draft.kind) && draft.funder === 'org' && !org.billing_email && email && isEmail(email) ? { ...org, billing_email: email } : null;
  // B181: an organisation made here is billed in the engagement's currency (its billing profile), never pounds by default.
  const billing = made && row.currency ? { id: newId(), coach_id: coach.id, organisation_id: made.id, currency: row.currency, ...(made.billing_email ? { invoices_email: made.billing_email } : {}) } : null;
  // Sweep slice 3 answer 10 (cycle 28; 170 keeps it so in the database): the organisation's own currency is its billing
  // profile's from the moment it's made, never 026's GBP default (orgMadeWithCurrency).
  if (billing) Object.assign(made, orgMadeWithCurrency(made, billing));
  const rows = [...(made ? [['organisations', made]] : []), ...(billing ? [['org_billing_profiles', billing]] : []), ...(billed ? [['organisations', billed]] : []), ...(joins ? [['client_profiles', joins]] : []), ['engagements', row]];
  const undo = async () => {
    if (before) await saveRow(userId, 'engagements', engagementToSave(before, allSessions, sessionPeople, sessionsOlder));
    else await removeRow(userId, 'engagements', row.id);
    if (joins) await saveRow(userId, 'client_profiles', profile);
    if (billed) await saveRow(userId, 'organisations', org).catch(() => {});
    if (billing) await removeRow(userId, 'org_billing_profiles', keyOf('org_billing_profiles', billing)).catch(() => {});
    if (made) await removeRow(userId, 'organisations', made.id).catch(() => {});
  };
  return { rows, undo, row, made, org };
}

/**
 * B181 (cycle 23): an organisation made in place from a client takes the client's city and country (the place picked
 * with their zone, "Dubuque, Iowa, US": Dubuque and US), so its page says where it is. {} when nothing says.
 */
export function orgPlaceOf(profile) {
  const place = String(profile?.time_zone_place || '').trim();
  if (!place) return {};
  const city = place.split(',')[0].trim().slice(0, 80);
  const country = placeCountry(place);
  return { ...(city ? { city } : {}), ...(country && /^[A-Z]{2}$/.test(country) ? { country } : {}) };
}

function useDone() {
  const toast = useToast();
  return async (work, message = 'Saved', onUndo) => {
    try {
      const status = await work();
      toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true });
      return true;
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : SAVE_PROBLEM);
      return false;
    }
  };
}

/**
 * The currency a new engagement starts in (B30, cycle 4): the payer's own, from where they are (fromEngagement.js's
 * payerCurrency: a club in Iowa, US dollars), until the coach picks one by hand. `newOrg`: one being made in place,
 * which takes the client's zone (B31). Null when nothing says.
 */
export function usePayerCurrency() {
  const { state, organisations, coach } = useCoachPortal();
  return (d, profile, newOrg = NO_ORG) => {
    if (!d) return null;
    const funded = fundable(d.kind) && d.funder === 'org';
    const org = funded ? (organisations || []).find((o) => o.id === d.orgId) || (clean(newOrg?.name) ? { name: newOrg.name } : null) : null;
    const billingRow = org?.id ? rowsOf(state, 'org_billing_profiles').find((r) => r.organisation_id === org.id && (!r.coach_id || r.coach_id === coach?.id)) || null : null;
    return payerCurrency({ funder: org, billingRow, profile });
  };
}

export function EngagementPanel({ draft, setDraft, profile = null, group = null }) {
  const p = useCoachPortal();
  const { userId, coach, state, sessions: allSessions, sessionPeople, sessionsOlder, organisations } = p;
  const done = useDone();
  const payerOf = usePayerCurrency();
  const [problem, setProblem] = useState(null);
  const [newOrg, setNewOrg] = useState(NO_ORG);
  const before = draft ? rowsOf(state, 'engagements').find((e) => e.id === draft.id) || null : null;
  useEffect(() => {
    setNewOrg(NO_ORG); setProblem(null);
    // A new engagement starts in the payer's own currency (B30).
    if (draft && !before && !draft.currencyPicked) { const c = payerOf(draft, profile); if (c && c !== draft.currency) setDraft({ ...draft, currency: c }); }
  // Only when another engagement opens.
  }, [draft?.id]);
  if (!draft) return <SlidePanel open={false} onClose={() => setDraft(null)} title="Engagement" />;
  const set = (change) => {
    const next = { ...draft, ...change };
    // A way of invoicing the coach picks is theirs (B124): only the form's own start is `invoicingDefault`.
    if ('invoicing' in change && !change.invoicingDefault) next.invoicingDefault = false;
    // Who pays changed on a new engagement: its currency follows them until one is picked by hand (B30).
    if (!before && !next.currencyPicked && ('funder' in change || 'orgId' in change)) next.currency = payerOf(next, profile, newOrg) || next.currency;
    setDraft(next);
    setProblem(null);
  };
  const who = profile ? firstName(profile.name) : null;
  const save = async () => {
    // B124: a client's engagement is never saved without how they're invoiced (asked beside the question), unless their
    // own signed agreement bills them (drafting from the engagement stops then: engagementDrafts' agreementBills).
    const agreementsNow = p.agreements || rowsOf(state, 'agreements');
    const billedElsewhere = profile && (agreementBills(agreementsNow, profile.id)
      || (draft.agreementId && agreementsNow.some((a) => a.id === draft.agreementId && a.status === 'signed')));
    const unasked = profile && !billedElsewhere ? invoicingMissing(draft) : null;
    // Billed by their agreement, Per session's own start (the form's, not the coach's) is let go: the agreement bills.
    const toSave = billedElsewhere && draft.invoicingDefault && draft.invoicing === 'per_session' && draft.price == null ? { ...draft, invoicing: null } : draft;
    // The line that says what's missing is brought into view (on a phone it sits far above the Save foot).
    const showProblem = (x) => { setProblem(x); requestAnimationFrame(() => document.querySelector('.ds-panel .cc-problem, [role="dialog"] .cc-problem')?.scrollIntoView?.({ block: 'center', behavior: 'auto' })); };
    if (unasked) { showProblem(unasked); return; }
    const made = engagementSave({ draft: toSave, newOrg, before, profile, group, ctx: { userId, coach, organisations, allSessions, sessionPeople, sessionsOlder, todayKey: p.todayKey } });
    if (made.problem) { showProblem(made.problem); return; }
    if (await done(() => saveRows(userId, made.rows), before ? 'Saved' : 'Engagement added', made.undo)) setDraft(null);
  };
  return (
    <SlidePanel draftKey={`engagement:${before?.id || `new:${profile?.id || group?.id || 'none'}`}`} open onClose={() => setDraft(null)} title={before ? 'Edit engagement' : 'Add engagement'} footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={save}>{before ? 'Save my edit' : 'Add engagement'}</Button></div>}>
      <KindFields draft={draft} set={set} problem={problem} before={before} />
      {fundable(draft.kind) && <FundingFields draft={draft} set={set} newOrg={newOrg} setNewOrg={setNewOrg} problem={problem} who={who} profileId={profile?.id || null} />}
      {profile && <InvoicingFields draft={draft} set={set} problem={problem} who={who} />}
      <div className="cc-field" data-field="engagement-name"><TextField label="Name" value={draft.name} maxLength={120} placeholder="Optional, e.g. 6-month coaching" onChange={(e) => set({ name: e.target.value })} /></div>
      <p className="cc-note">This is the record the portal counts sessions and time against. The signed agreement is in the Agreement fold.</p>
    </SlidePanel>
  );
}

export const draftFrom = (e) => draftOf(e, { id: e ? e.id : newId(), today: dayOfInstant(new Date()) });
