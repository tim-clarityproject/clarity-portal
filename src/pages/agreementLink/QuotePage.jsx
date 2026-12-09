import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Checkbox, Label, MoreLink, PageOpening, TextBox } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { isOnline } from '../../lib/connection';
import { isAsk } from '../../lib/agreements/asks';
import { moneyText } from '../../lib/agreements/currency';
import { extras as extrasOf } from '../../lib/agreements/pricing';
import {
  QUOTE_WORDS, hasBreakPoint, includedList, optionLine, optionName, optionsOf, outcomesList, payChoices, quoteFor, withOption,
} from '../../lib/agreements/quoteOptions';
import { LINK_WORDS, QUOTE_TITLE, sendChangeWords } from '../../lib/coaching/clientMoney';
import { clientAsk, isLive } from '../../lib/coaching/clientAsk';
import { Frame } from '../coach/BookingPublic';
import MistakeLine from '../../components/agreements/MistakeLine';
import '../coach/coach.css';
import '../coach/booking.css';
import '../coaching/clientAgreement.css';
import '../oneClick/oneClick.css';

// A quote's page (M29, approved by Tim on 30 Nov 2026 at 14:13; decisions part 13, 14:14): /quote/:token, a web page
// with no account needed, built like the one-click link pages (the booking page's frame: the crosshair, a small grey
// line, the title, one black button, light or dark by the device). A single column like a letter, one thing per
// section, plain word labels and no numbers or boxes: A note from Tim (the coach's own words, signed with their first
// name), Desired outcomes (the client's own), What's included (the value as a list; the Health Check only when ticked),
// Choose your option (only when the coach lets them choose, a tick on the chosen one; with one option it reads Your
// investment), Add if you'd like (only when the coach offers extras), Return on investment and a client's words (each
// only when the coach switches it on), Terms (the first-month break point and the open-until date), Your first session,
// then Accept my quote, which leads straight into signing by the agreement's own link (073), and Ask Tim a question.
// Opening it records the first open for the coach (065's quote_open); the page never says so. An expired quote, one
// already accepted, or a link that doesn't work each says so in one calm line.

// What the preview's buttons say instead of acting.
const PREVIEW_ONLY = 'This is a preview, so nothing is accepted or sent from it.';

/** One thing per section: its plain label, then what it holds. */
function Section({ label, id, children, first = false }) {
  return (
    <section className={`oc-qsec${first ? ' oc-qsec--first' : ''}`} aria-labelledby={id}>
      <Label as="h2"><span id={id}>{label}</span></Label>
      {children}
    </section>
  );
}

