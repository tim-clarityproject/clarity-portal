import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import PortalFrame, { MenuButton } from '../../components/design/Frame';
import { Button, Card, ErrorMessage, LoadError, Loading, MoreLink, PageOpening, Row, Rows, TextField, useToast } from '../../components/design';
import { useSignOut } from '../../components/SignOut';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/readShare';
import { friendlyError } from '../../lib/friendlyError';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { partnerStatusLine, when } from './partnerLines';
import { draftFromData } from '../alignment/alignmentFlow';
import { HealthCheckResults } from '../healthCheck';
import { PARTNER } from '../../content/pageLines/coach';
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
                      <Row key={l.token} name={l.label} sub={partnerStatusLine(l)} onClick={() => navigate(`/coach/health-checks/${encodeURIComponent(l.token)}`)} />
                    ))}
                  </Rows>
                )}
              </Card>
            )}
      </div>
    </div>
  );
}

function Send() {
  const navigate = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ label: '', firstName: '', email: '' });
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
  const copy = async (words) => {
    try { await navigator.clipboard.writeText(words); toast.saved({ message: 'Copied' }); } catch { toast.error('That didn’t copy. Select it and copy it yourself.'); }
  };
  if (made) {
    return (
      <div className="cc-page">
        <div className="cc-col">
          <PageOpening title={made.emailed ? PARTNER.sentTitle : PARTNER.linkTitle} line={made.emailed ? PARTNER.sentLine(f.firstName) : PARTNER.notEmailedLine} action={<Button variant="primary" onClick={() => navigate('/coach')}>{PARTNER.backToList}</Button>} />
          <Card label={PARTNER.linkLabel}>
            <Rows>
              <Row name="Link" sub={<span className="ds-address">{made.link}</span>} value={<MoreLink bare onClick={() => copy(made.link)}>Copy</MoreLink>} />
              <Row name="Access code" sub={made.code} value={<MoreLink bare onClick={() => copy(made.code)}>Copy</MoreLink>} />
            </Rows>
            <p className="cc-quiet">{PARTNER.codeOnce}</p>
          </Card>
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

function Results() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true });
  const [sort, setSort] = useState('att');
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    supabase.rpc('partner_hc_answers', { p_token: token || '' }).then(({ data, error }) => {
      if (live) setState({ loading: false, error, data: data || null });
    });
    return () => { live = false; };
  }, [token, turn]);
  const draft = useMemo(() => (state.data?.data ? draftFromData(state.data.data) : null), [state.data]);
  const back = <MoreLink back onClick={() => navigate('/coach')}>{PARTNER.title}</MoreLink>;
  if (state.loading) return <Loading label="Loading their Health Check" className="ds-loading--page" />;
  if (state.error) return <div className="cc-page"><div className="cc-col">{back}<LoadError onRetry={() => setTurn((n) => n + 1)} message={friendlyError(state.error)} /></div></div>;
  const d = state.data || {};
  if (!d.ok) return <div className="cc-page"><div className="cc-col">{back}<PageOpening title={PARTNER.title} line={PARTNER.notYours} /></div></div>;
  const line = d.status !== 'complete' ? PARTNER.notFinished : !d.shared ? PARTNER.keptPrivate : null;
  return (
    <div className="cc-page">
      <div className="cc-col">
        {back}
        <PageOpening label={d.completed_at ? when(d.completed_at) : null} title={d.client_label || PARTNER.title} line={line} />
      </div>
      {!line && draft && (
        <div className="hc-in hc-in--cards">
          <HealthCheckResults draft={draft} asOf={d.completed_at ? parseDbTimestamp(d.completed_at) : undefined} theirs sort={sort} onSort={setSort} />
        </div>
      )}
    </div>
  );
}

/** The frame round a partner's pages: the menu holds Health Checks alone, then Sign out and Privacy. */
export default function PartnerApp() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const signOut = useSignOut({ to: '/coach/sign-in' });
  const menu = useMemo(() => ({
    groups: [[{ key: 'health-checks', name: PARTNER.title, to: '/coach', current: pathname === '/coach' || pathname.startsWith('/coach/health-checks') || pathname === '/coach/send' }]],
    foot: [],
  }), [pathname]);
  return (
    <PortalFrame className="cc-app cc-partner" menu={{ ...menu, onGo: (item) => navigate(item.to), onSignOut: signOut.start, signOutBusy: signOut.busy, privacyHref: '/legal/privacy' }}>
      <header className="cc-header cc-header--frame">
        <div className="cc-header-in"><MenuButton className="cc-frame-menu" /></div>
      </header>
      <main className="cc-main" id="cc-main">
        <Routes>
          <Route index element={<List />} />
          <Route path="send" element={<Send />} />
          <Route path="health-checks/:token" element={<Results />} />
          <Route path="*" element={<Navigate to="/coach" replace />} />
        </Routes>
      </main>
      {signOut.choice}
    </PortalFrame>
  );
}
