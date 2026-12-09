import { leadFirst } from '../../../lib/coach/leadWho';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Loading, PageOpening, useToast } from '../../../components/design';
import { BUILDER_LINES, NEW_AGREEMENT_WHO } from '../../../content/pageLines/coach';
import { coach136Ready, newId, noteRows, rowNow, rowsOf, saveRow, saveRows } from '../../../lib/coach/store';
import { builderTitle, quoteLeadOf, quoteProfileFor } from '../../../lib/coach/leadQuote';
import { mobileForLinks } from '../../../lib/coach/network';
import { supabase } from '../../../lib/supabase';
import { firstOf, newDraft, orgFold, startFor, startPackages, untouchedDraft } from '../../../lib/coach/agreementBuilder';
import { openPo } from '../../../lib/agreements/duringAgreement';
import { possessive } from '../../../lib/possessive';
import { Back, TextLink, useCoachPortal } from '../parts';
import { useLeadActions } from '../leadParts';
import { SAVE_PROBLEM, useRates } from './builderParts';
import { agreementKindFor, carryInto, draftMoney, engagementFor, openingQuestion } from '../../../lib/agreements/fromEngagement';
import { asQuestionnaire, questionKeys } from '../../../lib/agreements/questions';
import { rateOf } from '../../../lib/coach/agreementBuilder';
import './builder.css';
import MistakeLine from '../../../components/agreements/MistakeLine';
import { ownerWaitWords, waitButtonWords, waitingFor } from '../../../lib/coach/agreementWaits';
import { ownerFirst } from '../../../lib/coach/orgAsks';
import { WhoPicker } from '../financeParts';
import '../finances.css';

// New agreement (Phase 6b run 3, Group B; Polish 1, Stage C: M28 version 6 has no starting page): /coach/agreements/
// new?for=client:<id> | org:<id> | lead:<id> (&as=quote: "Send Sam a quote"). The draft is made at once from the first
// package (an organisation's from its first team package) and the builder opens at its first question; the package is
// chosen there, at "What are you offering?". A lead becomes a client first for an agreement (risk 12: Mark as won, with
// Undo); for a quote the lead stays a lead (cycle 6, B44; HubSpot): a client record is made quietly to carry the quote
// (136's coach_leads.quote_profile_id), left out of Clients until the lead is won. Before 136, the old way.
//
// AgreementButtons: New agreement and Send [name] a quote on an organisation's and a lead's page (M28: "Leads and
// organisations have the same button"); a client's page has its own in its Agreements card (ClientPage.jsx).

/** The owner's packages for an associate (065 lets every coach read them; an associate's store holds no Finances). */
function usePackages() {
  const { state, isOwner } = useCoachPortal();
  const own = rowsOf(state, 'pricing_packages');
  const [owners, setOwners] = useState(null);
  useEffect(() => {
    if (isOwner || own.length) return undefined;
    let live = true;
    supabase.from('pricing_packages').select('*').eq('archived', false).then(({ data }) => { if (live) setOwners(data || []); }, () => { if (live) setOwners([]); });
    return () => { live = false; };
  }, [isOwner, own.length]);
  return { list: startPackages(own.length ? own : owners || []), ready: isOwner || own.length > 0 || owners !== null };
}

