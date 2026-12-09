import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, ErrorMessage, InlineChoice, SearchField, SlidePanel, TextField, useToast } from '../../components/design';
import { AddLink, Card, Empty, Row, Rows } from '../../components/design/Blocks';
import { supabase } from '../../lib/supabase';
import { copyText } from '../../lib/oneClick/copy';
import { noteRows } from '../../lib/coach/store';
import { networkPageOf } from '../../lib/coach/networkData';
import { searchQuery } from '../../lib/coach/network';
import {
  emailGuestLink, emailLooksRight, GUEST_WORDS, guestLinkState, guestShareText, HEALTH_CHECK_TOOL, giveLeadOrganisation, healthCheckState, makeHealthCheckLink, sendGuestLink, sendHealthCheckAgain, SENDABLE_TOOLS, toolPersonFor,
} from '../../lib/coach/guestLinks';
import { notSentLine } from '../../lib/coach/notSentLine.js';
import { worksUntilLine } from './partnerLines';
import { PARTNER } from '../../content/pageLines/coach';
import { peopleToPick, personFirst } from '../../lib/coach/sendToolPeople';
import { Line, TextLink, useCoachPortal } from './parts';
import { runsOut, useGuestLinkActions, useGuestLinks, useHealthCheckLinks } from './useGuestLinks';

// Send a tool (CM; NEXT.md 7 Dec 20:30 item 9 and 8 Dec 00:35 answer 7; was the Friday pack's guest links, 078). A tool
// is sent to a PERSON, picked, never typed: from a client's, a lead's or a contact's page (its Tools sent card), from
// search ("Send a tool", which opens this panel wherever the coach is, SendToolHost) and from Leads' quick add ("Send
// them a tool"). Someone new is asked their name and email once and joins Leads ("Sent a tool"); an email that is
// already one of the coach's people sends to that person instead (116's guest_link_send and tool_person_for).
// Once made, the link and its access code are shown with "Copy link and code" (one Copy that copies everything,
// 20:18) and "Email it to Sam", which the portal's server sends (api/_routes/coach-send.js, kind 'tool_link'): from
// the no-reply address named as the coach's full name, replying to the coach, to the email on the person's record.
// The access code is kept for the coach who made the link (078's link_code), so Copy and Email it give the same code
// for as long as the link is open; nothing makes a new one.

const optionOf = (t) => ({ value: t.tool, label: t.label, hint: t.time });
const TOOL_OPTIONS = [...SENDABLE_TOOLS, HEALTH_CHECK_TOOL].map(optionOf);
const NEW = 'new';

/** The actions at a link's row end: Copy link and code, Email it, End this link, each while it can be done. */
export function GuestLinkActions({ link, actions, children = null }) {
  const tool = link.tool_label || 'the tool';
  const first = link.for_name || '';
  if (!children && !link.can_copy && !link.open) return null;
  return (
    <span className="cc-line-actions">
      {children}
      {link.can_copy && <TextLink aria-label={`Copy the link and code to ${tool}`} onClick={() => actions.copy(link)}>{GUEST_WORDS.copyBoth}</TextLink>}
      {link.can_copy && actions.email && (
        <TextLink aria-label={`${link.emailed_at ? GUEST_WORDS.emailAgain(first) : GUEST_WORDS.emailIt(first)}, ${tool}`} onClick={() => actions.email(link)}>
          {link.emailed_at ? GUEST_WORDS.emailAgain(first) : GUEST_WORDS.emailIt(first)}
        </TextLink>
      )}
      {link.open && <TextLink aria-label={`End the link to ${tool}`} onClick={() => actions.end(link)}>End this link</TextLink>}
    </span>
  );
}

