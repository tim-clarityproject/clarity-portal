import { useState } from 'react';
import { Button, ErrorMessage, InlineChoice, SlidePanel, TextField, useToast } from '../../components/design';
import { AddLink, Card, Empty, Row, Rows } from '../../components/design/Blocks';
import { copyText } from '../../lib/oneClick/copy';
import { emailItHref, emailLooksRight, GUEST_WORDS, guestLinkState, guestShareText, HEALTH_CHECK_TOOL, makeGuestLink, makeHealthCheckLink, SENDABLE_TOOLS, toolOf } from '../../lib/coach/guestLinks';
import { Line, TextLink, useCoachPortal } from './parts';
import { useGuestLinkActions, useGuestLinks } from './useGuestLinks';

// Send a tool (the Friday pack, part 3; migration 078): a coach sends one guest tool to one person, from a client's
// page, a lead's page or Guests. Nothing is emailed here: Make the link makes it, and the link and its access code are
// shown once in the panel to copy, as a Health Check partner's Send does (PartnerApp.jsx). Each link's row has Copy
// link (the link and the code together, in the one-click links' words) while it's open, and End this link with one
// confirm (LinksToSend.jsx). The database decides whose person a coach may send to (078's guest_link_make).

const optionOf = (t) => ({ value: t.tool, label: t.label, hint: t.time });
const TOOL_OPTIONS = SENDABLE_TOOLS.map(optionOf);
// Guests also offers the Strategic Alignment Health Check (follow-up 14, item 5): the outside link with its code.
const WITH_HEALTH_CHECK = [...TOOL_OPTIONS, optionOf(HEALTH_CHECK_TOOL)];

/** The actions at a link's row end: Copy link while it can be copied, End this link while it's open. */
export function GuestLinkActions({ link, actions, children = null }) {
  const tool = link.tool_label || 'the tool';
  if (!children && !link.can_copy && !link.open) return null;
  return (
    <span className="cc-line-actions">
      {children}
      {link.can_copy && <TextLink aria-label={`Copy the link and code to ${tool}`} onClick={() => actions.copy(link)}>{GUEST_WORDS.copyBoth}</TextLink>}
      {link.open && <TextLink aria-label={`End the link to ${tool}`} onClick={() => actions.end(link)}>End this link</TextLink>}
    </span>
  );
}

/**
 * The panel that makes a link: which tool, their email (and first name, from Guests), then Make the link; once made,
 * the link and its access code, shown once to copy.
 */
