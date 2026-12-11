import { useCallback, useEffect, useState } from 'react';
import { Button, Card, ControlRow, Sheet, useToast } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { dayKeyWords, dayWords, clockWords, todayIn } from '../../lib/time/index.js';
import { bookingLinkPausedWords } from '../../lib/coaching/pausedBooking';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { possessive } from '../../lib/possessive';
import { quoteNumber } from '../../lib/agreements/quote';
import { shownInvoiceNumber } from '../../lib/billing/money';
import { copiedWords, copyText, invoiceShareText, makeLink, signerLink } from '../../lib/oneClick/copy';
import { Line, TextLink } from './parts';

// Links to send (M29's "Coach: Copy link", Tim approved 30 Nov 2026): on a client's page, a card with Copy link on every
// row, each row saying where it stands (settled, signed, opened, the date). Each link opens one thing for the client
// with no sign-in (073); the emails carry the same links. The invoice's link is Stripe's own page, copied with the
// words for WhatsApp. Session summary links can be switched off for the client.

const when = (iso, zone) => (iso ? dayWords(parseDbTimestamp(iso), zone) : null);

/** Where a link stands, from its own row: "Opened Tue 1 Dec", "Signed Fri 27 Nov", "Booked Mon 30 Nov". */
function linkState(row, zone) {
  if (!row) return null;
  const done = { signed: 'Signed', booked: 'Booked', moved: 'Moved', cancelled: 'Cancelled' }[row.done];
  if (done && row.done_at) return `${done} ${when(row.done_at, zone)}`;
  if (row.last_opened_at) return `Opened ${when(row.last_opened_at, zone)}`;
  return null;
}