/** The people to pick from as the coach types: their clients and (the owner's) leads, and contacts asked for as typed. */
function usePeople(find, open, keep) {
  // B44 (cycle 8): a record that only carries an open lead's quote is offered as the lead, never as a client.
  const { userId, pickClients: clients = [], leads = [], isOwner, todayKey, coach } = useCoachPortal() || {};
  // An associate sends to their own clients and leads (Tim, 3 Dec, 14:29; NEXT.md 8 Dec 08:35, answer 2), never anyone new.
  const ownLeads = useMemo(() => (isOwner ? leads : leads.filter((l) => l && l.coach_id === coach?.id)), [isOwner, leads, coach?.id]);
  const [contacts, setContacts] = useState([]);
  useEffect(() => {
    const typed = find.trim();
    if (!open || !isOwner || typed.length < 2) { setContacts([]); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      networkPageOf(userId, searchQuery(typed, todayKey)).then((page) => { if (live) setContacts(page.rows || []); }).catch(() => { if (live) setContacts([]); });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [find, open, isOwner, userId, todayKey]);
  return useMemo(() => peopleToPick({ clients, leads: ownLeads, contacts, find, keep }), [clients, ownLeads, contacts, find, keep]);
}

/**
 * The panel that sends a tool. `person` ({ kind: 'client' | 'lead' | 'contact', id, name, email, organisation }) when
 * opened from their page; otherwise "Who is it for?" picks one (or Someone new, the owner's: `newName` starts there
 * with the name typed in quick add).
 */
export function SendToolPanel({ open, onClose, onMade, person = null, newName = '', draftKey }) {
  const toast = useToast();
  const { coach, userId, isOwner, pickClients: clients = [], leads = [], organisations = [] } = useCoachPortal() || {};
  // An associate sends only to their own clients and leads: with none yet, the panel says so rather than "No one matches".
  const noClients = !isOwner && !clients.some((c) => !c.merged_into) && !leads.some((l) => l && l.coach_id === coach?.id && !l.merged_into && !l.won_at && !l.cold_at);
  const [find, setFind] = useState('');
  const [who, setWho] = useState(null); // a person's key, or NEW
  const [picked, setPicked] = useState(null); // the person picked
  const [f, setF] = useState({ tool: null, name: '', email: '', label: '' });
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const [emailedTo, setEmailedTo] = useState(null);
  // Each opening starts afresh (set while drawing, as React suggests, rather than in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFind(''); setWho(person ? person.key || person.id : (newName ? NEW : null)); setPicked(null); setF({ tool: null, name: newName || '', email: '', label: person?.organisation || '' });
      setProblem(null); setMade(null); setEmailedTo(null);
    }
  }
  const people = usePeople(find, open && !person && !made, picked);
  const chosen = person || (who && who !== NEW ? picked : null);
  const isNew = who === NEW;
  const first = isNew ? personFirst(f.name) : chosen?.first || personFirst(chosen?.name);
  // A lead or contact with no email on their record gives it here once; a client's is their sign-in, in their details.
  const needsEmail = isNew || (chosen && !chosen.email && chosen.kind !== 'client');
  const clientNoEmail = chosen && !chosen.email && chosen.kind === 'client';
  const hc = f.tool === HEALTH_CHECK_TOOL.tool;

  const refreshLead = async (leadId) => {
    if (!leadId || !userId) return;
    const { data } = await supabase.from('coach_leads').select('*').eq('id', leadId).maybeSingle();
    if (data) noteRows(userId, [['coach_leads', data]]);
  };

  const make = async () => {
    if (busy) return;
    if (!who) { setProblem({ at: 'who', text: 'Choose who it’s for to carry on.' }); return; }
    if (isNew && !f.name.trim()) { setProblem({ at: 'name', text: 'Type their name to carry on.' }); return; }
    if (clientNoEmail) { setProblem({ at: 'who', text: GUEST_WORDS.noEmailClient(first) }); return; }
    if (needsEmail && !f.email.trim()) { setProblem({ at: 'email', text: 'Type their email to carry on.' }); return; }
    if (needsEmail && !emailLooksRight(f.email)) { setProblem({ at: 'email', text: 'That email doesn’t look right. Check it and try again.' }); return; }
    if (!f.tool) { setProblem({ at: 'tool', text: 'Choose a tool to carry on.' }); return; }
    if (hc && !f.label.trim()) { setProblem({ at: 'label', text: 'Type the organisation’s name to carry on.' }); return; }
    setProblem(null);
    setBusy(true);
    try {
      const ids = chosen ? { profileId: chosen.kind === 'client' ? chosen.id : null, leadId: chosen.kind === 'lead' ? chosen.id : null, personId: chosen.kind === 'contact' ? chosen.id : null } : {};
      if (hc) {
        // The Health Check is the outside Health Check's own link (094): someone new joins Leads first, as a tool does.
        let leadId = null;
        if (isNew) {
          const p = await toolPersonFor({ name: f.name, email: f.email });
          if (!p.ok) { setProblem({ at: 'make', text: p.message }); return; }
          leadId = p.madeLead ? p.leadId : null;
          // B229: the organisation it's for goes with the lead it makes.
          if (leadId) await giveLeadOrganisation(leadId, f.label, organisations);
        }
        const got = await makeHealthCheckLink({ label: f.label, email: chosen?.email || f.email, firstName: first });
        if (!got.ok) { setProblem({ at: 'make', text: got.message }); return; }
        if (leadId) { await refreshLead(leadId); toast.show(GUEST_WORDS.madeLead(first)); }
        setMade({ ...got.link, first });
        onMade?.();
        return;
      }
      const got = await sendGuestLink({ tool: f.tool, ...ids, name: isNew ? f.name : null, email: needsEmail ? f.email : null });
      if (!got.ok) { setProblem({ at: 'make', text: got.message }); return; }
      if (got.leadId) await refreshLead(got.leadId);
      if (got.madeLead) toast.show(GUEST_WORDS.madeLead(first));
      setMade({ ...got.link, first: got.link.for_name || first });
      onMade?.();
    } finally { setBusy(false); }
  };
  const words = made ? guestShareText({ tool: made.tool, url: made.url, code: made.code, coachName: coach?.full_name || '', coachFirst: coach?.display_first_name || '' }) : '';
  const copy = async () => {
    if (await copyText(words)) toast.show(GUEST_WORDS.copiedBoth); else toast.error('That didn’t copy. Select it and copy it yourself.');
  };
  const emailIt = async () => {
    if (busy || !made?.link_id) return;
    setBusy(true);
    try {
      const got = await emailGuestLink(made.link_id);
      if (!got.ok) { setProblem({ at: 'email-it', text: got.message }); return; }
      setProblem(null);
      // Said once, in the panel's own line (no toast over its buttons). B190 (cycle 23): the else was inside the comment,
      // so a send the server didn't make showed nothing.
      if (got.sent) { setEmailedTo(made.first || ''); onMade?.(); } else setProblem({ at: 'email-it', text: notSentLine(got, GUEST_WORDS.notEmailedHere), calm: true });
    } finally { setBusy(false); }
  };

  if (made) {
    const hcMade = made.tool === HEALTH_CHECK_TOOL.tool;
    return (
      <SlidePanel open={open} onClose={onClose} title={GUEST_WORDS.made}
        footer={(
          <div className="cc-panel-foot cc-panel-foot--end">
            <TextLink onClick={onClose}>Done</TextLink>
            {!hcMade && made.link_id && <TextLink className="cc-email-it" aria-busy={busy || undefined} onClick={emailIt}>{emailedTo !== null ? GUEST_WORDS.emailAgain(made.first) : GUEST_WORDS.emailIt(made.first)}</TextLink>}
            <Button variant="primary" onClick={copy}>{GUEST_WORDS.copyBoth}</Button>
          </div>
        )}>
        <Rows>
          <Row name={made.tool_label || 'Tool'} sub={<span className="ds-address">{made.url}</span>} />
          <Row name="Access code" sub={made.code} />
          {made.expires_at && <Row name="Works until" sub={runsOut(made.expires_at)} />}
        </Rows>
        {hcMade && <p className="cc-note">{made.emailed ? GUEST_WORDS.hcSent(made.first) : GUEST_WORDS.hcNotEmailed}</p>}
        {emailedTo !== null && <p className="cc-note" role="status">{GUEST_WORDS.emailed(emailedTo)}</p>}
        {problem?.at === 'email-it' && (problem.calm ? <p className="cc-note" role="status">{problem.text}</p> : <ErrorMessage>{problem.text}</ErrorMessage>)}
      </SlidePanel>
    );
  }

  const whoOptions = [...people.list.map((p) => ({ value: p.key, label: p.name, hint: p.kindWord })), ...(isOwner ? [{ value: NEW, label: GUEST_WORDS.someoneNew }] : [])];
  return (
    <SlidePanel open={open} onClose={onClose} title={person ? GUEST_WORDS.sendTo(person.first || personFirst(person.name)) : GUEST_WORDS.send} draftKey={draftKey}
      footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" aria-busy={busy || undefined} onClick={make}>{GUEST_WORDS.make}</Button></div>}>
      {!person && (
        <div className="cc-field cc-send-who">
          <span className="cc-field-label" id="cc-send-who-label">{GUEST_WORDS.whoFor}</span>
          <SearchField label={isOwner ? GUEST_WORDS.searchPeople : GUEST_WORDS.searchMine} placeholder={isOwner ? GUEST_WORDS.searchPeople : GUEST_WORDS.searchMine} value={find}
            onChange={(v) => { setFind(v); setProblem(null); }} />
          <InlineChoice ariaLabel={GUEST_WORDS.whoFor} form="rows" options={whoOptions} value={who} onChange={(v) => { setWho(v); setPicked(v === NEW ? null : people.byKey.get(v) || null); setFind(''); setProblem(null); }} />
          {noClients ? <p className="cc-quiet">{GUEST_WORDS.noClientsYet}</p>
            : find.trim() && people.list.length === 0 && <p className="cc-quiet">{GUEST_WORDS.noMatch(find.trim())}</p>}
          {/* No "Someone new" for an associate: said once, in grey, who they can send to. */}
          {!isOwner && !noClients && <p className="cc-note" data-part="who-can">{GUEST_WORDS.associateCan}</p>}
          {problem?.at === 'who' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </div>
      )}
      {person && clientNoEmail && <ErrorMessage>{GUEST_WORDS.noEmailClient(first)}</ErrorMessage>}
      {isNew && (
        <div className="cc-field">
          <TextField label={GUEST_WORDS.theirName} value={f.name} maxLength={120} autoComplete="off" onChange={(e) => { setF({ ...f, name: e.target.value }); setProblem(null); }} />
          {problem?.at === 'name' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </div>
      )}
      {needsEmail && (
        <div className="cc-field">
          <TextField label={GUEST_WORDS.theirEmail} type="email" inputMode="email" autoComplete="off" value={f.email} maxLength={254} onChange={(e) => { setF({ ...f, email: e.target.value }); setProblem(null); }} />
          {problem?.at === 'email' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </div>
      )}
      <div className="cc-field">
        <InlineChoice label={GUEST_WORDS.whichTool} form="rows" options={TOOL_OPTIONS} value={f.tool} onChange={(v) => { setF({ ...f, tool: v, label: v === HEALTH_CHECK_TOOL.tool ? (f.label || chosen?.organisation || '') : f.label }); setProblem(null); }} />
        {problem?.at === 'tool' && <ErrorMessage>{problem.text}</ErrorMessage>}
      </div>
      {hc && (
        <div className="cc-field">
          <TextField label={GUEST_WORDS.whichOrganisation} value={f.label} maxLength={120} autoComplete="off" onChange={(e) => { setF({ ...f, label: e.target.value }); setProblem(null); }} />
          {problem?.at === 'label' && <ErrorMessage>{problem.text}</ErrorMessage>}
        </div>
      )}
      {problem?.at === 'make' && <ErrorMessage>{problem.text}</ErrorMessage>}
    </SlidePanel>
  );
}

/**
 * Send a tool from anywhere (CM: search's "Send a tool"): the panel opens over the page the coach is on when the
 * address's state asks for it ({ sendTool: true }), and the state is let go so Back never opens it again.
 */
export function SendToolHost() {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const asked = Boolean(location.state?.sendTool);
  useEffect(() => {
    if (!asked) return;
    setOpen(true);
    navigate(location.pathname + location.search + location.hash, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  return <SendToolPanel open={open} onClose={() => setOpen(false)} draftKey="send-tool:anywhere" />;
}

/**
 * A Health Check sent, on Tools sent (B244's leftover, NEXT.md 9 Dec 17:22 and 18:22): for whom, where it stands and,
 * while nobody has started it, "Works until Fri 8 Jan." with Send a new link: the same link with a new access code, its
 * 30 days from now (179), emailed to them by the server, or here to copy where nothing is sent. Only the coach's own
 * links (179 refuses another coach's; the owner sees an associate's without it).
 */
function HealthCheckSentRow({ link: h, onChanged }) {
  const toast = useToast();
  const { coach } = useCoachPortal() || {};
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const until = worksUntilLine(h);
  const again = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const answer = await sendHealthCheckAgain(h.token, { asCoach: true });
    setBusy(false);
    if (!answer.ok) { setProblem(answer.message); return; }
    setMade(answer);
    if (answer.emailed) toast.saved({ message: 'Sent' });
    onChanged?.();
  };
  const copy = async () => {
    const words = guestShareText({ tool: HEALTH_CHECK_TOOL.tool, url: made.link, code: made.code, coachName: coach?.full_name || '', coachFirst: coach?.display_first_name || '' });
    if (await copyText(words)) toast.show(GUEST_WORDS.copiedBoth); else toast.error('Couldn’t copy. Select it and copy it yourself.');
  };
  return (
    <>
      <Line title={HEALTH_CHECK_TOOL.label} small={[`For ${h.label}.`, healthCheckState(h), until].filter(Boolean).join(' ')}>
        {(until && h.mine !== false && !made) || (made && !made.emailed) ? (
          <span className="cc-line-actions">
            {made && !made.emailed
              ? <TextLink aria-label={`Copy the new link and code to ${HEALTH_CHECK_TOOL.label}`} onClick={copy}>{GUEST_WORDS.copyBoth}</TextLink>
              : <TextLink aria-busy={busy || undefined} aria-label={`${PARTNER.sendNew}, ${HEALTH_CHECK_TOOL.label} for ${h.label}`} onClick={again}>{PARTNER.sendNew}</TextLink>}
          </span>
        ) : null}
      </Line>
      {made && !made.emailed && <p className="cc-note" role="status">{PARTNER.againNotEmailedLine}</p>}
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
    </>
  );
}

/**
 * Tools sent, on a client's, a lead's or a contact's page: the tools sent to them, each with where it stands, Copy
 * link and code, Email it and End this link, and the Health Checks sent to their email; the head's square add sends one.
 */
// `sendOpen` and `onSendOpen` (cycle 7, h3): a page whose own action row offers Send a tool opens the panel from there,
// and the card then keeps no square add of its own (the same action once per screen). `person.first`: how the page
// names them (a lead's leadFirst), else their name's first word.
export default function SendTool({ person, part = null, sendOpen, onSendOpen }) {
  const ids = { profileId: person.kind === 'client' ? person.id : null, leadId: person.kind === 'lead' ? person.id : null, personId: person.kind === 'contact' ? person.id : null };
  const { links, loading, message, reload } = useGuestLinks(ids);
  const { links: hcAll, reload: reloadHc } = useHealthCheckLinks();
  const email = String(person.email || '').trim().toLowerCase();
  const hcLinks = email ? hcAll.filter((h) => String(h.email || '').trim().toLowerCase() === email) : [];
  const [ownSending, setOwnSending] = useState(false);
  const controlled = typeof onSendOpen === 'function';
  const sending = controlled ? Boolean(sendOpen) : ownSending;
  const setSending = controlled ? onSendOpen : setOwnSending;
  const actions = useGuestLinkActions({ onChanged: reload });
  const first = person.first || personFirst(person.name);
  // Before 078 is on the database, or not theirs: nothing to show (a page's own Send a tool still opens its panel).
  if (message && !links.length) return controlled ? <SendToolPanel open={sending} onClose={() => setSending(false)} onMade={() => { reload(); reloadHc(); }} person={person} draftKey={`send-tool:${person.id}`} /> : null;
  const none = !loading && links.length === 0 && hcLinks.length === 0;
  const rows = (
    <>
      {links.map((l) => (
        <Line key={l.link_id} title={l.tool_label}
          small={[guestLinkState(l), l.emailed_at ? GUEST_WORDS.emailedOn(runsOut(l.emailed_at)) : null, l.mine === false && l.coach_first_name ? `From ${l.coach_first_name}.` : null].filter(Boolean).join(' ')}>
          <GuestLinkActions link={{ ...l, for_name: l.for_name || first }} actions={actions} />
        </Line>
      ))}
      {hcLinks.map((h) => <HealthCheckSentRow key={`hc-${h.token}`} link={h} onChanged={reloadHc} />)}
    </>
  );
  // Inside a contact's panel (Contacts): a part of the panel, its own "Send a tool" link at its foot.
  if (part) {
    const Part = part;
    return (
      <>
        <Part title={GUEST_WORDS.label}>
          {none && <p className="cc-quiet">{GUEST_WORDS.noneFor(first)}</p>}
          {rows}
          <div className="cc-acts"><TextLink aria-haspopup="dialog" onClick={() => setSending(true)}>{GUEST_WORDS.send}</TextLink></div>
        </Part>
        <SendToolPanel open={sending} onClose={() => setSending(false)} onMade={() => { reload(); reloadHc(); }} person={person} draftKey={`send-tool:${person.id}`} />
        {actions.confirm}
      </>
    );
  }
  return (
    <>
      <Card label={GUEST_WORDS.label} className="cc-links-card cc-tools-sent" add={controlled ? undefined : <AddLink label={GUEST_WORDS.addSquare} haspopup="dialog" onClick={() => setSending(true)} />}>
        {none && <Empty>{GUEST_WORDS.noneFor(first)}</Empty>}
        {rows}
      </Card>
      <SendToolPanel open={sending} onClose={() => setSending(false)} onMade={() => { reload(); reloadHc(); }} person={person} draftKey={`send-tool:${person.id}`} />
      {actions.confirm}
    </>
  );
}
