import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { planName } from '../../../lib/levels';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AddLink, Button, Card, CalendarBar, Chevron, ControlRow, Dropdown, InlineChoice, Loading, MonthGrid, MoreLink, PageOpening, QuickAdd, Row, Rows,
  TextBox, TextField, ToolFrame, monthTitle, useIsPhone, useToast,
} from '../../../components/design';
import { ONE_TAP_MS } from '../../../components/design/GuidedTool';
import { newId, removeRow, rowsOf, saveRow } from '../../../lib/coach/store';
import { withdrawQuote } from '../../../lib/coach/withdrawQuote';
import { checkTerms, isPerSession, kindOf, minMonths, MIN_TERMS, minTermWords, perSessionLine, perSessionMinutes, selfFunded } from '../../../lib/agreements/terms';
import { LENGTHS, lengthWords, otherLengths } from '../../../lib/coach/engagementForm';
import { CURRENCY, moneyText, rateText } from '../../../lib/agreements/currency';
import { gbpValue, underWarning } from '../../../lib/agreements/fx';
import { findCurrencies, placeLine, currencyName } from '../../../lib/agreements/places';
import ZoneSearch from '../../../components/design/ZoneSearch';
import { deviceZone, shownZone } from '../../../lib/time';
import { quoteNumber } from '../../../lib/agreements/quote';
import { OPTION_KEYS, optionsOf } from '../../../lib/agreements/quoteOptions';
import { clauseKeys } from '../../../lib/agreements/standardWording';
import { wordingLine } from '../../../lib/agreements/differences';
import {
  LENGTH_CHOICES, MOMENTUM_CHOICES, RETAINER_COUNTS, retainerParts, retainerSessionsLine, NOTICE_CHOICES, OFTEN_CHOICES, TERM_CHOICES, WHERE_CHOICES,
  answer, asQuestionnaire, blankFrom, checkLines, startNotPast, termFit, discountOf, feeRows, firstOfGroup, groupOf, lengthOf, localChoices, mainPrice, offerLine, perWords,
  afterCheckEdit, currencyWords, feeLine, poOf, questionKeys, SESSION_PRICE_FIRST, SESSION_PRICE_MISSING, questionWords, recordLines, relocal, settleChoices, settleOf, soFar, stepProblem, termRows, termWords, totalFits,
} from '../../../lib/agreements/questions';
import { afterRhythm, momentumWeeks } from '../../../lib/agreements/endDate';
import {
  TEAM_SESSIONS, addDiscount, builderOpening, firstOf, newDraft, nextVersionDraft, packageChange, packageTerms, possessive, rateNotice, rateOf, rateSourceWords, rateWords, sendWords, typedRate,
  startPackages, termsFromPackage, isUntouched, isUntouchedNext, stableText,
} from '../../../lib/coach/agreementBuilder';
import { SUPERSEDED_MESSAGE } from '../../../lib/friendlyError';
import { builderClosed } from '../../../content/pageLines/coach';
import { Back, useCoachPortal } from '../parts';
import { Answer, FindBox, Hint, MoneyBox, SAVE_PROBLEM, ratesDidFail, useAgreementDraft, useRates } from './builderParts';
import { useSavedSignature, useSend } from './useSend';
import { agreementHome, builderTitle, quoteLeadOf } from '../../../lib/coach/leadQuote';
import MistakeLine from '../../../components/agreements/MistakeLine';
import { carriedForPackage, carryInto, feeInTheirs, pricedByEngagement, withCarriedShape } from '../../../lib/agreements/fromEngagement';
import AgreementRecord from './AgreementRecord';

// The agreement builder as a questionnaire (Polish 1, Stage C; M28 version 6, "build"; Tim, 25 Nov 18:10):
// /coach/agreements/:id/edit, one question per screen in focus mode (ToolFrame: × "Close and save the draft", "Question
// 3 of 18", the progress line). M28's order and words, the group (Who, What, When, Money, Included, Terms) and the "So
// far:" line above each question; every answer filled in from the package, so Next works at once; choosing an answer
// moves on by itself; the last screen, "Does this read right?", says it in plain sentences, each with Change, which
// goes through that group's questions and back to the check. Which questions, their words and what each answer changes
// are src/lib/agreements/questions.js; prices, dates and lines come from the engine. Every change is kept on the
// device at once and sent (the store's queue). `?q=` is the question, so a reload keeps the place; `?renew=<agreement
// id>` drafts the next term; a package's id edits that package's own defaults (Settings, Agreements) the same way.

export default function Builder() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { state } = useCoachPortal();
  const pkg = rowsOf(state, 'pricing_packages').find((p) => p.id === id) || null;
  if (pkg) return <PackageBuilder key={pkg.id} pkg={pkg} />;
  return <AgreementBuilder key={id} id={id} renew={params.get('renew')} />;
}

/** Makes the draft the page edits when there isn't one yet: the next 6 months (?renew=), or the next version. */
function useMakeDraft({ renew, d }) {
  const navigate = useNavigate();
  const location = useLocation();
  // B278 (cycle 27): a next version is drafted only when the coach asks for one (Make a change, a change request's
  // reply: `state.newVersion`), never because the builder's own send has just left no draft behind.
  const asked = Boolean(location.state?.newVersion);
  const { userId, coach, isOwner, todayKey, agreements = [], agreementVersions = [], clients = [], organisations = [] } = d.portal;
  const made = useRef(false);
  useEffect(() => {
    if (made.current || d.loading) return;
    // A visit that opened on a draft never makes another: once it is sent there is none, and that's the end of it.
    if (d.draft) { made.current = true; return; }
    if (renew) {
      const from = agreements.find((a) => a.id === renew);
      if (!from) return;
      made.current = true;
      const version = agreementVersions.filter((v) => v.agreement_id === from.id && (v.status === 'signed' || v.status === 'sent')).sort((a, b) => b.version - a.version)[0];
      const profile = clients.find((c) => c.id === from.profile_id) || null;
      const organisation = !profile ? organisations.find((o) => o.id === from.organisation_id) || null : null;
      const draft = newDraft({ who: { profile, organisation }, coach, isOwner, ids: { agreementId: newId(), versionId: newId() }, todayKey, renewFrom: { agreement: from, version } });
      saveRow(userId, 'agreements', draft.agreement).then(() => saveRow(userId, 'agreement_versions', draft.version))
        .then(() => navigate(`/coach/agreements/${draft.agreement.id}/edit`, { replace: true })).catch(() => { made.current = false; });
      return;
    }
    const next = builderOpening({ asked, hadDraft: made.current, agreement: d.agreement, draft: d.draft, versions: d.versions, whole: d.portal.whole && !d.portal.partial });
    if (next === 'next') {
      made.current = true;
      saveRow(userId, 'agreement_versions', nextVersionDraft({ agreement: d.agreement, versions: d.versions, versionId: newId(), coachId: coach.id })).catch(() => { made.current = false; });
    } else if (next === 'page') {
      // Opened by its address with nothing to edit and no change asked for: the agreement's own page, where Make a
      // change is.
      made.current = true;
      navigate(`/coach/agreements/${d.agreement.id}`, { replace: true });
    }
  }, [renew, asked, d.loading, d.agreement, d.draft, d.versions, d.portal.whole, d.portal.partial, agreements, agreementVersions, clients, organisations, coach, isOwner, todayKey, userId, navigate]);
}

/**
 * The question in the address (?q=), and whether Change opened it from the check (?from=check). Each question is its own
 * history entry (Q1, the lead's call; coach rule 45 for panels): the browser's or the phone's Back steps back through the
 * questions and leaves the builder only from the first, Forward steps on again, and a reload keeps the place. `back()`
 * is the tool's own Back: one step back in history when the step before was this builder's, else the question before.
 */
function useStep(keys, { atCheck = false } = {}) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const asked = params.get('q');
  // B264 (cycle 26): a draft that has reached the check reopens there ("Does this read right?"), as DocuSign reopens a
  // draft at its review; a new one still starts at the first question.
  const key = keys.includes(asked) ? asked : atCheck && keys.includes('check') ? 'check' : keys[0];
  const fromCheck = params.get('from') === 'check';
  // An agreement made from the engagement opens at the few things its records can't say (?ask=often,len,fee), each
  // leading to the next, then to the check (fromEngagement.js's openingQuestion). Any other Change from the check
  // walks its own group, as before.
  const ask = fromCheck ? (params.get('ask') || '').split(',').filter((k) => keys.includes(k)) : [];
  const depth = Number(location.state?.abStep) || 0;
  const go = useCallback((next, { check = false, replace = false, keepAsk = false, ask: askList = null } = {}) => {
    const p = new URLSearchParams(params);
    p.set('q', next);
    if (check) p.set('from', 'check'); else p.delete('from');
    // B412: an Edit that asks only its own question (or what an edit made newly needed) carries that list (?ask=).
    if (check && askList?.length) p.set('ask', askList.join(','));
    else if (!keepAsk || !check) p.delete('ask');
    navigate({ search: `?${p}` }, replace ? { replace: true, state: location.state } : { state: { ...(location.state || {}), abStep: depth + 1 } });
  }, [params, navigate, location.state, depth]);
  const back = useCallback((prev, opts) => {
    if (depth > 0) navigate(-1);
    else go(prev, { ...opts, replace: true });
  }, [depth, navigate, go]);
  // The opening question is written into the address at once (B264), so Back to the first entry later still opens the
  // first question, not the check a reached draft opens at.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!asked) go(key, { replace: true });
  // Only as the builder opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { key, fromCheck, go, back, ask: ask.includes(key) ? ask : [] };
}