export default function LinksToSend({ profile, first, coachFirst, zone, onDetails }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [off, setOff] = useState(Boolean(profile.summary_links_off));
  const [ending, setEnding] = useState(null); // { id, what } while End this link asks once
  const load = useCallback(async () => {
    const id = profile.id;
    const [links, invoices, agreements, next, summary, me] = await Promise.all([
      supabase.from('one_click_links').select('id, kind, target_id, opened_at, last_opened_at, done, done_at, created_at, ended_at, expires_at').eq('profile_id', id).order('created_at', { ascending: false }).limit(60),
      supabase.from('invoices').select('*').eq('profile_id', id).in('status', ['sent', 'paid']).order('created_at', { ascending: false }).limit(12),
      supabase.from('agreements').select('id, status, current_version, agreement_kind, kind, paused_from, paused_to').eq('profile_id', id).eq('kind', 'coaching').order('created_at', { ascending: false }).limit(5),
      supabase.from('coach_sessions').select('id, starts_at').eq('profile_id', id).is('outcome', null).gt('starts_at', new Date().toISOString()).order('starts_at').limit(1),
      supabase.from('coach_sessions').select('id, starts_at').eq('profile_id', id).not('recap_sent_at', 'is', null).order('starts_at', { ascending: false }).limit(1),
      supabase.from('client_profiles').select('summary_links_off').eq('id', id).maybeSingle(),
    ]);
    if (me.data) setOff(me.data.summary_links_off === true);
    const ags = agreements.data || [];
    const ids = ags.map((a) => a.id);
    const [versions, quotes] = ids.length ? await Promise.all([
      supabase.from('agreement_versions').select('id, agreement_id, version, status, sent_at, client_signed_at, send_as').in('agreement_id', ids),
      supabase.from('agreement_quotes').select('id, number, status, share_token, valid_until, agreement_id').in('agreement_id', ids).eq('status', 'sent'),
    ]) : [{ data: [] }, { data: [] }];
    const quote = (quotes.data || [])[0] || null;
    // A quote's first open, as 065 records it for its coach (agreement_link_opens).
    const opens = quote ? await supabase.from('agreement_link_opens').select('opened_at').eq('quote_id', quote.id).limit(1) : null;
    const quoteOpen = opens?.data?.[0]?.opened_at || null;
    const current = (a) => (versions.data || []).find((v) => v.agreement_id === a.id && v.version === a.current_version) || null;
    const agreement = ags.map((a) => ({ a, v: current(a) })).find(({ a, v }) => a.agreement_kind !== 'hours' && a.status !== 'cancelled' && v && ['sent', 'signed'].includes(v.status)) /* B303: a withdrawn or cancelled agreement offers no Copy link */ || null;
    const hoursAg = ags.find((a) => a.agreement_kind === 'hours' && a.status === 'signed') || null;
    setData({
      // The one to send: the newest still to settle, else the newest settled (by number, never the day the rows were made).
      links: links.data || [], invoice: (invoices.data || []).find((i) => i.status === 'sent') || invoices.data?.[0] || null, agreement, hours: hoursAg, quote, quoteOpened: quoteOpen,
      next: next.data?.[0] || null, summary: summary.data?.[0] || null, missing: Boolean(links.error), agreements: ags,
    });
  }, [profile.id]);
  useEffect(() => { load().catch(() => setData({ links: [], missing: true })); }, [load]);

  if (!data || data.missing) return null;
  const linkOf = (kind, target = null) => data.links.find((l) => l.kind === kind && (l.target_id || null) === (target || null)) || null;
  // A link still working for this row, for End this link (ended or past its day: nothing to end).
  const liveOf = (kind, target = null) => data.links.find((l) => l.kind === kind && (l.target_id || null) === (target || null) && !l.ended_at
    && (!l.expires_at || new Date(l.expires_at).getTime() > Date.now())) || null;
  const endFor = (kind, target, what) => {
    const live = liveOf(kind, target);
    return live ? <TextLink aria-label={`End the link to ${what}`} onClick={() => setEnding({ id: live.id, what })}>End this link</TextLink> : null;
  };
  const endNow = async () => {
    const e = ending;
    setEnding(null);
    const { data: ok, error } = await supabase.rpc('link_end', { p_link: e.id });
    if (error) { toast.error('That didn’t work. Try again in a moment.'); return; }
    toast.show(ok ? 'Link ended.' : 'That link had already ended.');
    load().catch(() => {});
  };
  const copy = async (kind, target, saying) => {
    const made = await makeLink(profile.id, kind, target);
    if (!made.ok) { toast.error(made.message); return; }
    // The day it runs out, never "90 days" for a link handed back with fewer left (the functionality tester, 1 Dec).
    const words = kind === 'summary' ? copiedWords(made, { summaryFor: first }) : `${copiedWords(made, { zone })}${saying ? ` ${saying}` : ''}`;
    if (await copyText(made.url)) { toast.show(words); load().catch(() => {}); } else toast.error('That didn’t copy. Try again.');
  };
  const copyWords = async (words, saying) => {
    if (await copyText(words)) toast.show(saying); else toast.error('That didn’t copy. Try again.');
  };
  const switchSummaries = async (on) => {
    const was = off;
    setOff(!on);
    const { error } = await supabase.from('client_profiles').update({ summary_links_off: !on }).eq('id', profile.id);
    if (error) { setOff(was); toast.error('That didn’t save. Check your connection and try again.'); return; }
    toast.show(on ? `Summary links are on for ${first}.` : `Summary links are off for ${first}.`);
  };

  const rows = [];
  const inv = data.invoice;
  const invWords = inv ? invoiceShareText(inv, { firstName: first, coachFirst }) : null;
  if (inv && invWords) {
    rows.push(
      <Line key="invoice" title={shownInvoiceNumber(inv) ? `Invoice ${shownInvoiceNumber(inv)}` : 'Invoice'} small={inv.status === 'paid' && inv.paid_at ? `Settled ${when(inv.paid_at, zone)}` : inv.status === 'void' || inv.voided_at ? 'Voided' : inv.due_on ? `Due ${dayKeyWords(String(inv.due_on).slice(0, 10))}` : 'Sent'}>
        <TextLink aria-label={`Copy the link to invoice ${shownInvoiceNumber(inv)}`} onClick={() => copyWords(invWords, inv.status === 'paid' ? 'Stripe’s link copied. It shows the invoice settled.' : 'Stripe’s link copied, ready to paste.')}>Copy link</TextLink>
      </Line>,
    );
  }
  if (data.quote?.share_token) {
    const q = data.quote;
    rows.push(
      <Line key="quote" title={q.number ? `Quote ${quoteNumber(q.number)}` : 'Quote'} small={(data.quoteOpened ? `Opened ${when(data.quoteOpened, zone)}` : null) || (q.valid_until ? `Open until ${dayKeyWords(String(q.valid_until).slice(0, 10))}` : 'Sent')}>
        <TextLink aria-label="Copy the link to the quote" onClick={() => copyWords(`${globalThis.location.origin}/quote/${q.share_token}`, q.valid_until ? `Link copied. It works until ${dayKeyWords(String(q.valid_until).slice(0, 10))}.` : 'Link copied.')}>Copy link</TextLink>
      </Line>,
    );
  }
  if (data.agreement) {
    const { v } = data.agreement;
    const state = v.client_signed_at ? `Signed ${when(v.client_signed_at, zone)}` : linkState(linkOf('agreement', v.id), zone) || (v.sent_at ? `Sent ${when(v.sent_at, zone)}` : 'Sent');
    rows.push(
      <Line key="agreement" title={`Coaching agreement, version ${v.version}`} small={state}>
        <span className="cc-line-actions"><TextLink aria-label={`Copy the link to ${possessive(first)} agreement`} onClick={() => copy('agreement', v.id)}>Copy link</TextLink>{endFor('agreement', v.id, `${possessive(first)} agreement`)}</span>
      </Line>,
    );
  }
  if (data.next) {
    const at = parseDbTimestamp(data.next.starts_at);
    rows.push(
      <Line key="session" title="Next coaching session" small={[`${dayWords(at, zone)}, ${clockWords(at, zone)}`, linkState(linkOf('session', data.next.id), zone)?.replace(/^./, (x) => x.toLowerCase())].filter(Boolean).join(', ')}>
        <span className="cc-line-actions"><TextLink aria-label="Copy the link to the next coaching session" onClick={() => copy('session', data.next.id, `${first} can join, move or cancel from it.`)}>Copy link</TextLink>{endFor('session', data.next.id, 'the next coaching session')}</span>
      </Line>,
    );
  }
  if (profile.status !== 'past') {
    rows.push(
      // B548 (cycle 40): while coaching is paused the booking page offers no times, so the row says so.
      <Line key="book" title="Booking page" small={bookingLinkPausedWords(data.agreements, todayIn(zone)) || linkState(linkOf('book'), zone) || 'For their next session'}>
        <span className="cc-line-actions"><TextLink aria-label={`Copy the link to ${possessive(first)} booking page`} onClick={() => copy('book', null)}>Copy link</TextLink>{endFor('book', null, `${possessive(first)} booking page`)}</span>
      </Line>,
    );
  }
  if (data.hours) {
    rows.push(
      <Line key="hours" title="Hours balance" small={linkState(linkOf('hours', data.hours.id), zone) || 'Hours only, with no money'}>
        <span className="cc-line-actions"><TextLink aria-label={`Copy the link to ${possessive(first)} hours`} onClick={() => copy('hours', data.hours.id)}>Copy link</TextLink>{endFor('hours', data.hours.id, `${possessive(first)} hours`)}</span>
      </Line>,
    );
  }
  if (data.summary && !off && profile.status !== 'past') {
    rows.push(
      <Line key="summary" title="Session summary" small={linkState(linkOf('summary'), zone) || when(data.summary.starts_at, zone)}>
        <span className="cc-line-actions"><TextLink aria-label={`Copy the link to ${possessive(first)} session summaries`} onClick={() => copy('summary', null)}>Copy link</TextLink>{endFor('summary', null, `${possessive(first)} session summaries`)}</span>
      </Line>,
    );
  }

  return (
    <>
    <Card label="Links to send" className="cc-links-card">
      {!profile.email ? (
        <Line title={`Add ${possessive(first)} email address to send links`}>
          <TextLink onClick={onDetails}>Add the email</TextLink>
        </Line>
      ) : rows}
      {profile.email && data.summary && profile.status !== 'past' && (
        <ControlRow name="Session summary links" sub={off ? `Switched off, so ${first} reads summaries in the portal only.` : `${first} can read every summary from a link while they’re your client.`}>
          <button type="button" role="switch" className="ds-switch" aria-checked={!off} aria-label="Session summary links" onClick={() => switchSummaries(off)} />
        </ControlRow>
      )}
    </Card>
      <Sheet open={Boolean(ending)} onClose={() => setEnding(null)} title="End this link?"
        footer={<div className="cc-panel-foot"><TextLink onClick={() => setEnding(null)}>Keep it</TextLink><Button variant="primary" onClick={endNow}>End this link</Button></div>}>
        <p className="cc-quiet">{`${first} will need a new one to open it.`}</p>
      </Sheet>
      {profile.email && rows.length > 0 && (
        <div className="cc-links-note">
          <p>{`Each link opens one thing for ${first}, with no sign-in.`}</p>
          <p>The emails carry the same links.</p>
        </div>
      )}
    </>
  );
}

/** B304: Copy link beside an organisation's agreement waiting for its sponsor: the link they were emailed (180). */
export function CopySignerLink({ agreementId, label, zone }) {
  const toast = useToast();
  const copy = async () => {
    const made = await signerLink(agreementId);
    if (!made.ok) { toast.error(made.message); return; }
    if (await copyText(made.url)) toast.show(copiedWords(made, { zone })); else toast.error('That didn’t copy. Try again.');
  };
  return <TextLink aria-label={label} onClick={copy}>Copy link</TextLink>;
}

/** Copy link beside one thing on its own coach screen (M29): the agreement, the hours balance. */
export function CopyLink({ profileId, kind, target = null, label, zone }) {
  const toast = useToast();
  const copy = async () => {
    const made = await makeLink(profileId, kind, target);
    if (!made.ok) { toast.error(made.message); return; }
    if (await copyText(made.url)) toast.show(copiedWords(made, { zone })); else toast.error('That didn’t copy. Try again.');
  };
  return <TextLink aria-label={label} onClick={copy}>Copy link</TextLink>;
}
