import { copyText } from '../../lib/copyText';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import PortalFrame, { MenuButton } from '../../components/design/Frame';
import { Button, Card, Checkbox, ErrorMessage, LoadError, Loading, MoreLink, PageOpening, PdfPanel, Row, Rows, TextField, useToast } from '../../components/design';
import MistakeLine from '../../components/agreements/MistakeLine';
import { useSignOut } from '../../components/SignOut';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/readShare';
import { friendlyError } from '../../lib/friendlyError';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { partnerStatusLine, when, worksUntilLine } from './partnerLines';
import { draftFromData } from '../alignment/alignmentFlow';
import { HealthCheckResults } from '../healthCheck';
import { PARTNER, partnerToLine } from '../../content/pageLines/coach';
import { agreementBlocks } from '../../content/partnerAgreement';
import { AGREEMENT_WORDS as AW, partnerSignNeeds, signRefusal, signedWhen } from '../../lib/partners/agreement';
import { shownZone } from '../../lib/time/shownZone';
import { openPartnerPdf } from '../../lib/partners/pdf';
import { OWN_PORTAL_ITEM } from '../../lib/coach/navigation';
import { GUEST_WORDS, HEALTH_CHECK_TOOL, linkAndCodeText } from '../../lib/coach/guestLinkWords';
import { sendHealthCheckAgain } from '../../lib/coach/guestLinks';
import './partnerAgreement.css';
import '../../health-check/outside.css';
import '../healthCheckInside/inside.css';

// A Health Check partner's Clarity Coach (fix list 2, part B; migration 075). One thing: make and send outside
// Strategic Alignment Health Check links to their own contacts, and see the list and the results of the links they
// made. The menu holds only that. Every read goes through 075's own functions (partner_hc_list, partner_hc_answers),
// which the database allows for a partner's own links alone; once the role is known the coach portal's store, Search,
// the bell and every coach page are never loaded (a first visit's opening reads, sent before the role is known, all
// come back empty), and the database refuses a partner every coach row whatever is asked.