function AgreementBuilder({ id, renew }) {
  const navigate = useNavigate();
  const toast = useToast();
  const d = useAgreementDraft(id);
  useMakeDraft({ renew, d });
  const { agreement, draft, party, portal } = d;
  const quoteOut = draft ? rowsOf(portal.state, 'agreement_quotes').find((q) => q.version_id === draft.id && q.status === 'sent') || null : null;

  if (!agreement || !draft) {
    if (d.loading || renew || agreement) return <div className="cc-page"><div className="cc-col"><Loading label="Loading the agreement" /></div></div>;
    return (
      <div className="cc-page"><div className="cc-col">
        <Back to="Clients" onClick={() => navigate('/coach/clients')} />
        <PageOpening title="Agreement" line="That agreement isn’t here, as it may have been deleted on another device." />
      </div></div>
    );
  }
  if (quoteOut) {
    return (
      <div className="cc-page"><div className="cc-col ab-page">
        <Back to={party.name || 'Back'} onClick={() => navigate(agreementHome(agreement, portal.leads))} />
        <PageOpening label={party.name} title={builderTitle({ version: draft.version, asQuote: true })}
          line={`This version is out as quote ${quote(quoteOut)}, so it can’t change. Withdraw the quote to edit it.`}
          action={<Button variant="primary" onClick={() => withdrawQuote(saveRow, d.userId, quoteOut)
            .then((status) => (status === 'superseded' ? toast.error(SUPERSEDED_MESSAGE) : toast.saved({ message: 'Quote withdrawn' })))
            .catch(() => toast.error(SAVE_PROBLEM))}>Withdraw the quote</Button>} />
      </div></div>
    );
  }
  return <AgreementQuestions key={draft.id} d={d} />;
}
const quote = (q) => (q.number ? quoteNumber(q.number) : '').trim() || '';