export default function AgreementStart() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const portal = useCoachPortal();
  const { userId, coach, isOwner, todayKey, clients = [], organisations = [], leads = [], agreements = [], agreementVersions = [], purchaseOrders = [], state, partial } = portal;
  const { list: packages, ready } = usePackages();
  const rates = useRates(true);
  const who = startFor(params.get('for'));
  const asQuote = params.get('as') === 'quote';
  const busy = useRef(false);
  const [problem, setProblem] = useState(null);

  const profile = who?.kind === 'client' ? clients.find((c) => c.id === who.id) || null : null;
  const organisation = who?.kind === 'org' ? organisations.find((o) => o.id === who.id) || null : null;
  const lead = who?.kind === 'lead' ? leads.find((l) => l.id === who.id) || null : null;
  const name = profile?.name || organisation?.name || lead?.name || '';
  // 12:40: a lead is named by its person's first name only when it is a person (leadFirst), never an organisation's first word.
  const first = lead ? leadFirst(lead, organisations) || name : firstOf(name) || name;

  // M28 version 6: "New agreement" opens the questionnaire at its first question, its answers filled in from the first
  // package (the coach changes it at "What are you offering?"). The draft is made at once and kept on the device.
  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    // Made from the client's engagement, its own kind of package (a set number of sessions or a fixed period: set
    // sessions; ongoing or per session: a retainer), so the agreement says what the engagement already does.
    const engagementFirst = profile ? (params.get('engagement') && rowsOf(state, 'engagements').find((e) => e.id === params.get('engagement') && e.profile_id === profile.id))
      || engagementFor(rowsOf(state, 'engagements'), profile.id) : null;
    const wanted = agreementKindFor(engagementFirst);
    const pkg = (organisation && !profile ? packages.find((p) => p.agreement_kind === 'team')
      // 152: a kind with no package of its own (a block of hours, a workshop) starts from that kind's blank terms.
      : (wanted && packages.find((p) => p.agreement_kind === wanted)) || (wanted && wanted !== 'sessions' && wanted !== 'retainer' ? null : packages.find((p) => p.agreement_kind !== 'team'))) || (wanted && wanted !== 'sessions' && wanted !== 'retainer' ? null : packages[0]) || null;
    // An organisation's client starts from the organisation's billing profile, where it has one (P5).
    const theirOrg = profile?.organisation_id ? organisations.find((o) => o.id === profile.organisation_id) || null : null;
    const billingRow = theirOrg ? rowsOf(state, 'org_billing_profiles').find((r) => r.organisation_id === theirOrg.id && r.coach_id === coach.id) || null : null;
    const billing = theirOrg && billingRow ? { organisation: theirOrg, row: billingRow, po: openPo(purchaseOrders, theirOrg.id) } : null;
    // Made from the client's engagement (cycle 3, C-setup): its payer, currency, length and rhythm, and the client's
    // place, carried in and not asked again; the agreement linked to it (104's engagement_id), so one piece of coaching.
    const engagement = engagementFirst;
    const funder = engagement?.organisation_id ? organisations.find((o) => o.id === engagement.organisation_id) || null : null;
    const funderBilling = funder ? rowsOf(state, 'org_billing_profiles').find((r) => r.organisation_id === funder.id && r.coach_id === coach.id) || null : null;
    const make = (ids) => {
      const made = newDraft({ pkg, kind: pkg ? null : (organisation && !profile ? 'team' : wanted || 'sessions'), who: { profile, organisation }, coach, isOwner, ids, todayKey, billing: funder ? null : billing });
      if (!profile) return made;
      const cur = engagement?.currency || funderBilling?.currency || 'GBP';
      const rate = rateOf(rates, cur);
      const carried = carryInto(made.version.terms, { engagement, profile, funder, billingRow: funderBilling, rate: rate.unitsPerGbp, today: todayKey });
      const agreement = { ...made.agreement, ...(engagement ? { engagement_id: engagement.id } : {}), ...(funder ? { organisation_id: funder.id } : {}) };
      // Today's rate goes with a version in another currency (061's check); until it's read, pounds in the columns.
      const { terms, columns: money } = draftMoney(carried, rateOf(rates, carried.currency || 'GBP').unitsPerGbp);
      return { ...made, agreement, version: { ...made.version, terms, ...money, funded_by: terms.funder === 'org' ? (terms.fundedBy || terms.orgName || null) : null } };
    };
    // An untouched draft for the same person opens again rather than another being made (P4), made afresh from today's
    // package, start and billing profile: nothing in it was answered, so nothing is lost.
    const again = untouchedDraft({ agreements, versions: agreementVersions, profileId: profile?.id || null, organisationId: organisation?.id || null });
    if (again) {
      const v = agreementVersions.find((x) => x.agreement_id === again.id);
      try {
        if (v) {
          const fresh = make({ agreementId: again.id, versionId: v.id });
          await saveRow(userId, 'agreement_versions', { ...v, ...fresh.version, version: v.version, created_at: v.created_at, send_as: asQuote ? 'quote' : 'agreement' });
          const changed = ['kind', 'agreement_kind', 'package_id', 'organisation_id', 'engagement_id'].some((k) => (again[k] ?? null) !== (fresh.agreement[k] ?? null));
          if (changed && again.reference) {
            await saveRow(userId, 'agreements', { ...again, kind: fresh.agreement.kind, agreement_kind: fresh.agreement.agreement_kind, package_id: fresh.agreement.package_id,
              organisation_id: fresh.agreement.organisation_id, ...(fresh.agreement.engagement_id ? { engagement_id: fresh.agreement.engagement_id } : {}) });
          }
        }
      } catch { /* opened as it was */ }
      navigate(`/coach/agreements/${again.id}/edit${openAt(v ? make({ agreementId: again.id, versionId: v.id }).version.terms : null)}`, { replace: true });
      return;
    }
    const draft = make({ agreementId: newId(), versionId: newId() });
    if (asQuote) draft.version.send_as = 'quote';
    try {
      await saveRow(userId, 'agreements', draft.agreement);
      await saveRow(userId, 'agreement_versions', draft.version);
      // The database gave the agreement its reference: the device keeps it, so a later save of the row never asks the
      // database for another (each save without one takes the next number, so references skipped: P4).
      try {
        const { data } = await supabase.from('agreements').select('reference').eq('id', draft.agreement.id).maybeSingle();
        const now = rowNow(userId, 'agreements', { id: draft.agreement.id });
        if (data?.reference && now) noteRows(userId, [['agreements', { ...now, reference: data.reference }]]);
      } catch { /* kept as it is: the next load brings the reference */ }
      navigate(`/coach/agreements/${draft.agreement.id}/edit${openAt(draft.version.terms)}`, { replace: true });
    } catch {
      busy.current = false;
      setProblem(SAVE_PROBLEM);
      toast.error(SAVE_PROBLEM);
    }
  };
  // Made from the engagement, the agreement opens at its check (or the fee, when the engagement holds no price): the
  // DocuSign template's review, every sentence with its Change (fromEngagement.js's openingQuestion).
  const openAt = (terms) => {
    if (!terms || asQuote) return '';
    const t = asQuestionnaire(terms);
    const at = openingQuestion(t, questionKeys(t, { forOrg: !profile }));
    return at ? `?q=${at.q}${at.fromCheck ? `&from=check&ask=${at.ask.join(',')}` : ''}` : '';
  };
  // While only a first screen is here, the money pages' one (walk item 14) already holds every table a new draft is made
  // from (the agreements, their versions, packages, billing profiles and purchase orders): it starts at once.
  // Today's rates first (a client priced in their own currency is made at today's rate), waiting at most 3 seconds.
  const [rateWait, setRateWait] = useState(true);
  useEffect(() => { const t = setTimeout(() => setRateWait(false), 3000); return () => clearTimeout(t); }, []);
  // Cycle 8 (14:22 §2, h1): an engagement funded by an organisation the owner hasn't added yet makes no agreement, so
  // nothing is ever made out to the client for coaching an organisation funds; it opens once the organisation is there.
  const waitEngagement = profile ? (params.get('engagement') && rowsOf(state, 'engagements').find((e) => e.id === params.get('engagement') && e.profile_id === profile.id))
    || engagementFor(rowsOf(state, 'engagements'), profile.id) : null;
  const waitName = profile ? waitingFor(waitEngagement, organisations) : null;
  const go = (profile || organisation) && !waitName && ready && (!partial || partial === 'money') && !problem && (Boolean(rates) || !rateWait);
  useEffect(() => { if (go) start(); });

  if (lead?.won_profile_id) return <Navigate to={`/coach/agreements/new?for=client:${lead.won_profile_id}${asQuote ? '&as=quote' : ''}`} replace />;
  const quoteLead = profile ? quoteLeadOf(leads, profile.id) : null;
  const back = () => navigate(quoteLead ? `/coach/leads/${quoteLead.id}` : profile ? `/coach/clients/${profile.id}` : organisation ? `/coach/organisations/${organisation.id}` : lead ? `/coach/leads/${lead.id}` : '/coach/clients');

  if (!profile && !organisation && !lead) {
    if (partial) return <div className="cc-page"><div className="cc-col"><Loading label="Loading" /></div></div>;
    // B290 (cycle 27; NEXT.md 9 Dec 16:22): opened with nobody chosen (Close the gap's New agreement), it asks who it is
    // for with New invoice's own search, then carries on as if opened from their page (DocuSign's recipient first).
    const pick = (f) => {
      if (!f || !f.id) return;
      const at = f.kind === 'org' ? `org:${f.id}` : `client:${f.id}`;
      navigate(`/coach/agreements/new?for=${at}${asQuote ? '&as=quote' : ''}`, { replace: true });
    };
    return (
      <div className="cc-page"><div className="cc-col ab-page" data-part="agreement-who">
        <Back to={location.key === 'default' ? 'Finances' : 'Back'} onClick={() => (location.key === 'default' ? navigate('/coach/finances') : navigate(-1))} />
        <PageOpening title={builderTitle({ asQuote })} line={NEW_AGREEMENT_WHO} />
        <div className="cc-field"><WhoPicker label="Who is it for?" value={null} onChange={pick} /></div>
      </div></div>
    );
  }
  if (lead) {
    return (
      <div className="cc-page">
        <div className="cc-col ab-page">
          <Back to={name} onClick={back} />
          {/* A lead stays a lead until they sign (NEXT.md 8 Dec 14:22 §2, h9; HubSpot's deal stages): New agreement
              takes the same path as a quote, its record named on the lead, and the signing makes them a client (148). */}
          <LeadQuote lead={lead} first={first} asQuote={asQuote} />
        </div>
      </div>
    );
  }
  if (waitName) {
    const words = isOwner ? ownerWaitWords(waitName) : waitButtonWords(ownerFirst(portal.coaches) || 'the owner', waitName);
    return (
      <div className="cc-page">
        <div className="cc-col ab-page">
          <Back to={name} onClick={back} />
          <PageOpening label={name} title={builderTitle({ asQuote })} line={words.line} />
          <p className="cc-note" data-note="agreement-waits">{words.button}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="cc-page">
      <div className="cc-col ab-page">
        {problem ? (
          <>
            <Back to={name} onClick={back} />
            <PageOpening label={name} title={builderTitle({ asQuote })} line="The draft didn’t save, so nothing has changed." action={<Button variant="primary" onClick={() => { setProblem(null); start(); }}>Try again</Button>} />
            <MistakeLine>{problem}</MistakeLine>
          </>
        ) : <Loading label="Starting the agreement" />}
      </div>
    </div>
  );
}