function useLinks() {
  const [state, setState] = useState({ loading: true, links: [], error: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    supabase.rpc('partner_hc_list').then(({ data, error }) => {
      if (!live) return;
      setState(error ? { loading: false, links: [], error } : { loading: false, links: Array.isArray(data) ? data : [], error: null });
    });
    return () => { live = false; };
  }, [turn]);
  return { ...state, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

function List() {
  const navigate = useNavigate();
  const { loading, links, error, reload } = useLinks();
  const action = <Button variant="primary" onClick={() => navigate('/coach/send')}>{PARTNER.send}</Button>;
  return (
    <div className="cc-page">
      <div className="cc-col">
        <PageOpening title={PARTNER.title} line={PARTNER.line} action={action} />
        {loading ? <Loading label="Loading your Health Checks" />
          : error ? <LoadError onRetry={reload} message={friendlyError(error)} />
            : (
              <Card label={PARTNER.listLabel}>
                {links.length === 0 ? <p className="cc-quiet">{PARTNER.none}</p> : (
                  <Rows>
                    {links.map((l) => (
                      <Row key={l.token} name={l.label} sub={[partnerToLine(l.email), partnerStatusLine(l)].filter(Boolean).join(' ')} onClick={() => navigate(`/coach/health-checks/${encodeURIComponent(l.token)}`, { state: { link: l } })} />
                    ))}
                  </Rows>
                )}
              </Card>
            )}
      </div>
    </div>
  );
}

function Send({ me = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  // "Send a new link" (B244) opens this filled in with the organisation and email of the link it replaces.
  const again = location.state?.again || null;
  const [f, setF] = useState({ label: again?.label || '', firstName: '', email: again?.email || '' });
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const send = async () => {
    if (busy) return;
    if (!f.label.trim()) { setProblem({ at: 'label', text: 'Type the organisation’s name to carry on.' }); return; }
    if (!f.firstName.trim()) { setProblem({ at: 'firstName', text: 'Type their first name to carry on.' }); return; }
    if (!f.email.trim()) { setProblem({ at: 'email', text: 'Type their email to carry on.' }); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) { setProblem({ at: 'email', text: 'Check their email address and try again.' }); return; }
    setProblem(null);
    setBusy(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const r = await apiFetch('/api/partner-health-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s?.session?.access_token || ''}` },
        body: JSON.stringify(f),
      });
      let answer = await r.json().catch(() => ({}));
      // No server here (the local stand-in, or a build served without /api: a bare 404): the link is made straight
      // through 075's partner_hc_create, as the server would, and nothing is emailed, as on a preview.
      if (r.status === 404 && !answer.message) {
        const { data, error } = await supabase.rpc('partner_hc_create', { p_label: f.label.trim(), p_email: f.email.trim() });
        answer = error || !data?.token ? { message: friendlyError(error) } : { ok: true, link: `${window.location.origin}${data.link_path}`, code: data.access_code, emailed: false };
      }
      if (!answer.ok) { setProblem({ at: 'send', text: answer.message || 'That didn’t send. Check your connection and try again.' }); return; }
      setMade(answer);
      if (answer.emailed) toast.saved({ message: 'Sent' });
    } catch {
      setProblem({ at: 'send', text: 'That didn’t send. Check your connection and try again.' });
    } finally { setBusy(false); }
  };
  // One Copy that copies everything the person needs (Tim, 7 Dec, 20:18): the link and its code together, in the
  // guest links' words, the sender named as a coach's guest link names its coach ("Strategic Alignment Health Check,
  // from Rowan Pell: <link> Your access code: …"; cycle 4, tests/coach/copy-whole.mjs).
  const copy = async () => {
    const words = linkAndCodeText({ toolLabel: HEALTH_CHECK_TOOL.label, fromName: me?.full_name || me?.display_first_name || '', url: made.link, code: made.code });
    if (await copyText(words)) toast.show(GUEST_WORDS.copiedBoth); else toast.error('Couldn’t copy. Select it and copy it yourself.');
  };
  if (made) {
    return (
      <div className="cc-page">
        <div className="cc-col">
          <PageOpening title={made.emailed ? PARTNER.sentTitle : PARTNER.linkTitle} line={made.emailed ? PARTNER.sentLine(f.firstName) : PARTNER.notEmailedLine} action={<Button variant="primary" onClick={copy}>{GUEST_WORDS.copyBoth}</Button>} />
          <Card label={PARTNER.linkLabel}>
            <Rows>
              <Row name="Link" sub={<span className="ds-address">{made.link}</span>} />
              <Row name="Access code" sub={made.code} />
            </Rows>
          </Card>
          <p><MoreLink back onClick={() => navigate('/coach')}>{PARTNER.backToList}</MoreLink></p>
        </div>
      </div>
    );
  }
  return (
    <div className="cc-page">
      <div className="cc-col">
        <PageOpening title={PARTNER.sendTitle} line={PARTNER.sendLine} />
        <Card>
          <div className="cc-field">
            <TextField label="Which organisation is it for?" value={f.label} maxLength={120} onChange={(e) => setF({ ...f, label: e.target.value })} />
            {problem?.at === 'label' && <ErrorMessage>{problem.text}</ErrorMessage>}
          </div>
          <div className="cc-field">
            <TextField label="What’s their first name?" value={f.firstName} maxLength={60} autoComplete="off" onChange={(e) => setF({ ...f, firstName: e.target.value })} />
            {problem?.at === 'firstName' && <ErrorMessage>{problem.text}</ErrorMessage>}
          </div>
          <div className="cc-field">
            <TextField label="What’s their email?" type="email" inputMode="email" autoComplete="off" value={f.email} maxLength={254} onChange={(e) => setF({ ...f, email: e.target.value })} />
            {problem?.at === 'email' && <ErrorMessage>{problem.text}</ErrorMessage>}
          </div>
          <div className="cc-acts">
            <Button variant="primary" onClick={send} aria-busy={busy || undefined}>{PARTNER.sendButton}</Button>
            <MoreLink bare onClick={() => navigate('/coach')}>Cancel</MoreLink>
          </div>
          {problem?.at === 'send' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </Card>
      </div>
    </div>
  );
}

function Results({ me = null }) {
  const { token } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  // The list's own row for this link (B244: how long it works; FP2: who it went to), read again when the page is opened
  // straight from its address or after Send it again.
  const passed = location.state?.link?.token === token ? location.state.link : null;
  const [row, setRow] = useState(passed);
  const [state, setState] = useState({ loading: true });
  const [sort, setSort] = useState('att');
  const [turn, setTurn] = useState(0);
  const [again, setAgain] = useState({ busy: false, made: null, problem: null });
  const [pdf, setPdf] = useState(false);
  useEffect(() => {
    let live = true;
    supabase.rpc('partner_hc_answers', { p_token: token || '' }).then(({ data, error }) => {
      if (live) setState({ loading: false, error, data: data || null });
    });
    supabase.rpc('partner_hc_list').then(({ data }) => {
      if (live && Array.isArray(data)) setRow(data.find((l) => l.token === token) || null);
    });
    return () => { live = false; };
  }, [token, turn]);
  const draft = useMemo(() => (state.data?.data ? draftFromData(state.data.data) : null), [state.data]);
  const back = <MoreLink back onClick={() => navigate('/coach')}>{PARTNER.title}</MoreLink>;
  if (state.loading) return <Loading label="Loading their Health Check" className="ds-loading--page" />;
  if (state.error) return <div className="cc-page"><div className="cc-col">{back}<LoadError onRetry={() => setTurn((n) => n + 1)} message={friendlyError(state.error)} /></div></div>;
  const d = state.data || {};
  if (!d.ok) return <div className="cc-page"><div className="cc-col">{back}<PageOpening title={PARTNER.title} line={PARTNER.notYours} /></div></div>;
  const line = d.status === 'invited' ? PARTNER.notStarted : d.status !== 'complete' ? PARTNER.notFinished : !d.shared ? PARTNER.keptPrivate : null;
  // Send it again only while nobody has started it and it isn't switched off (179 refuses the rest too).
  const canAgain = Boolean(row && row.status === 'invited' && !row.disabled);
  const showResults = !line && draft;
  const until = row ? worksUntilLine(row) : null;
  const doAgain = async () => {
    if (again.busy) return;
    setAgain({ busy: true, made: null, problem: null });
    const answer = await sendHealthCheckAgain(token);
    if (!answer.ok) { setAgain({ busy: false, made: null, problem: answer.message || 'That didn’t send. Check your connection and try again.' }); return; }
    setAgain({ busy: false, made: answer, problem: null });
    if (answer.emailed) toast.saved({ message: 'Sent' });
    setTurn((n) => n + 1);
  };
  const copy = async () => {
    const m = again.made;
    const words = linkAndCodeText({ toolLabel: HEALTH_CHECK_TOOL.label, fromName: me?.full_name || me?.display_first_name || '', url: m.link, code: m.code });
    if (await copyText(words)) toast.show(GUEST_WORDS.copiedBoth); else toast.error('Couldn’t copy. Select it and copy it yourself.');
  };
  const made = again.made;
  const action = made && !made.emailed ? <Button variant="primary" onClick={copy}>{GUEST_WORDS.copyBoth}</Button>
    : canAgain && !made ? <Button variant="primary" onClick={doAgain} aria-busy={again.busy || undefined}>{PARTNER.sendAgain}</Button>
      : showResults ? <Button variant="primary" onClick={() => setPdf(true)}>{PARTNER.download}</Button> : null;
  const opening = made ? (made.emailed ? PARTNER.sentAgainLine(made.email || row?.email) : PARTNER.againNotEmailedLine) : line;
  return (
    <div className="cc-page">
      <div className="cc-col">
        {back}
        <PageOpening label={d.completed_at ? when(d.completed_at) : null} title={d.client_label || PARTNER.title} line={opening} action={action} />
        {again.problem && <ErrorMessage>{again.problem}</ErrorMessage>}
        {made && !made.emailed && (
          <Card label={PARTNER.linkLabel}>
            <Rows>
              <Row name="Link" sub={<span className="ds-address">{made.link}</span>} />
              <Row name="Access code" sub={made.code} />
            </Rows>
          </Card>
        )}
        {/* FP2: who it went to and where it stands; B244's "Works until …" and Send a new link (to change the address). */}
        {row && (
          <Card label={PARTNER.sentTo}>
            <Rows>
              <Row name={<span className="ds-address">{row.email || row.label}</span>} sub={until ? <>{partnerStatusLine(row).replace(` ${until}`, '')} <span data-works-until>{until}</span></> : partnerStatusLine(row)} />
            </Rows>
            {canAgain && !made && <p className="cc-quiet">{PARTNER.againNote}</p>}
            {until && <p><MoreLink onClick={() => navigate('/coach/send', { state: { again: { label: row.label, email: row.email } } })}>{PARTNER.sendNew}</MoreLink></p>}
          </Card>
        )}
      </div>
      {showResults && (
        <div className="hc-in hc-in--cards">
          <HealthCheckResults draft={draft} asOf={d.completed_at ? parseDbTimestamp(d.completed_at) : undefined} theirs sort={sort} onSort={setSort} />
        </div>
      )}
      {showResults && (
        <PdfPanel open={pdf} onClose={() => setPdf(false)}
          getDocument={async () => (await import('../../lib/pdf/docs/healthCheck')).healthCheckPdf({ draft, completedAt: d.completed_at || null, organisation: d.client_label || null, theirs: true })} />
      )}
    </div>
  );
}


// ---------------------------------------------------------------- the partner agreement (Tim, 3 Dec; migration 092)
// Until the partner has signed the current version, every partner page is "Your partner agreement": the full text, the
// tick, their full name and Sign. The database refuses everything else meanwhile (092's partner_code_ok), so this page
// is the way in, not the lock.
function useAgreement() {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    supabase.rpc('partner_agreement_mine').then(({ data, error }) => {
      if (live) setState({ loading: false, data: error ? null : data, error: error || null });
    });
    return () => { live = false; };
  }, [turn]);
  return { ...state, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

/** The agreement's text: its sections, paragraphs and lists, as the database filled it. */
export function AgreementText({ text }) {
  const blocks = useMemo(() => agreementBlocks(text), [text]);
  return (
    // Tim's legal text, word for word: its own dates keep their years (the design check's `.ds-legal`).
    <div className="pa-text ds-legal">
      {blocks.map((b, i) => {
        const key = `${b.type}-${i}`;
        if (b.type === 'title') return null;
        if (b.type === 'heading') return <h2 key={key} className="pa-h">{b.text}</h2>;
        if (b.type === 'list') return <ul key={key} className="pa-list">{b.items.map((t, j) => <li key={`${key}-${j}`}>{t}</li>)}</ul>;
        return <p key={key} className="pa-p">{b.text}</p>;
      })}
    </div>
  );
}

function AgreementGate({ agreement, onSigned }) {
  const toast = useToast();
  const [agreed, setAgreed] = useState(false);
  const [name, setName] = useState('');
  const [need, setNeed] = useState(null);
  const [busy, setBusy] = useState(false);
  const a = agreement || {};
  const again = (a.signatures || []).length > 0;
  if (!a.ready) {
    return (
      <div className="cc-page"><div className="cc-col">
        <PageOpening title={AW.title} line={AW.notReady(a.owner_first)} />
      </div></div>
    );
  }
  const sign = async () => {
    if (busy) return;
    const missing = partnerSignNeeds({ agreed, name });
    if (missing) { setNeed(missing); return; }
    setNeed(null);
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('partner_agreement_sign', { p_version: a.version, p_sha256: a.sha256, p_name: name.trim(), p_agreed: true });
      if (error || !data?.ok) { setNeed(signRefusal(error)); return; }
      // The signed PDF, kept and emailed by the server (nothing to wait for: the stand-in has no server, and a download
      // makes it from the same record).
      try {
        const { data: s } = await supabase.auth.getSession();
        apiFetch('/api/partner-agreement', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s?.session?.access_token || ''}` },
          body: JSON.stringify({ version: a.version }),
        }).catch(() => {});
      } catch { /* signing stands */ }
      toast.saved({ message: AW.signed });
      onSigned();
    } catch {
      setNeed(AW.failed);
    } finally { setBusy(false); }
  };
  return (
    <div className="cc-page">
      <div className="cc-col">
        <PageOpening title={AW.title} line={again ? AW.newVersionLine : AW.line} />
        <Card>
          <AgreementText text={a.text} />
        </Card>
        <Card>
          <div className="pa-sign">
            <div>
              <Checkbox checked={agreed} onChange={(v) => { setAgreed(v); setNeed(null); }}>{AW.tick(a.party_name)}</Checkbox>
              {need === AW.needs.tick && <MistakeLine>{need}</MistakeLine>}
            </div>
            <div>
              <TextField label={AW.fullName} autoComplete="name" value={name} maxLength={160} onChange={(e) => { setName(e.target.value); setNeed(null); }} />
              {need === AW.needs.name && <MistakeLine>{need}</MistakeLine>}
            </div>
            <div className="cc-acts">
              <Button variant="primary" onClick={sign} aria-busy={busy || undefined}>{AW.sign}</Button>
            </div>
            {need && need !== AW.needs.tick && need !== AW.needs.name && <MistakeLine>{need}</MistakeLine>}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** The partner's Settings: My partner agreement, each version they signed, to download. */
function PartnerSettings({ agreement }) {
  const toast = useToast();
  const signed = agreement?.signatures || [];
  const download = async (v) => {
    try { await openPartnerPdf(v); } catch { toast.error('That didn’t download. Check your connection and try again.'); }
  };
  return (
    <div className="cc-page">
      <div className="cc-col">
        <PageOpening title={AW.settingsTitle} line={AW.settingsLine} />
        <Card label={AW.myAgreement}>
          {signed.length === 0 ? <p className="cc-quiet">{AW.notSigned}</p> : (
            <Rows>
              {signed.map((x) => (
                <Row key={x.version} name={`Version ${x.version}`} sub={<span data-year>{`Signed ${signedWhen(x.signed_at, shownZone())}`}</span>}
                  value={<MoreLink bare aria-label={`Download version ${x.version}`} onClick={() => download(x.version)}>{AW.download}</MoreLink>} />
              ))}
            </Rows>
          )}
        </Card>
      </div>
    </div>
  );
}

/** The frame round a partner's pages: the menu holds Health Checks and Settings, then Sign out and Privacy. */
export default function PartnerApp({ me = null }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const signOut = useSignOut({ to: '/coach/sign-in' });
  const agreement = useAgreement();
  const signed = agreement.data?.signed === true;
  const menu = useMemo(() => (signed ? {
    groups: [[{ key: 'health-checks', name: PARTNER.title, to: '/coach', current: pathname === '/coach' || pathname.startsWith('/coach/health-checks') || pathname === '/coach/send' }]],
    foot: [OWN_PORTAL_ITEM, { key: 'settings', name: AW.settingsTitle, to: '/coach/settings', current: pathname === '/coach/settings' }],
  } : {
    // Until it is signed, the agreement is the one page.
    groups: [[{ key: 'agreement', name: AW.title, to: '/coach', current: true }]],
    foot: [],
  }), [pathname, signed]);
  let body;
  if (agreement.loading) body = <Loading label="Loading your partner agreement" className="ds-loading--page" />;
  else if (agreement.error) body = <div className="cc-page"><div className="cc-col"><LoadError onRetry={agreement.reload} message={friendlyError(agreement.error)} /></div></div>;
  else if (!signed) {
    body = (
      <Routes>
        <Route path="*" element={<AgreementGate agreement={agreement.data} onSigned={() => { agreement.reload(); navigate('/coach', { replace: true }); }} />} />
      </Routes>
    );
  } else {
    body = (
      <Routes>
        <Route index element={<List />} />
        <Route path="send" element={<Send me={me} />} />
        <Route path="health-checks/:token" element={<Results me={me} />} />
        <Route path="settings" element={<PartnerSettings agreement={agreement.data} />} />
        <Route path="*" element={<Navigate to="/coach" replace />} />
      </Routes>
    );
  }
  return (
    <PortalFrame className="cc-app cc-partner" menu={{ ...menu, onGo: (item) => navigate(item.to), onSignOut: signOut.start, signOutBusy: signOut.busy, privacyHref: '/legal/privacy' }}>
      <header className="cc-header cc-header--frame">
        <div className="cc-header-in"><MenuButton className="cc-frame-menu" /></div>
      </header>
      <main className="cc-main" id="cc-main">
        {body}
      </main>
      {signOut.choice}
    </PortalFrame>
  );
}