function AgreementQuestions({ d }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { agreement, draft, party, portal } = d;
  const { coach, isOwner, organisations = [], todayKey } = portal;
  const pkgs = useStartPackages();
  const saved = useSavedSignature(d.userId);
  const send = useSend(d);
  const first = party.first || 'them';
  const isPhone = useIsPhone();
  const forOrg = !agreement.profile_id;
  const profile = (portal.clients || []).find((c) => c.id === agreement.profile_id) || null;
  const ownOrg = profile?.organisation_id ? organisations.find((o) => o.id === profile.organisation_id) || null : null;

  // The draft in the questionnaire's shape (a package's total spread over its months, the sessions worked out).
  const [terms, setTermsState] = useState(() => startNotPast(asQuestionnaire(draft.terms || {}), todayKey));
  const termsRef = useRef(terms);
  const overrides = draft.overrides || {};
  const [note, setNote] = useState(draft.personal_note || '');
  const [sendAs, setSendAs] = useState(draft.send_as === 'quote' ? 'quote' : 'agreement');
  const [problem, setProblem] = useState(null);
  // B482 m: Sign and send was pressed with no price of a session, so the fee row says "Add the price of a session first.".
  const [priceAsked, setPriceAsked] = useState(false);
  // A figure typed that can't be kept (F2, P1): it stays in the box, the draft keeps its last good figure, and moving on
  // shows this line under the box.
  const [entry, setEntry] = useState(null);
  // A newer copy of the draft taken from another tab or device (F3): the line saying so, until the next answer.
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  // The client's record from the check (NEXT.md 8 Dec 00:35, answer 1): the engagement the agreement was made from.
  const [recordOpen, setRecordOpen] = useState(false);
  const engagement = rowsOf(portal.state, 'engagements').find((e) => e.id === (agreement.engagement_id || draft.terms?.carried?.engagementId)) || null;
  const rate = rateOf(d.rates, terms.currency || 'GBP', typedRate(terms)).unitsPerGbp;

  // Any answer marks the draft as answered (P4): an untouched one is opened again by New agreement, and × removes it.
  const save = useCallback((given, opts = {}) => {
    const next = opts.quiet || given.answered ? given : { ...given, answered: true };
    termsRef.current = next;
    setTermsState(next);
    setProblem(null);
    if (!opts.quiet) setNotice(null);
    return d.save(next, { overrides, ...opts });
  }, [d, overrides]);
  // Kept once in its new shape, so the client page, the check and the PDF read the same terms (compared key by key: the
  // database keeps its own order of keys, which is no change).
  useEffect(() => {
    if (stableText(terms) !== stableText(draft.terms || {})) d.save(terms, { overrides });
  // Only on the first draw: later changes save as they're made.
  }, []);
  // F3: a newer copy of the draft from another tab or device (or this tab's save refused as older than it) is taken as
  // it is, and the page says so; nothing older is ever sent over it.
  // Only a newer copy taken after these questions opened (never a count from before they did).
  const elsewhereSeen = useRef(d.elsewhere);
  useEffect(() => {
    if (d.elsewhere === elsewhereSeen.current) return;
    elsewhereSeen.current = d.elsewhere;
    const fresh = asQuestionnaire(draft.terms || {});
    termsRef.current = fresh;
    setTermsState(fresh);
    setNote(draft.personal_note || '');
    setSendAs(draft.send_as === 'quote' ? 'quote' : 'agreement');
    setEntry(null);
    setProblem(null);
    setNotice(SUPERSEDED_MESSAGE);
  // Only when the hook takes a newer copy.
  }, [d.elsewhere]);
  // Today's rate arrives after the page: the client's figure follows it (their own figure stays).
  useEffect(() => {
    // Priced from the engagement in their currency: the £ side follows today's rate once it's read.
    const now = termsRef.current;
    // B375 (cycle 31): a figure typed in their currency before the rate came (gbpMinor and, for hours, gbpRateMinor left
    // empty) takes its pound value now, never before.
    const hoursRateWaits = feeInTheirs(now) && kindOf(now) === 'hours' && now.gbpRateMinor == null && Number(now.hours?.rateMinor) > 0;
    if (rate && (now.currency || 'GBP') !== 'GBP' && pricedByEngagement(now) && (!(Number(now.gbpMinor) > 0) || hoursRateWaits)) {
      save({ ...now, gbpMinor: Number(now.gbpMinor) > 0 ? now.gbpMinor : gbpValue(mainPrice(now), now.currency, rate) || 0,
        ...(hoursRateWaits ? { gbpRateMinor: gbpValue(now.hours.rateMinor, now.currency, rate) } : {}) }, { quiet: true });
      return;
    }
    if (!rate || (terms.currency || 'GBP') === 'GBP' || terms.localMode === 'own') return;
    const next = relocal(termsRef.current, rate);
    if (mainPrice(next) !== mainPrice(termsRef.current)) save(next, { quiet: true });
  }, [rate]);

  const ctx = { first, orgName: ownOrg?.name || null, rate, forOrg, coachFirst: firstOf(coach?.display_first_name || coach?.full_name) || 'you', today: todayKey };
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const keysOf = (t) => questionKeys(t, { forOrg });
  const keys = keysOf(terms);
  const { key, fromCheck, go, back, ask } = useStep(keys, { atCheck: Boolean(terms.seenCheck) });
  // The records' unanswered questions, in turn: the one after this, or none (then the check).
  const index = keys.indexOf(key);
  // B412: the questions as they stood when this one opened, so Next can tell what an edit has newly made needed.
  const openedKeys = useRef({ key, keys });
  if (openedKeys.current.key !== key) openedKeys.current = { key, keys };
  // Where Next goes from a question opened by Edit on the check: on through its list or group, to what the edit made
  // newly needed, or back to the check ("Save my edit"; rule 29am).
  const editPath = fromCheck ? afterCheckEdit({ keys, opened: openedKeys.current.keys, key, ask: ask.length ? ask : null }) : null;
  const last = key === 'check';
  // A figure typed for another question isn't carried to this one.
  useEffect(() => { setEntry(null); setProblem(null); }, [key]);
  // B264: once the check has been shown, Carry on the draft agreement opens there (kept with the draft's terms, as
  // `answered` is, so every device reopens at the same place).
  // A draft made from the engagement opens on its few questions as Edits from the check (fromCheck), so it counts too.
  useEffect(() => { if ((last || fromCheck) && !termsRef.current.seenCheck) save({ ...termsRef.current, seenCheck: true }, { quiet: true }); }, [last, fromCheck, save]);

  const next = useCallback(() => {
    // What can't be kept stops here, said under the box (rule 28; F2, P1): a figure that isn't one, nothing, or more than
    // one agreement can hold.
    const stop = entry || stepProblem(key, termsRef.current, ctxRef.current);
    if (stop) { setProblem(stop); return; }
    const ks = keysOf(termsRef.current);
    const i = ks.indexOf(key);
    if (fromCheck) {
      // B412: read from the answers as they are now (a one-tap answer arrives just before this).
      const path = afterCheckEdit({ keys: ks, opened: openedKeys.current.keys, key, ask: ask.length ? ask : null });
      if (path.to === 'check') go('check');
      else go(path.to, { check: true, ask: path.ask });
      return;
    }
    if (i < ks.length - 1) go(ks[i + 1]);
  // keysOf reads only forOrg; ctx is read through its ref.
  }, [key, fromCheck, go, forOrg, entry, ask]);
  const nextRef = useRef(next);
  nextRef.current = next;
  const soon = () => setTimeout(() => nextRef.current(), ONE_TAP_MS);
  const set = (k, value, opts) => save(answer(termsRef.current, k, value, ctx), opts);

  const close = async () => {
    await d.flush();
    // A new draft nobody answered anything in isn't kept (P4): × leaves nothing behind.
    if (isUntouched(agreement, d.versions) && !termsRef.current.answered) {
      try {
        await removeRow(d.userId, 'agreement_versions', draft.id);
        await removeRow(d.userId, 'agreements', agreement.id);
        navigate(agreementHome(agreement, portal.leads));
        toast.show('Closed. Nothing was answered, so no draft was kept.');
        return;
      } catch { /* kept as a draft, as before */ }
    }
    // A next version opened from a sent or signed agreement (/edit) and left unanswered isn't kept either (Q5).
    if (isUntouchedNext(agreement, d.versions) && !termsRef.current.answered) {
      // Away first, so the builder doesn't make the next version again as this one goes.
      navigate(`/coach/agreements/${agreement.id}`);
      try {
        await removeRow(d.userId, 'agreement_versions', draft.id);
        toast.show('Closed. Nothing was changed, so no new version was kept.');
      } catch { toast.show(builderClosed(party.name ? `${possessive(first)} page` : 'their page')); }
      return;
    }
    navigate(agreementHome(agreement, portal.leads));
    toast.show(builderClosed(party.name ? `${possessive(first)} page` : 'their page'));
  };

  // A package chosen: its answers fill what follows; who it's with, the start, the place and the currency stay.
  const choosePackage = (value) => {
    const t = termsRef.current;
    if (value === 'blank') {
      save(blankFrom(t), { agreementChange: { package_id: null, agreement_kind: 'sessions' } });
      return;
    }
    const p = pkgs.find((x) => x.id === value);
    if (!p) return;
    const keep = ['clientName', 'clientFirst', 'coachName', 'coachFirst', 'funder', 'fundedBy', 'orgName', 'sponsor', 'needsPO', 'poNumber', 'poAnswer',
      'organisationId', 'invoicesEmail', 'startsOn', 'clientZone', 'basedIn', 'currency', 'localMode', 'carried', ...(t.funder === 'org' ? ['dueDays', 'offerUpfront'] : [])];
    const fresh = termsFromPackage(p, { funded: !selfFunded(t), orgName: t.orgName, clientFirst: first, startsOn: t.startsOn });
    const merged = { ...fresh, ...Object.fromEntries(keep.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])) };
    // B492 (cycle 37): the package's price wins before it is shaped too (B482 r), so a session's price carried from a
    // per-session engagement (£150) never reprices the package as 7 × £150 while it is shaped; only the coach typing a
    // price at the check worked before.
    if (merged.carried) merged.carried = carriedForPackage(merged.carried);
    if (kindOf(merged) === 'oneoff') merged.oneoff = { ...merged.oneoff, on: t.startsOn };
    const shaped = relocal(asQuestionnaire({ ...merged, currency: 'GBP', gbpMinor: undefined, gbpRateMinor: undefined }), null);
    // Priced in their currency from the start (carried from the engagement): the package's figure at today's rate,
    // rounded up, as the figure they see, which the coach can change at the fee.
    const theirs = feeInTheirs(t);
    let withCur = (t.currency || 'GBP') !== 'GBP' ? relocal({ ...shaped, currency: t.currency, localMode: theirs ? 'up' : t.localMode || 'up' }, rate) : shaped;
    if (theirs) withCur = { ...withCur, localMode: 'own' };
    // B143: the package picked is invoiced its own way, never kept on a per-session start's "after each session".
    if (t.carried) withCur = withCarriedShape({ ...withCur, carried: carriedForPackage(t.carried) });
    const k = kindOf(withCur);
    save(withCur, {
      personalNote: p.personal_note ? p.personal_note.replace(/\[name\]|\{name\}/gi, first) : undefined,
      agreementChange: { package_id: p.id, agreement_kind: k, ...(k === 'team' ? { kind: 'sponsor' } : {}) },
    });
  };

  const sendIt = async () => {
    const t = termsRef.current;
    const lines = checkTerms(t);
    // c27-agree (09:22 answer 4a) and B482 m (12:22): Sign and send stays live while the price of a session is missing;
    // pressing it opens the price box on the fee row with "Add the price of a session first." beside it and takes the
    // keyboard there (as Stripe's Send does), never a second line at the foot.
    if (lines[0] === SESSION_PRICE_MISSING && isPerSession(t)) {
      setPriceAsked(true);
      const box = document.querySelector('[data-part="check-fee"] input');
      if (box) { box.scrollIntoView?.({ block: 'center' }); box.focus({ preventScroll: true }); return; }
    }
    if (lines.length) { setProblem(lines[0]); return; }
    const over = stepProblem('check', t, ctx);
    if (over) { setProblem(over); return; }
    const kept = await d.save(t, { overrides, personalNote: note, fields: { send_as: sendAs }, now: true });
    if (kept === 'superseded') { setProblem(SUPERSEDED_MESSAGE); return; }
    const valid = Number(t.expiryDays) || 30;
    if (!saved) { navigate(`/coach/agreements/${agreement.id}/sign${sendAs === 'quote' ? `?as=quote&valid=${valid}` : ''}`); return; }
    setBusy(true);
    const answer2 = await send({ sendAs, validDays: valid, personalNote: note, signature: { saved } });
    setBusy(false);
    if (!answer2.ok) { setProblem(answer2.message); return; }
    // An agreement sent opens Sent (M28 version 6: Sign and send → "Sent to Sam"); a quote, or one waiting for the owner, the client's page.
    if (!answer2.waiting && sendAs !== 'quote') navigate(`/coach/agreements/${agreement.id}/sent`);
    else navigate(agreementHome(agreement, portal.leads));
    const who = kindOf(t) === 'team' ? 'the sponsor' : first;
    if (answer2.waiting) toast.show(`Signed. It goes to ${who} once your practice’s owner approves it.`);
    else if (sendAs === 'quote') toast.show(answer2.quoteNumber ? `Signed by you and sent to ${first} as quote ${quoteNumber(answer2.quoteNumber)}.` : `Signed by you and sent to ${first} as a quote.`);
    else toast.show(`Signed by you and sent to ${who}.`);
  };

  // The record saved from the check: the terms carried again from it (the zone, who pays, the currency and the price),
  // the agreement's organisation following who funds. Back on the check, or at the fee when the record no longer holds
  // a price.
  const recordSaved = ({ profile: person, engagement: row, org }) => {
    setRecordOpen(false);
    const before = termsRef.current;
    const e = row || engagement;
    const funder = e?.organisation_id ? (org?.id === e.organisation_id ? org : organisations.find((o) => o.id === e.organisation_id) || null) : null;
    const billingRow = funder ? rowsOf(portal.state, 'org_billing_profiles').find((r) => r.organisation_id === funder.id && r.coach_id === coach.id) || null : null;
    const cur = e?.currency || before.currency || 'GBP';
    let fresh = carryInto({ ...before, answered: true }, { engagement: e, profile: person, funder, billingRow, rate: rateOf(d.rates, cur).unitsPerGbp, keepStart: true });
    if (e && !e.organisation_id && before.funder === 'org') fresh = { ...fresh, organisationId: null, orgName: null, needsPO: false };
    const wasFunder = before.funder === 'org' ? before.organisationId || null : null;
    const orgNow = fresh.funder === 'org' ? fresh.organisationId || null : (agreement.organisation_id && agreement.organisation_id === wasFunder ? null : agreement.organisation_id || null);
    save(fresh, { agreementChange: { organisation_id: orgNow } });
    toast.saved({ message: `${possessive(first)} record is updated` });
    // B412: what the record's change made newly needed is asked, just that, then the check.
    const askedBefore = questionKeys(before, { forOrg });
    const added = questionKeys(fresh, { forOrg }).filter((k) => k !== 'check' && !askedBefore.includes(k));
    if (added.includes('fee')) go(added[0], { check: true, ask: added });
  };

  const words = questionWords(key, terms, ctx);
  const group = groupOf(key);
  // On a phone the label is the person and the group only ("Sam Carter · Included"), so it stays on one line (Tim's
  // walk of Stage B, item 9: a section label never wraps; M28 v6 lets it wrap at 390).
  const eyebrow = isPhone && group && !last
    ? `${party.name || first} · ${group}`
    : `${builderTitle({ version: draft.version, asQuote: sendAs === 'quote' })} for ${party.name || first}${group && !last ? ` · ${group}` : ''}`;
  const line = soFar(terms, key, keys, ctx);
  // A long first name would wrap the button's words (words never wrap inside a control): then it's "Sign and send".
  const sendLabel = sendAs === 'quote' ? 'Sign and send the quote' : sendWords({ kind: kindOf(terms), first });
  const nextLabel = last ? (sendLabel.length > 28 ? 'Sign and send' : sendLabel)
    : editPath ? (editPath.to === 'check' ? 'Save my edit' : 'Next') : 'Next';

  return (
    <div className="ab-q-page">
      <ToolFrame
        step={index + 1}
        steps={keys.length - 1}
        name={eyebrow}
        sub={line || '\u00a0'}
        question={words.question}
        hint={words.hint}
        onClose={close}
        closeLabel="Close and save the draft"
        onNext={last ? (busy ? () => {} : sendIt) : next}
        nextLabel={nextLabel}
        onBack={index > 0 || fromCheck ? () => {
          // Opened by Change on the check (P3): Back from the group's first question returns to the check, and within
          // the group it stays in Change's path. One step back in history where the step before was the builder's (Q1).
          if (fromCheck && ask.length) { const prev = ask[ask.indexOf(key) - 1]; if (prev) back(prev, { check: true, keepAsk: true }); else back('check'); return; }
          if (fromCheck) { const prev = keys[index - 1]; if (groupOf(prev) === groupOf(key)) back(prev, { check: true }); else back('check'); return; }
          back(keys[index - 1]);
        } : undefined}
        last={last}
        className="ab-q"
      >
        {notice && <p className="ab-hint ab-notice" role="status">{notice}</p>}
        <Question
          qkey={key} t={terms} set={set} save={save} soon={soon} next={next} ctx={ctx} todayKey={todayKey} pkgs={pkgs} choosePackage={choosePackage}
          agreement={agreement} organisations={organisations} ownOrg={ownOrg} portal={portal} rates={d.rates}
          problem={MONEY_KEYS.includes(key) ? problem : null} entry={entry} setEntry={(p) => { setEntry(p); setProblem(null); }}
        />
        {last && (
          <CheckScreen
            t={terms} keys={keys} ctx={ctx} go={go} agreement={agreement} standardsCount={clauseKeys(terms).length}
            wording={wordingLine(terms, { overrides, standards: d.standards, clientFirst: first })}
            note={note} setNote={(v) => { setNote(v); save(termsRef.current, { personalNote: v }); }}
            quoteOnly={Boolean(quoteLeadOf(portal.leads, agreement.profile_id))}
            sendAs={sendAs} setSendAs={(v) => { setSendAs(v); save(termsRef.current, { fields: { send_as: v } }); }} onTerms={(nt) => save(nt)}
            saved={saved} isOwner={isOwner} onPreview={async (as) => { await d.flush(); navigate(`/coach/agreements/${agreement.id}/preview${as === 'quote' ? '?as=quote' : ''}`); }}
            onClauses={async () => { await d.flush(); navigate(`/coach/agreements/${agreement.id}/clauses`); }}
            onRecord={profile ? () => setRecordOpen(true) : null} rates={d.rates} priceAsked={priceAsked}
          />
        )}
        {problem && !MONEY_KEYS.includes(key) && <MistakeLine>{problem}</MistakeLine>}
      </ToolFrame>
      {profile && (
        <AgreementRecord open={recordOpen} onClose={() => setRecordOpen(false)} profile={profile} engagement={engagement} currency={terms.currency || 'GBP'} onSaved={recordSaved} />
      )}
    </div>
  );
}
/**
 * A retainer's coaching sessions (SU, item 5; Claude, 8 Dec 04:25 answer 3): how many a month, picked, and how long,
 * with the engagement form's own length picker (30, 45, 60, 90 and 120 minutes, then Other in 15-minute steps; item 61),
 * so 90 and 120 are said as they are. A per-session agreement (SU) is booked when they like: only the length is asked.
 * Nothing typed. The length starts at the engagement's, else the package's, else 60.
 */