/** A lead becomes a client before an agreement (risk 12): Mark as won, with Undo, then the starting point. */
function LeadFirst({ lead, first, asQuote }) {
  const actions = useLeadActions();
  const navigate = useNavigate();
  const { userId } = useCoachPortal();
  const make = async () => {
    const ok = await actions.won(lead);
    const now = rowNow(userId, 'coach_leads', { id: lead.id });
    if (ok && now?.won_profile_id) navigate(`/coach/agreements/new?for=client:${now.won_profile_id}${asQuote ? '&as=quote' : ''}`, { replace: true });
  };
  return <PageOpening label={lead.name} title={builderTitle({ asQuote })} line={BUILDER_LINES.start(first)} action={<Button variant="primary" onClick={make}>Make {first} a client</Button>} />;
}

/**
 * Send [name] a quote from a lead (B44): the lead stays a lead. Once 136 is there, the lead's quote record (made now, or
 * the one made before) carries the quote, and the builder opens for it; a client already on file with the lead's email
 * carries it instead (they are a client already, so nothing is hidden). Before 136, the old way (LeadFirst).
 */
function LeadQuote({ lead, first, asQuote = true }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { userId, clients = [] } = useCoachPortal();
  const [ready, setReady] = useState(null);
  const busy = useRef(false);
  useEffect(() => { let live = true; coach136Ready().then((r) => { if (live) setReady(r === true); }, () => { if (live) setReady(false); }); return () => { live = false; }; }, []);
  useEffect(() => {
    if (ready !== true || busy.current) return;
    busy.current = true;
    const go = (id) => navigate(`/coach/agreements/new?for=client:${id}${asQuote ? '&as=quote' : ''}`, { replace: true });
    const kept = lead.quote_profile_id ? clients.find((c) => c.id === lead.quote_profile_id) : null;
    if (kept) { go(kept.id); return; }
    const email = String(lead.email || '').toLowerCase();
    const already = email ? clients.find((c) => String(c.email || '').toLowerCase() === email && !c.merged_into) : null;
    if (already) { go(already.id); return; }
    const profile = quoteProfileFor(lead, { id: newId(), mobile: mobileForLinks(lead.phone) || null, userId });
    saveRows(userId, [['client_profiles', profile], ['coach_leads', { ...lead, quote_profile_id: profile.id }]])
      .then(() => go(profile.id), () => { busy.current = false; toast.error(SAVE_PROBLEM); });
  }, [ready, lead, clients, userId, navigate, toast, asQuote]);
  if (ready === false) return <LeadFirst lead={lead} first={first} asQuote={asQuote} />;
  return <Loading label={asQuote ? 'Starting the quote' : 'Starting the agreement'} />;
}

