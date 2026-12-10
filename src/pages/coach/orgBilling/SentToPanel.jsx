import { useEffect, useState } from 'react';
import { Button, SlidePanel, TextField } from '../../../components/design';
import { Row, Rows } from '../../../components/design/Blocks';
import { TextLink } from '../parts';
import { Problem } from '../needsYou/panels';

// B360 (cycle 36; NEXT.md 10 Dec 17:22 answer 5, J3): who an organisation's invoice goes to, asked right on the invoice,
// as Stripe Invoicing asks for the customer's email on the invoice itself and never sends you away to find it. The
// organisation's contacts with an email (and its billing email) are picked with one tap; "Add an email" at the foot
// takes one typed. What's picked is kept on their billing details (NewInvoice's `onPick`), so it's never asked twice.
//   choices: orgInvoice.sentToChoices; current: the email it goes to now; onPick(email) resolves true once saved.

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const SENT_TO_TITLE = 'Who does this go to?';
export const ADD_EMAIL = 'Add an email';
export const USE_EMAIL = 'Use this email';

export default function SentToPanel({ open, onClose, choices = [], current = '', onPick }) {
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const none = choices.length === 0;
  useEffect(() => { if (open) { setAdding(false); setTyped(''); setProblem(null); } }, [open]);
  const showBox = adding || none;
  const pick = async (email) => {
    if (busy) return;
    setBusy(true);
    try { if (await onPick(email)) onClose(); } finally { setBusy(false); }
  };
  const addTyped = () => {
    const e = typed.trim();
    if (!EMAIL.test(e)) { setProblem('Type an email address like finance@company.com to carry on.'); return; }
    pick(e);
  };
  const now = String(current || '').toLowerCase();
  return (
    <SlidePanel open={open} onClose={onClose} title={SENT_TO_TITLE}
      footer={showBox ? <div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" aria-busy={busy || undefined} onClick={addTyped}>{USE_EMAIL}</Button></div> : null}>
      {!none && (
        <Rows label="Their contacts with an email">
          {choices.map((c) => (
            <Row key={c.key} data-sent-to={c.email} name={c.name === c.email ? <span className="ds-address">{c.email}</span> : c.name}
              sub={c.name === c.email ? c.sub || undefined : <><span className="ds-address">{c.email}</span>{c.sub ? ` · ${c.sub}` : ''}</>}
              value={c.email.toLowerCase() === now ? 'Chosen' : undefined}
              aria-current={c.email.toLowerCase() === now ? 'true' : undefined}
              onClick={() => pick(c.email)} label={`Send it to ${c.name === c.email ? c.email : `${c.name}, ${c.email}`}`} />
          ))}
        </Rows>
      )}
      {!showBox && <div className="cc-acts"><TextLink aria-expanded={false} aria-controls="cc-sent-to-add" onClick={() => setAdding(true)}>{ADD_EMAIL}</TextLink></div>}
      {showBox && (
        <div className="cc-field" id="cc-sent-to-add" data-part="add-email">
          <TextField label="What’s their email?" type="email" inputMode="email" autoComplete="off" value={typed} maxLength={320} autoFocus={!none || undefined}
            onChange={(e) => { setTyped(e.target.value); setProblem(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }} />
          <Problem>{problem}</Problem>
        </div>
      )}
    </SlidePanel>
  );
}