function RetainerSessions({ t, set }) {
  const per = isPerSession(t);
  const parts = retainerParts(t);
  const count = per ? null : parts.count;
  const minutes = per ? perSessionMinutes(t) : parts.minutes || Number(t.carried?.minutes) || 60;
  const lengthChoice = LENGTHS.includes(minutes) ? String(minutes) : 'other';
  const put = (c, m) => set('rsess', per ? perSessionLine(m) : retainerSessionsLine(c || '2', m));
  return (
    <>
      {!per && (
        <div data-field="retainer-count">
          <InlineChoice ariaLabel="How many coaching sessions a month?" options={RETAINER_COUNTS} value={count} form="rows" onChange={(v) => put(v, minutes)} />
        </div>
      )}
      <div className="ab-more" data-field="retainer-length">
        <InlineChoice {...(per ? { ariaLabel: 'How long are the sessions?' } : { label: 'How long are the sessions?' })} options={[...LENGTHS.map((m) => ({ value: String(m), label: `${m} min` })), { value: 'other', label: 'Other' }]}
          value={lengthChoice} onChange={(v) => put(count, v === 'other' ? (lengthChoice === 'other' ? minutes : 75) : Number(v))} />
        {lengthChoice === 'other' && (
          <Dropdown label="How long?" options={otherLengths(minutes).map((m) => ({ value: String(m), label: lengthWords(m) }))} value={String(minutes)} onChange={(v) => put(count, Number(v))} />
        )}
      </div>
    </>
  );
}
/** The questions answered in a money box: their mistake line sits straight under the box. */
const MONEY_KEYS = ['fee', 'rate', 'local'];

/** The practice's packages to start from (an associate reads the owner's; 065). */
function useStartPackages() {
  const { state } = useCoachPortal();
  return startPackages(rowsOf(state, 'pricing_packages'));
}

/** A one-tap choice (M28 version 6's .choices.stack): full-width answer rows, a grey line under each where it adds something. */
function Choose({ label, options, value, onPick, soon, still = false }) {
  return (
    <InlineChoice
      ariaLabel={label}
      options={options}
      value={value}
      form="rows"
      onChange={onPick}
      onChoose={still ? undefined : soon}
    />
  );
}

/** One question's answers, by its key. */
function Question({ qkey, t, set, save, soon, next, ctx, todayKey, pkgs, choosePackage, agreement, organisations, ownOrg, portal, rates, problem = null, entry = null, setEntry = () => {} }) {
  const k = kindOf(t);
  const c = t.currency || 'GBP';
  const first = ctx.first;
  const words = questionWords(qkey, t, ctx).question;
  const pick = (key2) => (v) => set(key2, v);
  switch (qkey) {
    case 'payer': return (
      <Choose label={words} soon={soon} value={selfFunded(t) ? 'self' : 'org'} onPick={(v) => set('payer', v)} options={[
        { value: 'self', label: `${first}, personally` },
        { value: 'org', label: ownOrg ? ownOrg.name : `${possessive(first)} organisation`, hint: ownOrg ? `${possessive(first)} organisation` : undefined },
      ]} />
    );
    case 'org': return <OrgQuestion t={t} set={set} save={save} soon={soon} organisations={organisations} ownOrg={ownOrg} portal={portal} label={words} />;
    case 'sponsor': return <SponsorQuestion t={t} save={save} next={next} />;
    case 'po': return <PoQuestion t={t} set={set} save={save} soon={soon} next={next} label={words} />;
    case 'invoices': return (
      <TextField label="Their invoices email" type="email" value={t.team?.invoicesEmail || ''} maxLength={320} autoComplete="off"
        onChange={(e) => save({ ...t, team: { ...(t.team || {}), invoicesEmail: e.target.value } })}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }} />
    );
    case 'people': return <PeopleQuestion t={t} save={save} portal={portal} agreement={agreement} />;
    case 'offer': {
      const options = pkgs.filter((p) => (k === 'team' || ctx.forOrg ? true : p.agreement_kind !== 'team')).map((p) => {
        const pt = asQuestionnaire(packageTerms(p));
        const price = mainPrice(pt);
        return {
          value: p.id, label: p.name, hint: offerLine(pt) || undefined,
          note: price ? (['sessions', 'retainer'].includes(kindOf(pt)) ? rateText(price, 'month', pt.currency || 'GBP') : kindOf(pt) === 'hours' && pt.hours?.rateMinor ? rateText(pt.hours.rateMinor, 'hour', 'GBP') : moneyText(price, pt.currency || 'GBP')) : undefined,
        };
      });
      options.push({ value: 'blank', label: 'Something different', hint: 'Start with a blank agreement' });
      return <Choose label={words} soon={soon} value={agreement.package_id || 'blank'} onPick={choosePackage} options={options} />;
    }
    case 'work': return k === 'hours'
      ? <TextBox label="What’s being built?" value={t.hours?.work || ''} maxLength={1000} onChange={(v) => save({ ...t, hours: { ...(t.hours || {}), work: v } })} />
      : <TextField label="What is the work?" value={t.work || ''} maxLength={300} onChange={(e) => save({ ...t, work: e.target.value, coaching: t.coaching || '' })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }} />;
    case 'start': case 'on': return <DateQuestion day={qkey === 'on' ? t.oneoff?.on : t.startsOn} todayKey={todayKey} onPick={pick(qkey)} label={qkey === 'on' ? 'On' : 'Starting'} />;
    case 'mom': return (
      <Choose label={words} soon={soon} value={momentumWeeks(t.rhythm) ? 'yes' : 'no'} onPick={(v) => set('mom', v === 'yes')} options={[
        { value: 'yes', label: 'Yes, weekly to begin with', hint: 'Builds momentum in the first weeks' },
        { value: 'no', label: 'No, the same rhythm throughout' },
      ]} />
    );
    case 'mlen': return (
      <Choose label={words} soon={soon} value={String(momentumWeeks(t.rhythm))} onPick={(v) => set('mlen', Number(v))}
        options={MOMENTUM_CHOICES.map((n) => ({ value: String(n), label: `${n} weeks`, hint: `${n} weekly sessions` }))} />
    );
    case 'often': return <Choose label={words} soon={soon} value={afterRhythm(t.rhythm)} onPick={pick('often')} options={OFTEN_CHOICES} />;
    case 'term': {
      const rows = termRows(t, todayKey);
      return (
        <>
          <Choose label={words} soon={soon} value={String(t.months || 6)} onPick={(v) => set('term', Number(v))}
            options={TERM_CHOICES.map((n) => ({ value: String(n), label: `${n} months` }))} />
          <div className="ab-answers">
            <Answer label="That’s" value={rows.count} note={rows.countNote} />
            {rows.end && <Answer label="Ending" value={rows.end} />}
          </div>
          {/* B310: the length decides the end; sessions that don't fill it are said here and on the check. */}
          {termFit(t) && <Hint>{termFit(t).words}</Hint>}
        </>
      );
    }
    case 'len': return <Choose label={words} soon={soon} value={lengthOf(t)} onPick={pick('len')} options={LENGTH_CHOICES} />;
    case 'where': return <Choose label={words} soon={soon} value={t.place || 'zoom'} onPick={pick('where')} options={k === 'oneoff' ? WHERE_CHOICES.slice(0, 2) : WHERE_CHOICES} />;
    case 'oplace': return <Choose label={words} soon={soon} value={t.oneoff?.place || 'zoom'} onPick={pick('oplace')} options={WHERE_CHOICES.slice(0, 2)} />;
    case 'tz': return <PlaceQuestion t={t} set={set} first={first} />;
    case 'rsess': return <RetainerSessions t={t} set={set} />;
    case 'tsess': return <Choose label={words} soon={soon} value={t.team?.sessions || TEAM_SESSIONS[0].value} onPick={pick('tsess')} options={TEAM_SESSIONS.map((s) => ({ value: s.value, label: s.value }))} />;
    case 'fee': {
      const rows = feeRows(t);
      const theirs = feeInTheirs(t);
      return (
        <>
          <MoneyBox label={words} value={theirs ? mainPrice(t) : t.gbpMinor} currency={theirs ? c : 'GBP'} words={theirs ? currencyWords(c) : 'pounds'} onEnter={next} problem={problem} onProblem={setEntry}
            onChange={(v) => {
              // More than one agreement can hold is never kept (061's limit): the line says the most, on Next.
              const over = v > 0 && !totalFits(answer(t, 'fee', v, ctx)) ? stepProblem('fee', answer(t, 'fee', v, ctx), ctx) : null;
              if (over) { setEntry(over); return; }
              setEntry(null);
              set('fee', v);
            }} />
          {rows && (theirs ? mainPrice(t) : Number(t.gbpMinor)) > 0 && !entry && <div className="ab-answers"><Answer label="In all" value={rows.total} note={rows.note} /></div>}
        </>
      );
    }
    case 'rate': return <MoneyBox label={words} value={feeInTheirs(t) ? t.hours?.rateMinor : t.gbpRateMinor ?? t.hours?.rateMinor} currency={feeInTheirs(t) ? c : 'GBP'} words={feeInTheirs(t) ? currencyWords(c) : 'pounds'} onChange={(v) => set('rate', v)} onEnter={next} problem={problem} onProblem={setEntry} />;
    case 'cur': return <CurrencyQuestion t={t} save={save} ctx={ctx} rates={rates} />;
    case 'local': return <LocalQuestion t={t} set={set} save={save} soon={soon} rate={ctx.rate} label={words} problem={problem} setEntry={setEntry} ctx={ctx} />;
    case 'settle': return <Choose label={words} soon={soon} value={settleOf(t)} onPick={pick('settle')} options={settleChoices(t, { first, orgName: t.orgName })} />;
    case 'disc': return <DiscountQuestion t={t} set={set} save={save} soon={soon} label={words} />;
    case 'extras': return <ExtrasQuestion t={t} save={save} first={first} />;
    case 'notice': return (
      <Choose label={words} soon={soon} value={String(t.noticeHours ?? 24)} onPick={(v) => set('notice', Number(v))}
        options={[...new Set([...NOTICE_CHOICES, Number(t.noticeHours ?? 24)])].map((n) => ({ value: String(n), label: `${n} hours` }))} />
    );
    case 'after': {
      const n = Number(t.months) || 6;
      return (
        <Choose label={words} soon={soon} value={t.after || 'offer'} onPick={pick('after')} options={[
          { value: 'offer', label: `You offer the next ${termWords(n)}`, hint: 'A month before the end, Needs you reminds you' },
          { value: 'renew', label: `It renews for ${termWords(n)}`, hint: 'Unless either of you says so 30 days before' },
          { value: 'end', label: 'It simply ends' },
        ]} />
      );
    }
    // Ongoing (cycle 8, 14:22 §2): the minimum term, picked, None first and chosen to start.
    case 'minterm': return (
      <Choose label={words} soon={soon} value={String(minMonths(t))} onPick={(v) => set('minterm', Number(v))}
        options={MIN_TERMS.map((n) => ({ value: String(n), label: minTermWords(n) }))} />
    );
    case 'owner': return (
      <Choose label={words} soon={soon} value={t.hours?.owner || 'client'} onPick={pick('owner')} options={[
        { value: 'client', label: `${first}, once it’s settled` }, { value: 'coach', label: `You, licensed to ${first}` },
      ]} />
    );
    default: return null;
  }
}

