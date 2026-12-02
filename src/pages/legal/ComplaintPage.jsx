import { useContext, useRef, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { Button, PageOpening, TextBox, TextField } from '../../components/design';
import MistakeLine from '../../components/agreements/MistakeLine';
import LinkFrame, { LinkMessage } from '../agreementLink/LinkFrame';
import { BackLink } from '../../components/ui/DiscardLink';
import { CONTACT_EMAIL } from '../../content/legalContact';
import { apiFetch } from '../../lib/readShare';
import { COMPLAINT_MAX } from '../../lib/email/complaintEmails';
import { useNavigate, useLocation } from 'react-router-dom';
import './complaint.css';

// Make a complaint (legal final, 4 Dec 2026; the legal audit's M2: the Data (Use and Access) Act 2025's complaints duty).
// /make-a-complaint, no sign-in needed (a guest or a Health Check respondent may use it too), the outside frame, the
// device's light or dark. A name, an email and what happened; one main button. The server (api/_routes/complaint.js)
// emails it to us and sends the sender an acknowledgement, from the live site only; elsewhere the page says nothing went.
// The Privacy Policy, the Terms and the Data Storage Notice link here.

export const COMPLAINT_WORDS = Object.freeze({
  label: 'Complaints',
  title: 'Make a complaint',
  line: 'Tell us what went wrong, and we’ll look into it and tell you the outcome.',
  name: 'What’s your name?',
  email: 'What’s your email?',
  words: 'What happened?',
  example: 'e.g. I asked for a copy of my data on 3 November and haven’t heard back.',
  send: 'Send my complaint',
  needName: 'Type your name to carry on.',
  needEmail: 'Type your email address to carry on.',
  needWords: 'Tell us what happened to carry on.',
  tooLong: `Keep it under ${COMPLAINT_MAX.toLocaleString('en-GB')} characters.`,
  offline: 'That needs a connection, so try again when you’re back online.',
  failed: `That didn’t send. Try again in a moment, or write to ${CONTACT_EMAIL}.`,
  sentTitle: 'Your complaint has reached us',
  sentLine: 'We’ve emailed you to say so, and we’ll tell you the outcome once we’ve looked into it.',
  sentNoAck: 'We’ll email you once we’ve looked into it.',
  previewTitle: 'Nothing was sent',
  previewLine: 'This is a preview, so complaints are sent only from the live site.',
  writeInstead: `Email ${CONTACT_EMAIL} instead`,
  backToPolicy: 'Back to the Privacy Policy',
});
const W = COMPLAINT_WORDS;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ComplaintPage() {
  const auth = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => (typeof auth?.user?.email === 'string' ? auth.user.email : ''));
  const [words, setWords] = useState('');
  const [website, setWebsite] = useState('');
  const [need, setNeed] = useState(null); // { field, line }
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(null); // 'sent' | 'sent-no-ack' | 'preview'
  const busy = useRef(false);
  const cameFromPortal = location.key !== 'default';

  if (done === 'preview') {
    return (
      <LinkMessage title={W.previewTitle} line={W.previewLine}>
        <p className="cl-say"><a className="ds-link" href={`mailto:${CONTACT_EMAIL}`}>{W.writeInstead}</a></p>
      </LinkMessage>
    );
  }
  if (done) {
    return (
      <LinkMessage title={W.sentTitle} line={done === 'sent' ? W.sentLine : W.sentNoAck}>
        <p className="cl-say"><a className="ds-link" href="/legal/privacy">{W.backToPolicy}</a></p>
      </LinkMessage>
    );
  }

  const send = async () => {
    if (!name.trim()) { setNeed({ field: 'name', line: W.needName }); return; }
    if (!EMAIL.test(email.trim())) { setNeed({ field: 'email', line: W.needEmail }); return; }
    if (!words.trim()) { setNeed({ field: 'words', line: W.needWords }); return; }
    if (words.trim().length > COMPLAINT_MAX) { setNeed({ field: 'words', line: W.tooLong }); return; }
    if (busy.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setProblem(W.offline); return; }
    busy.current = true;
    setNeed(null);
    setProblem(null);
    try {
      const res = await apiFetch('/api/complaint', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), words: words.trim(), website }),
      });
      const answer = await res.json().catch(() => null);
      // No server here (a developer's machine or the local stand-in: a page that isn't the API's own answer to a 404):
      // nothing could be sent. A server error is never taken for that (the functionality tester).
      if (!answer) { if (res.status === 404 && !import.meta.env.PROD) setDone('preview'); else setProblem(W.failed); return; }
      if (answer.ok && answer.sent === false) { setDone('preview'); return; }
      if (answer.ok) { setDone(answer.acknowledged === false ? 'sent-no-ack' : 'sent'); return; }
      setProblem(typeof answer.message === 'string' && answer.message ? answer.message : W.failed);
    } catch {
      setProblem(W.failed);
    } finally {
      busy.current = false;
    }
  };

  const mistake = (field) => (need?.field === field ? <MistakeLine>{need.line}</MistakeLine> : null);
  return (
    <LinkFrame>
      <div className="lg-back">{cameFromPortal ? <BackLink onClick={() => navigate(-1)} /> : <BackLink to="/legal/privacy" />}</div>
      <PageOpening label={W.label} title={W.title} line={W.line} />
      <form className="lg-form" noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div>
          <TextField label={W.name} autoComplete="name" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setNeed(null); }} />
          {mistake('name')}
        </div>
        <div>
          <TextField label={W.email} type="email" autoComplete="email" value={email} maxLength={254} onChange={(e) => { setEmail(e.target.value); setNeed(null); }} />
          {mistake('email')}
        </div>
        <div>
          <TextBox label={W.words} placeholder={W.example} value={words} onChange={(v) => { setWords(v); setNeed(null); }} />
          {need?.field === 'words' ? mistake('words') : words.trim().length > COMPLAINT_MAX && <MistakeLine>{W.tooLong}</MistakeLine>}
        </div>
        {/* People never see this box; a robot filling it is told it went, and nothing is sent. */}
        <input className="ds-sr lg-trap" name="lg-leave-empty" aria-hidden="true" tabIndex={-1} autoComplete="new-password" value={website} onChange={(e) => setWebsite(e.target.value)} />
        {problem && <MistakeLine>{problem}</MistakeLine>}
        <div className="lg-acts"><Button variant="primary" type="submit">{W.send}</Button></div>
      </form>
    </LinkFrame>
  );
}