/** Answer boxes with a tick on the chosen one (Choose your option, and how to settle). */
function Picks({ labelledBy, items, value, onPick }) {
  return (
    <div className="oc-picks" role="radiogroup" aria-labelledby={labelledBy}>
      {items.map((o) => {
        const on = value === o.key;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={on} className={`ds-answer ds-answer--box oc-pick${on ? ' is-on' : ''}`} onClick={() => onPick(o.key)}>
            <span className="oc-pick-tick" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m3.5 8.5 3 3 6-7" /></svg></span>
            <span className="oc-pick-words">
              <span>{o.name}</span>
              {o.line && <small>{o.line}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const List = ({ items }) => <ul className="oc-qlist">{items.map((x) => <li key={x}>{x}</li>)}</ul>;
const paragraphs = (s) => String(s || '').split(/\n+/).map((p) => p.trim()).filter(Boolean);

function Calm({ line, children }) {
  return (
    <Frame message>
      <PageOpening title={QUOTE_TITLE} />
      <p className="cc-quiet oc-say" role="status">{line}</p>
      {children}
    </Frame>
  );
}

// `preview` (fix list 4, item cc): the coach's own preview of a quote still being written, from the builder's "See the
// quote": the same page the client will read, from the draft's own words; nothing is fetched, opened or sent from it.
export default function QuotePage({ preview = null }) {
  const { token } = useParams();
  const [quote, setQuote] = useState(preview || undefined); // undefined while loading, null for a link that doesn't work
  const [loadProblem, setLoadProblem] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [option, setOption] = useState('main');
  // B183: how the client settles, asked here when they can choose (in full with 5% off, or the plan), never assumed.
  const [pay, setPay] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(null); // 'needsAccount'
  const [asking, setAsking] = useState(false);
  const [askNeed, setAskNeed] = useState(null);
  const [askSent, setAskSent] = useState(false);
  // B248: the question in the shared growing TextBox (rule 18); B225: its words are kept until they've gone.
  const [askText, setAskText] = useState('');
  const [askWait, setAskWait] = useState(null);

  useEffect(() => {
    if (preview) return undefined;
    let live = true;
    if (!isOnline()) { setLoadProblem(LINK_WORDS.offline); return undefined; }
    supabase.rpc('quote_open', { p_token: String(token || '') }).then((res) => {
      if (!live) return;
      if (res.error) { setLoadProblem(LINK_WORDS.didntLoad); return; }
      setQuote(res.data && typeof res.data === 'object' ? res.data : null);
    }).catch(() => { if (live) setLoadProblem(LINK_WORDS.didntLoad); });
    return () => { live = false; };
  }, [token, preview]);
  useEffect(() => { if (!preview) document.title = `${QUOTE_WORDS.title}, The Clarity Project`; }, [preview]);

  const terms = useMemo(() => {
    const t = quote?.terms && typeof quote.terms === 'object' ? quote.terms : {};
    return { ...t, currency: t.currency || quote?.currency || 'GBP' };
  }, [quote]);
  const coachFirst = quote?.coach_first || terms.coachFirst || '';

  // Accepting goes straight on to signing by the agreement's own link (073). Before 073, or with no email on file, the
  // older way: the portal's signing page, or the line about setting up an account.
  const goSign = (a) => {
    if (/^[0-9a-f]{64}$/.test(String(a?.linkToken || ''))) { window.location.assign(`/l/${a.linkToken}`); return true; }
    if (a?.versionId && !a.needsAccount) { window.location.assign(`/coaching/agreement/${a.versionId}`); return true; }
    return false;
  };
  const accept = async () => {
    if (preview) { setProblem(PREVIEW_ONLY); return; }
    if (busy) return;
    if (!isOnline()) { setProblem(LINK_WORDS.offline); return; }
    const ways = payChoices(option === 'main' ? terms : withOption(terms, option), chosen);
    if (ways.length && !ways.some((w) => w.value === pay)) { setProblem(QUOTE_WORDS.payFirst); return; }
    setBusy(true);
    setProblem(null);
    const a = await clientAsk('link', 'quote_accept', { token, extras: chosen, choice: ways.length ? pay : null, option });
    setBusy(false);
    if (!a.ok) { setProblem(a.message); return; }
    if (!goSign(a)) setDone('needsAccount');
  };

  if (loadProblem) return <Calm line={loadProblem} />;
  if (quote === undefined) return <Frame message><div role="status" aria-label="Loading" /></Frame>;
  if (!quote) return <Calm line={LINK_WORDS.notFound} />;
  if (quote.state === 'expired') return <Calm line={LINK_WORDS.quoteExpired(coachFirst)} />;
  if (quote.state === 'accepted') {
    return (
      <Calm line="You’ve accepted this quote. Your agreement is ready to sign.">
        {problem && <MistakeLine>{problem}</MistakeLine>}
        <div className="oc-acts"><Button variant="primary" className="cc-book-go" aria-busy={busy || undefined} onClick={accept}>Read and sign</Button></div>
      </Calm>
    );
  }
  if (done === 'needsAccount') return <Calm line={LINK_WORDS.needsAccount} />;

  // Ask a question (B248: the shared TextBox, which grows; rule 18), sent to the coach in the portal. One a minute per
  // quote is held by the server; a second within the minute is joined to the first notice (B225), so nothing typed is
  // lost and nothing is said in coral but a real mistake.
  const sendQuestion = async () => {
    const words = askText.trim();
    setAskNeed(null);
    setAskWait(null);
    if (!words) { setAskNeed('Type your question to send it.'); return; }
    if (preview) { setAskNeed(PREVIEW_ONLY); return; }
    if (!isOnline()) { setAskNeed(LINK_WORDS.offline); return; }
    const a = isAsk('link', 'quote_question') ? await clientAsk('link', 'quote_question', { token, text: words }) : { ok: !isLive(), message: 'That didn’t send. Try again in a moment.' };
    if (!a.ok) {
      if (/Wait a minute before sending another/.test(String(a.message || ''))) { setAskWait(LINK_WORDS.questionWait); return; }
      setAskNeed(a.message);
      return;
    }
    setAskText('');
    setAskSent(a.joined ? LINK_WORDS.questionsJoined(coachFirst) : LINK_WORDS.questionSent(coachFirst));
  };

  const options = optionsOf(terms);
  const outcomes = outcomesList(terms);
  const offered = extrasOf(terms, chosen);
  const toggle = (key, on) => setChosen((list) => (on ? [...new Set([...list, key])] : list.filter((k) => k !== key)));
  const note = paragraphs(quote.personal_note || terms.personalNote);
  const roi = terms.quote?.roi?.on ? paragraphs(terms.quote.roi.text) : [];
  const said = terms.quote?.clientQuote?.on && String(terms.quote.clientQuote.text || '').trim() ? terms.quote.clientQuote : null;
  const c = terms.currency || 'GBP';
  const ways = payChoices(option === 'main' ? terms : withOption(terms, option), chosen);
  const firstName = String(coachFirst || '').trim().split(/\s+/)[0] || '';

  return (
    <Frame>
      <PageOpening label={quoteFor(terms.clientName, quote.valid_until)} title={QUOTE_WORDS.title} />
      {note.length > 0 && (
        <Section first label={QUOTE_WORDS.note(coachFirst)} id="q-note">
          <div className="oc-qletter">
            {note.map((p) => <p key={p}>{p}</p>)}
            {firstName && <p className="oc-qsig">{firstName}</p>}
          </div>
        </Section>
      )}
      {outcomes.length > 0 && <Section first={!note.length} label={QUOTE_WORDS.outcomes} id="q-outcomes"><List items={outcomes} /></Section>}
      <Section first={!note.length && !outcomes.length} label={QUOTE_WORDS.included} id="q-included"><List items={includedList(terms)} /></Section>
      <Section label={options.length > 1 ? QUOTE_WORDS.choose : QUOTE_WORDS.investment} id="q-option">
        {options.length > 1
          ? <Picks labelledBy="q-option" value={option} onPick={(k) => { setOption(k); setProblem(null); }} items={options.map((o) => ({ key: o.key, name: optionName(o), line: optionLine(o, terms) }))} />
          : <p className="oc-qp">{optionLine(options[0], terms).replace(/\.?$/, '.')}</p>}
      </Section>
      {ways.length > 0 && (
        <Section label={QUOTE_WORDS.pay} id="q-pay">
          <Picks labelledBy="q-pay" value={pay} onPick={(k) => { setPay(k); setProblem(null); }} items={ways.map((w) => ({ key: w.value, name: w.label }))} />
          {problem === QUOTE_WORDS.payFirst && <MistakeLine>{problem}</MistakeLine>}
        </Section>
      )}
      {offered.length > 0 && (
        <Section label={QUOTE_WORDS.extras} id="q-extras">
          {offered.map((e) => (
            <Checkbox key={e.key} checked={chosen.includes(e.key)} onChange={(on) => toggle(e.key, on)} after={<span className="cl-extra-amount">{moneyText(e.priceMinor || 0, c)}</span>}>{e.title}</Checkbox>
          ))}
        </Section>
      )}
      {roi.length > 0 && <Section label={QUOTE_WORDS.roi} id="q-roi">{roi.map((p) => <p key={p} className="oc-qp">{p}</p>)}</Section>}
      {said && (
        <Section label={QUOTE_WORDS.clientQuote} id="q-said">
          <p className="oc-qp">{`“${String(said.text).trim()}”`}</p>
          {String(said.by || '').trim() && <p className="cc-book-note">{String(said.by).trim()}</p>}
        </Section>
      )}
      <Section label={QUOTE_WORDS.terms} id="q-terms">
        {hasBreakPoint(terms) && <p className="cc-book-note">{QUOTE_WORDS.breakPoint}</p>}
        {quote.valid_until && <p className="cc-book-note">{QUOTE_WORDS.openUntil(quote.valid_until)}</p>}
      </Section>
      <Section label={QUOTE_WORDS.firstSession} id="q-first"><p className="cc-book-note">{QUOTE_WORDS.firstSessionLine}</p></Section>
      {problem && problem !== QUOTE_WORDS.payFirst && <MistakeLine>{problem}</MistakeLine>}
      <div className="oc-acts">
        <Button variant="primary" className="cc-book-go" aria-busy={busy || undefined} onClick={accept}>{QUOTE_WORDS.accept}</Button>
        {askSent ? (
          <p className="cc-book-note oc-after" role="status">{askSent}</p>
        ) : (
          <MoreLink bare className="oc-link" aria-expanded={asking} aria-controls="cl-quote-ask" onClick={() => { setAsking((v) => !v); setAskNeed(null); }}>{QUOTE_WORDS.ask(coachFirst)}</MoreLink>
        )}
      </div>
      {asking && !askSent && (
        <div id="cl-quote-ask" className="oc-ask">
          <TextBox label={LINK_WORDS.questionLabel} value={askText} maxLength={2000} onChange={(v) => { setAskText(v); setAskNeed(null); }} />
          {askNeed && <MistakeLine>{askNeed}</MistakeLine>}
          {askWait && <p className="cc-book-note" role="status">{askWait}</p>}
          <div className="oc-acts"><Button onClick={sendQuestion}>{sendChangeWords(coachFirst)}</Button></div>
        </div>
      )}
      <p className="cc-book-note oc-after">{QUOTE_WORDS.next}</p>
      <div className="oc-foot"><p className="oc-foot-ask">The Clarity Project LTD</p></div>
    </Frame>
  );
}