function OrgQuestion({ t, save, soon, organisations, ownOrg, portal, label }) {
  const profiles = rowsOf(portal.state, 'org_billing_profiles');
  const list = [...(ownOrg ? [ownOrg] : []), ...organisations.filter((o) => o.id !== ownOrg?.id && !o.archived)].slice(0, 12);
  const isNew = t.organisationId === null && Boolean(t.orgName) && !list.some((o) => o.name === t.orgName);
  const [fresh, setFresh] = useState(isNew);
  const choose = (v) => {
    if (v === 'new') { setFresh(true); save({ ...t, organisationId: null, orgName: '', fundedBy: null }); return; }
    setFresh(false);
    const o = list.find((x) => x.id === v);
    const prof = profiles.find((p) => p.organisation_id === v) || null;
    save({ ...t, organisationId: o.id, orgName: o.name, fundedBy: o.name, invoicesEmail: prof?.invoices_email || o.billing_email || t.invoicesEmail || '', needsPO: prof ? Boolean(prof.needs_po) : t.needsPO });
    soon();
  };
  const value = fresh ? 'new' : t.organisationId || list.find((o) => o.name === t.orgName)?.id || null;
  return (
    <>
      <Choose label={label} still value={value} onPick={choose} options={[
        ...list.map((o) => {
          const prof = profiles.find((p) => p.organisation_id === o.id);
          const to = prof?.invoices_email || o.billing_email;
          return { value: o.id, label: o.name, hint: to ? <>Invoices to <span className="ds-address">{to}</span></> : undefined };
        }),
        { value: 'new', label: 'A new organisation', hint: 'Add their details next' },
      ]} />
      {fresh && (
        <div className="ab-more">
          <TextField label="What’s the organisation called?" value={t.orgName || ''} maxLength={160} onChange={(e) => save({ ...t, orgName: e.target.value, fundedBy: e.target.value || null })} />
          <TextField label="Where do their invoices go?" type="email" value={t.invoicesEmail || ''} maxLength={320} onChange={(e) => save({ ...t, invoicesEmail: e.target.value })} />
        </div>
      )}
    </>
  );
}

function SponsorQuestion({ t, save, next }) {
  const team = kindOf(t) === 'team';
  const s = (team ? t.team?.sponsor : t.sponsor) || {};
  const put = (part) => (team ? save({ ...t, team: { ...(t.team || {}), sponsor: { ...s, ...part } } }) : save({ ...t, sponsor: { ...s, ...part } }));
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
  return (
    <div className="ab-more">
      <TextField label="Their name" value={s.name || ''} maxLength={120} autoComplete="off" onChange={(e) => put({ name: e.target.value })} onKeyDown={enter} />
      <TextField label="Their role" value={s.role || ''} maxLength={120} autoComplete="off" onChange={(e) => put({ role: e.target.value })} onKeyDown={enter} />
      {team && <TextField label="Their email" type="email" value={s.email || ''} maxLength={320} autoComplete="off" onChange={(e) => put({ email: e.target.value })} onKeyDown={enter} />}
    </div>
  );
}