/**
 * New agreement and Send [name] a quote, on an organisation's page (with its newest sponsor agreement's line) and a
 * lead's (whose own coral button is Log a call, so these are quieter there).
 */
export function AgreementButtons({ kind, id, name }) {
  const navigate = useNavigate();
  const { agreements = [], agreementVersions = [], leads = [], organisations = [] } = useCoachPortal();
  const fold = useMemo(() => (kind === 'organisation' ? orgFold({ agreements, versions: agreementVersions, organisationId: id, name }) : null), [kind, agreements, agreementVersions, id, name]);
  if (!id) return null;
  const lead = kind === 'lead' ? (leads || []).find((l) => l.id === id) || null : null;
  const first = lead ? leadFirst(lead, organisations) || name : name;
  const forWho = kind === 'organisation' ? `org:${id}` : `lead:${id}`;
  const v = fold?.version;
  const ended = ['cancelled', 'ended', 'withdrawn'].includes(fold?.agreement?.status);
  const waiting = fold?.agreement && !ended && !v?.sponsor_signed_at ? (v?.status === 'sent' ? 'sent' : v?.status === 'draft' || !v ? 'draft' : null) : null;
  return (
    <section className="ds-section cc-part ab-buttons" aria-label="Agreement">
      {/* Cycle 4, B26: on the organisation's page its Agreements card lists every agreement and where each stands, so this
          part is its buttons alone (no "Agreement" heading and no line saying version 1 again). */}
      <div className="ab-acts">
        {/* While a version waits (a draft, or sent to the sponsor), it is the one main button and nothing new starts, as
            on a client's page (the Stage D UI tester's polish 1); once signed, New agreement leads again. */}
        {waiting ? (
          <Button variant="primary" onClick={() => navigate(waiting === 'draft' ? `/coach/agreements/${fold.agreement.id}/edit` : `/coach/agreements/${fold.agreement.id}/sent`)}>
            {waiting === 'draft' ? 'Carry on the draft agreement' : 'Open the agreement sent'}
          </Button>
        ) : (
          <>
            <Button variant={kind === 'organisation' ? 'primary' : 'outline'} onClick={() => navigate(`/coach/agreements/new?for=${forWho}`)}>New agreement</Button>
            {fold?.agreement && <Button variant="outline" onClick={() => navigate(`/coach/agreements/${fold.agreement.id}`)}>{`${possessive(name)} agreement`}</Button>}
          </>
        )}
      </div>
      <TextLink onClick={() => navigate(`/coach/agreements/new?for=${forWho}&as=quote`)}>Send {first} a quote</TextLink>
    </section>
  );
}
