import { useCallback, useEffect, useState } from 'react';
import { Button, Sheet, useToast } from '../../components/design';
import { dayKeyWords, dayOfInstant, todayIn } from '../../lib/time/index.js';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { copyText } from '../../lib/oneClick/copy';
import { copyGuestLink, emailGuestLink, endGuestLink, GUEST_WORDS, guestShareText, loadGuestLinks, loadHealthCheckLinks } from '../../lib/coach/guestLinks';
import { TextLink, useCoachPortal } from './parts';

// The tools sent: their reads and row actions (the Friday pack, part 3; 078; CM, 116), for each person's Tools sent (SendTool.jsx).

/** The day a link runs out, on the coach's own clock ("Mon 1 Mar", with its year outside this one: "Mon 1 Mar 2027"), or null. */
export const runsOut = (iso) => {
  const d = iso ? parseDbTimestamp(iso) : null;
  const key = d && !Number.isNaN(d.getTime()) ? dayOfInstant(d) : null;
  return key ? dayKeyWords(key, { year: true, today: todayIn() }) : null;
};

/** Copy link and code, Email it and End this link for one link, with the confirm. */
export function useGuestLinkActions({ onChanged }) {
  const toast = useToast();
  const { coach } = useCoachPortal() || {};
  const [ending, setEnding] = useState(null); // the link, while End this link asks once
  const copy = async (link) => {
    const got = await copyGuestLink(link.link_id);
    if (!got.ok) { toast.error(got.message); onChanged?.(); return; }
    const words = guestShareText({ tool: got.tool, url: got.url, code: got.code, coachName: coach?.full_name || '', coachFirst: coach?.display_first_name || '' });
    if (await copyText(words)) toast.show(GUEST_WORDS.copiedBoth);
    else toast.error('That didn’t copy. Try again.');
  };
  // Email it (CM): the server emails the link and code to the email on the person's record.
  const email = async (link) => {
    const got = await emailGuestLink(link.link_id);
    if (!got.ok) { toast.error(got.message); return; }
    if (got.sent) { toast.show(GUEST_WORDS.emailed(link.for_name || '')); onChanged?.(); } else toast.show(GUEST_WORDS.notEmailedHere);
  };
  const endNow = async () => {
    const link = ending;
    setEnding(null);
    const done = await endGuestLink(link.link_id);
    if (!done.ok) { toast.error(done.message); return; }
    toast.show('Link ended.');
    onChanged?.();
  };
  const confirm = (
    <Sheet open={Boolean(ending)} onClose={() => setEnding(null)} title={GUEST_WORDS.endTitle}
      footer={<div className="cc-panel-foot"><TextLink onClick={() => setEnding(null)}>Keep it</TextLink><Button variant="primary" onClick={endNow}>End this link</Button></div>}>
      <p className="cc-quiet">{GUEST_WORDS.endLine(ending?.for_name || '')}</p>
    </Sheet>
  );
  return { copy, email, end: setEnding, confirm };
}

/** Reads one person's (or every) tool sent, with a reload. */
export function useGuestLinks({ profileId = null, leadId = null, personId = null } = {}) {
  const [state, setState] = useState({ loading: true, links: [], message: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    loadGuestLinks({ profileId, leadId, personId }).then((got) => {
      if (live) setState({ loading: false, links: got.links, message: got.ok ? null : got.message });
    });
    return () => { live = false; };
  }, [profileId, leadId, personId, turn]);
  return { ...state, reload: useCallback(() => setTurn((n) => n + 1), []) };
}


/** The coach's Health Check links (follow-up 14, item 5; 094), with a reload; none before 094. Each person's Tools sent lists those sent to their email. */
export function useHealthCheckLinks() {
  const [links, setLinks] = useState([]);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    loadHealthCheckLinks().then((got) => { if (live) setLinks(got.links); });
    return () => { live = false; };
  }, [turn]);
  return { links, reload: useCallback(() => setTurn((n) => n + 1), []) };
}