function PoQuestion({ t, set, save, soon, next, label }) {
  const value = poOf(t);
  return (
    <>
      <Choose label={label} still value={value} onPick={(v) => { set('po', v); if (v !== 'yes') soon(); }} options={[
        { value: 'yes', label: 'Yes, and I have the number' },
        { value: 'later', label: 'Yes, it will come later', hint: 'Invoices wait until it’s in' },
        { value: 'no', label: 'No' },
      ]} />
      {value === 'yes' && (
        <div className="ab-more">
          <TextField label="What’s the purchase order number?" value={t.poNumber || ''} maxLength={80} autoComplete="off"
            onChange={(e) => save({ ...t, poNumber: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }} />
        </div>
      )}
    </>
  );
}

function PeopleQuestion({ t, save, portal, agreement }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const toast = useToast();
  const people = t.team?.people || [];
  const theirs = (portal.clients || []).filter((p) => agreement.organisation_id && p.organisation_id === agreement.organisation_id && !people.some((x) => x.profileId === p.id));
  const put = (list) => save({ ...t, team: { ...(t.team || {}), people: list } });
  const add = (name) => {
    const known = theirs.find((p) => p.name.toLowerCase() === name.toLowerCase());
    put([...people, { name: known ? known.name : name, email: known ? known.email || '' : email.trim().toLowerCase(), profileId: known?.id || null }]);
    setEmail('');
  };
  const remove = (i) => {
    const before = t;
    put(people.filter((_, j) => j !== i));
    toast.saved({ message: `${people[i].name} removed`, long: true, onUndo: () => save(before) });
  };
  return (
    <Card label="The people" add={<AddLink label="Add a person" expanded={open} onClick={() => setOpen(true)} />}
      quickAdd={<QuickAdd open={open} onClose={() => setOpen(false)} onAdd={add} stayOpen placeholder="Their full name" label="Add person"
        more={(name) => (theirs.some((p) => p.name.toLowerCase() === name.toLowerCase()) ? null
          : <TextField label="Their email" type="email" value={email} maxLength={320} onChange={(e) => setEmail(e.target.value)} />)} />}>
      <Rows>
        {people.map((p, i) => (
          <Row key={`${p.name}-${p.email}`} name={p.name} sub={p.email || undefined}
            value={<button type="button" className="ds-more ds-more--bare ds-more--small" aria-label={`Remove ${p.name}`} onClick={() => remove(i)}>Remove</button>} />
        ))}
      </Rows>
      {people.length === 0 && <p className="ab-hint">No one yet. Add each person, with their email.</p>}
    </Card>
  );
}

/** "When would you like to start?": the full month grid, any day from today (rule 17). */
function DateQuestion({ day, todayKey, onPick, label }) {
  const [month, setMonth] = useState((day || todayKey).slice(0, 7));
  const shift = (n) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  return (
    <>
      <div className="ab-datepick">
        <CalendarBar compact title={monthTitle(`${month}-01`)} onPrev={() => shift(-1)} onNext={() => shift(1)} />
        <MonthGrid picker month={`${month}-01`} today={todayKey} selected={day} onSelect={onPick} available={(k) => k >= todayKey} label={monthTitle(`${month}-01`)} />
      </div>
      {day && <div className="ab-answers"><Answer label={label} value={longDay(day, todayKey)} /></div>}
    </>
  );
}
const longDay = (key, todayKey = null) => {
  const [y, m, d] = key.split('-').map(Number);
  const w = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  // This year's day without its year (writing rule 28; M28's "Mon 4 Jan 2027" is next year's).
  return todayKey && String(todayKey).slice(0, 4) === String(y) ? `${w} ${d} ${mon}` : `${w} ${d} ${mon} ${y}`;
};

function PlaceQuestion({ t, set, first }) {
  const [now] = useState(() => new Date());
  return (
    <>
      {/* Follow-up 16: the one time zone search, any city, state, country or zone in the world. */}
      <ZoneSearch label="City or country" placeholder="City, state, country or time zone" zone={t.clientZone || null} place={t.basedIn || null} readerZone={shownZone() || deviceZone()} onChange={(h) => set('tz', { zone: h.zone, label: h.place })} />
      {t.clientZone && <div className="ab-answers"><Answer label="Time zone" value={t.basedIn || t.clientZone} note={placeLine(t.clientZone, now)} /></div>}
      {!t.clientZone && <Hint>Until you choose, session times show in your own time.</Hint>}
    </>
  );
}

function CurrencyQuestion({ t, save, ctx, rates }) {
  const c = t.currency || 'GBP';
  const [problem, setProblem] = useState(null);
  // B148 (NEXT.md 8 Dec 19:24 §5): a missing rate never blocks. The newest kept rate is used with its day; with none,
  // the coach types the rate, and where it came from is kept with the version (rateSource). A currency is still chosen
  // with its own rate (F4): a rate typed for another currency is never carried into it.
  const r = rateOf(rates, c, typedRate(t));
  const [typing, setTyping] = useState(t.fxTyped ? String(t.fxTyped) : '');
  const pick = (code) => {
    setProblem(null);
    setTyping('');
    const units = rateOf(rates, code).unitsPerGbp;
    save(answer({ ...t, fxTyped: null, fxTypedOn: null }, 'cur', code, { ...ctx, rate: units }));
  };
  const keepTyped = () => {
    const raw = typing.trim();
    if (!raw) { setProblem(null); return; }
    const n = Number(raw.replace(/[^\d.]/g, ''));
    if (!(n > 0 && n < 100000)) { setProblem('Type the rate as a number, such as 1.27.'); return; }
    setProblem(null);
    save(answer({ ...t, fxTyped: n, fxTypedOn: ctx.today || null }, 'cur', c, { ...ctx, rate: n }));
  };
  const notice = rateNotice(r, c);
  const sym = (CURRENCY[c]?.symbol || `${c} `).trim();
  return (
    <>
      <FindBox
        label="Currency or country" placeholder="Currency or country" value={currencyName(c).split(',')[0]}
        find={(q) => findCurrencies(q).map((x) => ({ key: x.code, label: x.label, line: x.symbol, code: x.code }))}
        onPick={(h) => pick(h.code)}
        empty="No currency found. An agreement can be in pounds, euros, US, Canadian, Australian, New Zealand, Singapore or Hong Kong dollars, Swiss francs, UAE dirhams, Swedish, Norwegian or Danish kroner, South African rand or Japanese yen."
      />
      <div className="ab-answers"><Answer label="Currency" value={currencyName(c)} note={c === 'GBP' ? '' : 'You choose the figure they see next'} /></div>
      {notice && <p className="ab-hint" data-line="rate-notice">{notice}</p>}
      {c !== 'GBP' && (r.source !== 'saved' || r.stale) && (
        <div className="ab-rate-typed" data-field="typed-rate">
          <TextField label={`How many ${sym} to £1?`} inputMode="decimal" value={typing} placeholder="Such as 1.27" autoComplete="off"
            onChange={(e) => { setTyping(e.target.value); setProblem(null); }} onBlur={keepTyped}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keepTyped(); } }} />
        </div>
      )}
      {problem && <MistakeLine>{problem}</MistakeLine>}
    </>
  );
}

function LocalQuestion({ t, set, save, soon, rate, label, problem = null, setEntry = () => {}, ctx = {} }) {
  const c = t.currency || 'GBP';
  const options = localChoices(t, rate, { per: perWords(t) });
  const [own, setOwn] = useState(t.localMode === 'own');
  const value = own ? 'own' : t.localMode || 'up';
  const warn = underWarning(mainPrice(t), c, rate, t.gbpMinor);
  return (
    <>
      <Choose label={label} still value={value} options={options.map(({ value: v, label: l, hint }) => ({ value: v, label: l, hint }))}
        onPick={(v) => {
          if (v === 'own') { setOwn(true); save({ ...t, localMode: 'own' }); return; }
          setOwn(false);
          set('local', { mode: v });
          soon();
        }} />
      {own && (
        <div className="ab-more">
          <MoneyBox label="Your own figure" value={mainPrice(t)} currency={c} autoFocus problem={problem} onProblem={setEntry} words={currencyWords(c)}
            onChange={(v) => {
              const next = answer(t, 'local', { mode: 'own', minor: v }, ctx);
              if (v > 0 && !totalFits(next)) { setEntry(stepProblem('local', next, ctx)); return; }
              setEntry(null);
              set('local', { mode: 'own', minor: v });
            }} />
          {rate > 0 && mainPrice(t) > 0 && <Hint>{`About ${moneyText(gbpValue(mainPrice(t), c, rate), 'GBP')} at today’s rate.`}</Hint>}
        </div>
      )}
      {warn && <p className="ab-warn" role="status">{warn}</p>}
    </>
  );
}