export function SendToolPanel({ open, onClose, onMade, profileId = null, leadId = null, email = '', name = '', askName = false, withHealthCheck = false, draftKey }) {
  const toast = useToast();
  const { coach } = useCoachPortal() || {};
  const [f, setF] = useState({ tool: null, email, name, label: '' });
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  // Each opening starts afresh (set while drawing, as React suggests, rather than in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setF({ tool: null, email, name, label: '' }); setProblem(null); setMade(null); }
  }
  const make = async () => {
    if (busy) return;
    if (!f.tool) { setProblem({ at: 'tool', text: 'Choose a tool to carry on.' }); return; }
    const hc = f.tool === HEALTH_CHECK_TOOL.tool;
    if (hc && !f.label.trim()) { setProblem({ at: 'label', text: 'Type the organisation’s name to carry on.' }); return; }
    if (askName && !f.name.trim()) { setProblem({ at: 'name', text: 'Type their first name to carry on.' }); return; }
    if (!f.email.trim()) { setProblem({ at: 'email', text: 'Type their email to carry on.' }); return; }
    if (!emailLooksRight(f.email)) { setProblem({ at: 'email', text: 'That email doesn’t look right. Check it and try again.' }); return; }
    setProblem(null);
    setBusy(true);
    try {
      const got = hc
        ? await makeHealthCheckLink({ label: f.label, email: f.email, firstName: f.name })
        : await makeGuestLink({ tool: f.tool, email: f.email, name: f.name || null, profileId, leadId });
      if (!got.ok) { setProblem({ at: 'make', text: got.message }); return; }
      setMade(got.link);
      onMade?.();
    } finally { setBusy(false); }
  };
  const words = made ? guestShareText({ tool: made.tool, url: made.url, code: made.code, coachName: coach?.full_name || '', coachFirst: coach?.display_first_name || '' }) : '';
  const copy = async () => {
    if (await copyText(words)) toast.show(GUEST_WORDS.copiedBoth); else toast.error('That didn’t copy. Select it and copy it yourself.');
  };
  if (made) {
    const hcMade = made.tool === HEALTH_CHECK_TOOL.tool;
    const first = f.name.trim().split(/\s+/)[0] || '';
    const sentTo = f.email.trim();
    // "Email it to Sam" (20:18, item 3): the coach's own mail app with the same words, while the Portal hasn't emailed it.
    const emailIt = sentTo && !(hcMade && made.emailed)
      ? <TextLink className="cc-email-it" data-href={emailItHref({ email: sentTo, subject: made.tool_label || toolOf(made.tool)?.label || 'Your link', body: words })}
          onClick={(e) => { globalThis.location.href = e.currentTarget.dataset.href; }}>{GUEST_WORDS.emailIt(first || sentTo)}</TextLink>
      : null;
    return (
      <SlidePanel open={open} onClose={onClose} title={GUEST_WORDS.made}
        footer={<div className="cc-panel-foot cc-panel-foot--end"><TextLink onClick={onClose}>Done</TextLink>{emailIt}<Button variant="primary" onClick={copy}>{GUEST_WORDS.copyBoth}</Button></div>}>
        <Rows>
          <Row name={made.tool_label || 'Tool'} sub={<span className="ds-address">{made.url}</span>} />
          <Row name="Access code" sub={made.code} />
        </Rows>
        {hcMade && <p className="cc-note">{made.emailed ? GUEST_WORDS.hcSent(first) : GUEST_WORDS.hcNotEmailed}</p>}
      </SlidePanel>
    );
  }
  return (
    <SlidePanel open={open} onClose={onClose} title={GUEST_WORDS.send} draftKey={draftKey}
      footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" aria-busy={busy || undefined} onClick={make}>{GUEST_WORDS.make}</Button></div>}>
      <div className="cc-field">
        <InlineChoice label={GUEST_WORDS.whichTool} form="rows" options={withHealthCheck ? WITH_HEALTH_CHECK : TOOL_OPTIONS} value={f.tool} onChange={(v) => { setF({ ...f, tool: v }); setProblem(null); }} />
        {problem?.at === 'tool' && <ErrorMessage>{problem.text}</ErrorMessage>}
      </div>
      {f.tool === HEALTH_CHECK_TOOL.tool && (
        <div className="cc-field">
          <TextField label={GUEST_WORDS.whichOrganisation} value={f.label} maxLength={120} autoComplete="off" onChange={(e) => { setF({ ...f, label: e.target.value }); setProblem(null); }} />
          {problem?.at === 'label' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </div>
      )}
      {askName && (
        <div className="cc-field">
          <TextField label={GUEST_WORDS.theirName} value={f.name} maxLength={60} autoComplete="off" onChange={(e) => { setF({ ...f, name: e.target.value }); setProblem(null); }} />
          {problem?.at === 'name' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </div>
      )}
      <div className="cc-field">
        <TextField label={GUEST_WORDS.theirEmail} type="email" inputMode="email" autoComplete="off" value={f.email} maxLength={254} onChange={(e) => { setF({ ...f, email: e.target.value }); setProblem(null); }} />
        {problem?.at === 'email' && <ErrorMessage>{problem.text}</ErrorMessage>}
      </div>
      {problem?.at === 'make' && <ErrorMessage>{problem.text}</ErrorMessage>}
    </SlidePanel>
  );
}

/**
 * Tools sent, on a client's or a lead's page: that person's guest links, each with where it stands, Copy link and End
 * this link, and the head's square add, "Send a tool".
 */
export default function SendTool({ profileId = null, leadId = null, first = '', email = '' }) {
  const { links, loading, message, reload } = useGuestLinks({ profileId, leadId });
  const [sending, setSending] = useState(false);
  const actions = useGuestLinkActions({ onChanged: reload });
  if (message && !links.length) return null; // before 078 is on the database, or not theirs: nothing to show
  return (
    <>
      <Card label={GUEST_WORDS.label} className="cc-links-card cc-tools-sent" add={<AddLink label={GUEST_WORDS.addSquare} haspopup="dialog" onClick={() => setSending(true)} />}>
        {!loading && links.length === 0 && <Empty>{GUEST_WORDS.noneFor(first)}</Empty>}
        {links.map((l) => (
          <Line key={l.link_id} title={l.tool_label} small={[guestLinkState(l), l.mine === false && l.coach_first_name ? `From ${l.coach_first_name}.` : null].filter(Boolean).join(' ')}>
            <GuestLinkActions link={l} actions={actions} />
          </Line>
        ))}
      </Card>
      <SendToolPanel open={sending} onClose={() => setSending(false)} onMade={reload} profileId={profileId} leadId={leadId} email={email || ''} name={first || ''}
        draftKey={`send-tool:${profileId || leadId || 'new'}`} />
      {actions.confirm}
    </>
  );
}