function DiscountQuestion({ t, set, save, soon, label }) {
  const value = discountOf(t);
  const [other, setOther] = useState(value === 'other');
  const [form, setForm] = useState({ type: 'reduced', amount: '' });
  const [problem, setProblem] = useState(null);
  const c = t.currency || 'GBP';
  const add = () => {
    const { terms: next, problem: p } = addDiscount({ ...t, discounts: [] }, form);
    if (p) { setProblem(p); return; }
    save(next);
    setProblem(null);
  };
  return (
    <>
      <Choose label={label} still value={other ? 'other' : value} onPick={(v) => {
        if (v === 'other') { setOther(true); return; }
        setOther(false);
        set('disc', v);
        soon();
      }} options={[
        // SU (Claude, 8 Dec 04:25 answer 3): Tim's standard is 5% off for settling up front (upfront.js); the builder's
        // own "Returning client, 10% off" was the one 10% figure, offered on top of it, so it went. A discount of any
        // size is still Something else.
        { value: 'none', label: 'No discount' },
        { value: 'other', label: 'Something else' },
      ]} />
      {other && (
        <div className="ab-more">
          <InlineChoice label="What kind?" options={[{ value: 'reduced', label: `${c === 'GBP' ? '£' : CURRENCY[c]?.symbol.trim()} off` }, { value: 'returning', label: '% off' }]} value={form.type} onChange={(v) => setForm({ ...form, type: v })} form="pills" />
          <TextField label={form.type === 'reduced' ? `How much off, in ${c === 'GBP' ? 'pounds' : c}?` : 'How much off, as a %?'} inputMode="decimal" value={form.amount}
            onChange={(e) => { setForm({ ...form, amount: e.target.value }); setProblem(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          {problem && <MistakeLine>{problem}</MistakeLine>}
          <div className="ab-acts"><Button variant="outline" onClick={add}>Use this discount</Button></div>
          {value === 'other' && <Hint>{`Now: ${(t.discounts || []).map((x) => (x.type === 'returning' ? `${x.percent}% off` : `${moneyText(x.amountMinor, c)} off`)).join(', ')}.`}</Hint>}
        </div>
      )}
    </>
  );
}

/** A switch on a control row (M28's .ctlrow with .sw-t): the name and its line on the left, the 52 × 32 switch right. */
function SwitchLine({ name, sub, checked, onChange }) {
  return (
    <ControlRow name={name} sub={sub}>
      <button type="button" role="switch" className="ds-switch" aria-checked={Boolean(checked)} aria-label={name} onClick={() => onChange(!checked)} />
    </ControlRow>
  );
}

function ExtrasQuestion({ t, save, first }) {
  return (
    <Card className="ab-extras">
      <SwitchLine name="Ad hoc support between sessions" sub="By email and WhatsApp, whenever something comes up" checked={t.adhoc !== false} onChange={(v) => save({ ...t, adhoc: v })} />
      <SwitchLine name="The Clarity Portal" sub={`${possessive(first)} personal performance platform, for the length of the coaching`} checked={t.portal !== false} onChange={(v) => save({ ...t, portal: v })} />
      {t.portal !== false && (
        <ControlRow name="Level of access" className="ab-lvl">
          <InlineChoice ariaLabel="Level of access" form="pills" options={[{ value: 'Individual', label: planName('individual') }, { value: 'Executive', label: planName('executive') }]} value={t.level || 'Executive'} onChange={(v) => save({ ...t, level: v })} />
        </ControlRow>
      )}
      <SwitchLine name="Strategic Alignment Health Check" sub="For a team, at the start and the end" checked={Boolean(t.healthCheck)} onChange={(v) => save({ ...t, healthCheck: v })} />
      <SwitchLine name="Visit or workshop days" sub={t.visitDays?.n ? `${t.visitDays.n} days at ${rateText(t.visitDays.rateMinor || 0, 'day', t.currency || 'GBP')}, in person with ${possessive(first)} team` : `In person with ${possessive(first)} team, priced per day`}
        checked={Boolean(t.visitDays?.n)} onChange={(v) => save({ ...t, visitDays: v ? { n: 2, rateMinor: 250000 } : null })} />
    </Card>
  );
}

/**
 * The quote's own choices (M29, Tim, 30 Nov 14:13), shown when it goes as a quote: let the client choose between up to
 * three options (this agreement's, recommended, and up to two more, each its months, coaching sessions and price),
 * the return on investment in the coach's own words, and one client's words. Each is off until the coach switches it on.
 */
function QuoteCard({ t, onTerms, first }) {
  const q = t.quote || {};
  const opts = Array.isArray(q.options) ? q.options : [];
  const set = (patch) => onTerms({ ...t, quote: { ...q, ...patch } });
  const setOpt = (key, patch) => set({ options: opts.map((o) => (o.key === key ? { ...o, ...patch } : o)) });
  const nextKey = OPTION_KEYS.find((k) => !opts.some((o) => o.key === k));
  const blank = (key) => ({ key, months: 3, sessions: 6, totalMinor: 0 });
  const sessionsKind = kindOf(t) === 'sessions';
  return (
    <Card label="The quote" className="ab-quote">
      {sessionsKind && (
        <SwitchLine name={`Let ${first} choose an option`} sub="Up to three, with this one recommended" checked={Boolean(q.choose)}
          onChange={(v) => set({ choose: v, options: v && !opts.length ? [blank('b')] : opts })} />
      )}
      {sessionsKind && q.choose && opts.map((o, i) => (
        <div key={o.key} className="ab-qopt" role="group" aria-labelledby={`ab-qopt-${o.key}`}>
          <p className="ds-label ab-qopt-head" id={`ab-qopt-${o.key}`}>{`Option ${i + 2}`}</p>
          <InlineChoice label="How many months?" options={[3, 6, 12].map((m) => ({ value: m, label: `${m} months` }))} value={Number(o.months) || 3}
            onChange={(m) => setOpt(o.key, { months: Number(m) })} form="pills" />
          <TextField label="How many coaching sessions?" inputMode="numeric" value={o.sessions ? String(o.sessions) : ''}
            onChange={(e) => setOpt(o.key, { sessions: Math.max(0, Math.min(200, parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)) })} />
          <p className="ab-qopt-label" aria-hidden="true">Its price in all</p>
          <MoneyBox label="Its price in all" value={o.totalMinor} currency={t.currency || 'GBP'} onChange={(minor) => setOpt(o.key, { totalMinor: minor })} />
          {!optionsOf(t).some((x) => x.key === o.key) && <Hint>It shows on the quote once it has its coaching sessions and its price, and differs from this agreement’s own.</Hint>}
          <div className="ab-acts"><button type="button" className="ds-link ab-qopt-link" onClick={() => set({ options: opts.filter((x) => x.key !== o.key) })}>Remove this option</button></div>
        </div>
      ))}
      {sessionsKind && q.choose && nextKey && opts.length < OPTION_KEYS.length && (
        <div className="ab-acts"><button type="button" className="ds-link ab-qopt-link" onClick={() => set({ options: [...opts, blank(nextKey)] })}>Add another option</button></div>
      )}
      <SwitchLine name="Show the return on investment" sub="In your own words, for an organisation or a CEO" checked={Boolean(q.roi?.on)}
        onChange={(v) => set({ roi: { ...(q.roi || {}), on: v } })} />
      {q.roi?.on && <TextBox label="The return on investment" value={q.roi?.text || ''} maxLength={1200} onChange={(v) => set({ roi: { ...q.roi, text: v } })} />}
      <SwitchLine name="Add a client’s words" sub="One quote from a client you’ve coached" checked={Boolean(q.clientQuote?.on)}
        onChange={(v) => set({ clientQuote: { ...(q.clientQuote || {}), on: v } })} />
      {q.clientQuote?.on && (
        <>
          <TextBox label="What they said" value={q.clientQuote?.text || ''} maxLength={600} onChange={(v) => set({ clientQuote: { ...q.clientQuote, text: v } })} />
          <TextField label="Who said it" value={q.clientQuote?.by || ''} maxLength={120} onChange={(e) => set({ clientQuote: { ...q.clientQuote, by: e.target.value } })} />
        </>
      )}
    </Card>
  );
}

/**
 * B279 (cycle 27; NEXT.md 9 Dec 16:22): the rate, in the check's money row. With no kept rate for the currency the row
 * offers "Type today's rate" in place (the currency question is skipped when the records say the currency, so the check
 * can't send the coach there), and the send is never blocked (B148). A typed rate is said with where it came from,
 * "Typed by you, Wed 9 Dec", kept in the version's terms (fxTypedOn, fxSource), with Edit to type it again.
 */
function CheckRate({ t, rates, ctx, onTerms }) {
  const c = t.currency || 'GBP';
  const r = rateOf(rates, c, typedRate(t));
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(t.fxTyped ? String(t.fxTyped) : '');
  const [problem, setProblem] = useState(null);
  if (c === 'GBP' || !onTerms || (r.source !== null && r.source !== 'typed')) return null;
  // B375 (NEXT.md 10 Dec 02:22 answer 12): while today's rates are on their way the check shows only the client's
  // currency, with no line; once the ask has failed (not just slow), one grey line says so.
  const failed = rates == null && ratesDidFail();
  if (rates == null && !failed && r.source !== 'typed') return null;
  const sym = (CURRENCY[c]?.symbol || `${c} `).trim();
  const keep = () => {
    const raw = typing.trim();
    if (!raw) { setProblem('Type the rate as a number, such as 1.27.'); return; }
    const n = Number(raw.replace(/[^\d.]/g, ''));
    if (!(n > 0 && n < 100000)) { setProblem('Type the rate as a number, such as 1.27.'); return; }
    setProblem(null);
    setOpen(false);
    onTerms(answer({ ...t, fxTyped: n, fxTypedOn: ctx.today || null }, 'cur', c, { ...ctx, rate: n }));
  };
  if (open) {
    return (
      <span className="ab-check-rate" data-part="check-rate">
        <TextField label={`How many ${sym} to £1 today?`} inputMode="decimal" value={typing} placeholder="Such as 1.27" autoComplete="off" autoFocus
          onChange={(e) => { setTyping(e.target.value); setProblem(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keep(); } if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } }} />
        {problem && <MistakeLine>{problem}</MistakeLine>}
        <span className="ab-check-rate-do"><Button onClick={keep}>Keep this rate</Button></span>
      </span>
    );
  }
  if (r.source === 'typed') {
    return (
      <span className="ab-check-rate" data-part="check-rate">
        {`${rateWords(r.unitsPerGbp, c)}. ${rateSourceWords(r, { today: ctx.today })}.`}{' '}
        <button type="button" className="ds-link ab-change" data-action="edit-rate" aria-label="Edit the rate" onClick={() => setOpen(true)}>Edit the rate</button>
      </span>
    );
  }
  return (
    <span className="ab-check-rate" data-part="check-rate" data-line={failed ? 'rate-failed' : undefined}>
      {failed ? POUND_FIGURE_NOT_AVAILABLE : 'Today’s rate isn’t available for this currency.'}{' '}
      <button type="button" className="ds-link ab-change" data-action="type-rate" onClick={() => setOpen(true)}>Type today’s rate</button>
    </span>
  );
}

/** B375's one grey line on the check when today's rates couldn't be read (NEXT.md 10 Dec 02:22 answer 12). */
const POUND_FIGURE_NOT_AVAILABLE = 'The pound figure isn’t available right now.';

const NOTE_MAX = 1000;

/** "Does this read right?": the plain sentences with Edit (never Change: NEXT.md 8 Dec 04:25 and 08:35), the standard terms, the note, and how it goes. */
function CheckScreen({ t, keys, ctx, go, standardsCount, wording, note, setNote, quoteOnly = false, sendAs, setSendAs, onTerms, isOwner, onPreview, onClauses, onRecord, rates = null, priceAsked = false }) {
  const lines = checkLines(t, { first: ctx.first, coachFirst: ctx.coachFirst === 'you' ? 'you' : ctx.coachFirst, keys, today: ctx.today });
  const canQuote = selfFunded(t) && kindOf(t) !== 'team';
  const record = recordLines(t, ctx.first);
  const [feeOpen, setFeeOpen] = useState(false);
  return (
    <>
      <Card className="ab-check">
        <Rows>
          {/* Where they are, who pays and the currency, kept once on the client's record (NEXT.md 8 Dec 00:35, answer 1):
              Edit opens them in a sheet over the check, and saving changes the record. */}
          {record && onRecord && (
            <Row key="record" name={record.name} sub={record.sub} data-part="record"
              value={<button type="button" className="ds-link ab-change" data-action="edit-record" aria-label={`Edit where ${ctx.first} is and who pays`} onClick={onRecord}>Edit</button>} />
          )}
          {lines.map((l) => (l.key === 'fee' && onTerms && (l.missing || feeOpen) ? (
            // c27-agree (NEXT.md 10 Dec 09:22 answer 4a; in-place editing, 8 Dec): with no price of a session the fee row
            // says "Add the price of a session." with the price box open right there; it stays open while it's typed in.
            <div key={l.key} className="ds-row ab-check-fee" data-part="check-fee" data-missing={l.missing || undefined}>
              {/* B482 m: once Sign and send was pressed without it, the one line is the coral one beside the box. */}
              {!(l.missing && priceAsked) && <p className="ab-check-fee-line">{l.missing ? l.text : feeLine(t, ctx.first, { today: ctx.today })}</p>}
              <MoneyBox label="Price of a session" value={feeInTheirs(t) ? mainPrice(t) : t.gbpMinor} currency={feeInTheirs(t) ? (t.currency || 'GBP') : 'GBP'} words={feeInTheirs(t) ? currencyWords(t.currency || 'GBP') : 'pounds'}
                onEnter={() => setFeeOpen(false)}
                onChange={(v) => { setFeeOpen(true); onTerms(answer(t, 'fee', v, ctx)); }} />
              {l.missing && priceAsked && <MistakeLine>{SESSION_PRICE_FIRST}</MistakeLine>}
            </div>
          ) : (
            <Row key={l.key} name={l.text} sub={l.key === 'fee' ? <CheckRate t={t} rates={rates} ctx={ctx} onTerms={onTerms} /> : undefined}
              value={<button type="button" className="ds-link ab-change" aria-label={`Edit ${l.key === 'what' ? 'what you’re offering' : l.key === 'who' ? 'who' : l.key === 'when' ? 'when' : l.key === 'fee' ? 'the fee' : l.key === 'also' ? 'what’s included' : l.key === 'fit' ? 'how often you meet' : l.key === 'invoicing' ? 'how it’s invoiced' : 'the terms'}`} onClick={() => (l.edit === 'record' && onRecord ? onRecord() : go(l.edit === 'record' ? firstOfGroup(keys, 'Money') : l.edit || firstOfGroup(keys, 'What'), { check: true, ask: l.only ? [l.edit] : null }))}>Edit</button>} />
          )))}
          {/* Run 3's differences from the standard: an edited clause shows here (the rest is in the sentences above). */}
          <Row name={`Your standard terms, ${standardsCount} clauses`} sub={wording && wording !== 'No changes' ? wording : undefined} onClick={onClauses} value={<Chevron direction="right" />} label={`Your standard terms, ${standardsCount} clauses. Edit any one for ${ctx.first}.`} />
        </Rows>
      </Card>
      <div className="ab-check-note">
        <TextBox label={`A note to ${kindOf(t) === 'team' ? 'the sponsor' : ctx.first}`} value={note} maxLength={NOTE_MAX} onChange={setNote} />
        {/* The note's limit shows before it is reached (P2), never a silent cut. */}
        {note.length >= NOTE_MAX - 200 && (
          <p className="ab-hint ab-note-count" role="status" aria-live="polite">
            {note.length >= NOTE_MAX ? `That’s the most a note can hold, ${NOTE_MAX.toLocaleString('en-GB')} characters.` : `${(NOTE_MAX - note.length).toLocaleString('en-GB')} characters left.`}
          </p>
        )}
      </div>
      {/* Two answers that don't fit a 360px phone side by side as a switch (F5): answer boxes, a row on a laptop and one
          per line on a phone or at large text, so neither is ever cut. */}
      {/* B44: a lead's quote goes as a quote (the lead isn't a client yet), so there's nothing to choose. */}
      {canQuote && !quoteOnly && (
        <InlineChoice label="Send it as" options={[{ value: 'agreement', label: 'An agreement to sign' }, { value: 'quote', label: 'A quote first' }]} value={sendAs} onChange={setSendAs} form="boxes" />
      )}
      {canQuote && sendAs === 'quote' && onTerms && <QuoteCard t={t} onTerms={onTerms} first={ctx.first} />}
      <div className="ab-check-more">
        {/* With a quote first, the quote as the client will read it (fix list 4, item cc). */}
        <MoreLink small onClick={() => onPreview(canQuote && sendAs === 'quote' ? 'quote' : 'agreement')}>{canQuote && sendAs === 'quote' ? 'See the quote' : 'See the whole agreement'}</MoreLink>
      </div>
      {!isOwner && <Hint>It goes once your practice’s owner approves it.</Hint>}
    </>
  );
}

// ---------------------------------------------------------------- a package's own defaults

/** A package's own defaults (Settings, Agreements → a package): the same questions with no client, a name first. */
function PackageBuilder({ pkg }) {
  const navigate = useNavigate();
  const toast = useToast();
  const portal = useCoachPortal();
  const { userId, isOwner } = portal;
  const [terms, setTerms] = useState(() => asQuestionnaire(packageTerms(pkg), { pkgMode: true }));
  const [name, setName] = useState(pkg.name || '');
  const [note, setNote] = useState(pkg.personal_note || '');
  const latest = useRef({ terms, name, note });
  const timer = useRef(null);
  const dirty = useRef(false);
  // The package as it was opened: every save is made from it, so a saved copy coming back never saves again.
  const opened = useRef(pkg);
  const sendNow = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return true;
    dirty.current = false;
    const { terms: t, name: n, note: nt } = latest.current;
    const base = opened.current;
    try {
      await saveRow(userId, 'pricing_packages', { ...packageChange(base, t, nt), name: String(n || '').trim().slice(0, 120) || base.name });
      return true;
    } catch { dirty.current = true; return false; }
  }, [userId]);
  const sendRef = useRef(sendNow);
  sendRef.current = sendNow;
  useEffect(() => () => { sendRef.current(); }, []);
  const later = () => { dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(sendNow, 500); };
  const save = (next) => { latest.current = { ...latest.current, terms: next }; setTerms(next); later(); };
  const set = (k, v) => save(answer(latest.current.terms, k, v, {}));
  const keys = questionKeys(terms, { pkgMode: true });
  const { key, go, back: stepBack } = useStep(keys);
  const index = keys.indexOf(key);
  const nextRef = useRef(null);
  const [entry, setEntry] = useState(null);
  const [problem, setProblem] = useState(null);
  useEffect(() => { setEntry(null); setProblem(null); }, [key]);
  const next = () => {
    const stop = entry || stepProblem(key, latest.current.terms, {});
    if (stop) { setProblem(stop); return; }
    const ks = questionKeys(latest.current.terms, { pkgMode: true }); const i = ks.indexOf(key); if (i < ks.length - 1) go(ks[i + 1]);
  };
  nextRef.current = next;
  const soon = () => setTimeout(() => nextRef.current(), ONE_TAP_MS);
  const back = () => navigate('/coach/settings/agreements');
  const pkgRates = useRates(true); // before the early return, so the hooks run in the same order every time
  if (!isOwner) {
    return <div className="cc-page"><div className="cc-col"><Back to="Agreements" onClick={back} /><PageOpening title={pkg.name} line="Packages are set by the practice’s owner." /></div></div>;
  }
  const ctx = { first: 'your client', pkgMode: true, rate: null, coachFirst: '' };
  const words = questionWords(key, terms, ctx);
  const last = key === 'pnote';
  const group = groupOf(key);
  return (
    <div className="ab-q-page">
      <ToolFrame
        step={index + 1} steps={keys.length}
        name={`${name || pkg.name}${group ? ` · ${group}` : ''}`}
        question={words.question} hint={words.hint}
        onClose={async () => { await sendNow(); back(); toast.show('Saved. Your package is up to date.'); }}
        closeLabel="Close and save the package"
        onNext={last ? async () => { const ok = await sendNow(); if (!ok) { toast.error(SAVE_PROBLEM); return; } back(); toast.show('Saved. New agreements start from it.'); } : next}
        nextLabel={last ? 'Done' : 'Next'}
        onBack={index > 0 ? () => stepBack(keys[index - 1]) : undefined}
        last={last}
        className="ab-q"
      >
        {key === 'pname' && <TextField label="Its name" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); latest.current = { ...latest.current, name: e.target.value }; later(); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }} />}
        {key === 'pnote' && <TextBox label="Your note" value={note} maxLength={NOTE_MAX} onChange={(v) => { setNote(v); latest.current = { ...latest.current, note: v }; later(); }} />}
        {!['pname', 'pnote'].includes(key) && (
          <Question qkey={key} t={terms} set={set} save={save} soon={soon} next={next} ctx={ctx} todayKey={portal.todayKey} pkgs={[]} choosePackage={() => {}}
            agreement={{}} organisations={[]} ownOrg={null} portal={portal} rates={pkgRates}
            problem={MONEY_KEYS.includes(key) ? problem : null} entry={entry} setEntry={(p) => { setEntry(p); setProblem(null); }} />
        )}
        {problem && !MONEY_KEYS.includes(key) && <MistakeLine>{problem}</MistakeLine>}
      </ToolFrame>
    </div>
  );
}

