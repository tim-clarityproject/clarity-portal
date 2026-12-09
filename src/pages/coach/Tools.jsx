import { useEffect, useMemo, useRef, useState } from 'react';
import { Loading, PageOpening, SearchField, useToast } from '../../components/design';
import { Card, Empty, Row, Rows } from '../../components/design/Blocks';
import { supabase } from '../../lib/supabase';
import { copyText } from '../../lib/copyText.js';
import { TOOLS } from '../../lib/navigation';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { dayKeyWords, dayOfInstant, deviceZone, todayIn } from '../../lib/time/index.js';
import { coachZoneOf } from '../../lib/coach/calendar';
import { STRAIGHT_IN_TOOLS, linkLine, searchTools } from '../../lib/guest/straightIn';
import { TextLink, useCoachPortal } from './parts';

// Tools (NEXT.md 9 Dec 17:55, Tim's Need; migration 175): every guest tool with Copy link beside it, found by typing,
// so a link is in Tim's clipboard within 30 seconds of deciding to use a tool on a call. Each tool has one standing
// link per coach (Calendly's own-link model, coach_tool_links), so nothing has to be made first; each opening of it is
// a fresh private copy (StraightIn.jsx). Copy link puts "Here's the link: …" on the clipboard, ready for Zoom's chat,
// and the row says Copied. Under it, the work people saved through these links (coach_tool_saves; the owner sees
// every coach's).
//
// The Tools button on Today and on a session's page opens this page (ToolsLink).

const TIME = { grow: TOOLS.grow?.time, 'give-feedback': TOOLS.fb?.time, 'prepare-conversation': TOOLS.prep?.time };
const COPIED_MS = 4000;

export default function Tools() {
  const toast = useToast();
  const { settings } = useCoachPortal();
  const zone = coachZoneOf(settings, deviceZone());
  const [links, setLinks] = useState(null); // [{ tool, link_path }] | 'problem'
  const [saves, setSaves] = useState(null);
  const [find, setFind] = useState('');
  const [copied, setCopied] = useState(null); // { tool, line }
  const findRef = useRef(null);
  const timer = useRef(0);

  useEffect(() => {
    let live = true;
    supabase.rpc('coach_tool_links').then(({ data, error }) => { if (live) setLinks(error || !Array.isArray(data) ? 'problem' : data); });
    supabase.rpc('coach_tool_saves', { p_email: null, p_limit: 50 }).then(({ data, error }) => { if (live) setSaves(error || !Array.isArray(data) ? [] : data); });
    return () => { live = false; window.clearTimeout(timer.current); };
  }, []);
  useEffect(() => { findRef.current?.focus(); }, []);

  const shown = useMemo(() => searchTools(STRAIGHT_IN_TOOLS, find), [find]);
  const pathOf = (tool) => (Array.isArray(links) ? links.find((l) => l.tool === tool)?.link_path : null);
  const copy = async (t) => {
    const path = pathOf(t.tool);
    if (!path) return;
    const line = linkLine(`${window.location.origin}${path}`);
    if (await copyText(line)) {
      setCopied({ tool: t.tool, line });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), COPIED_MS);
    } else {
      toast.error('That didn’t copy. Select it and copy it yourself.');
      setCopied({ tool: t.tool, line, failed: true });
    }
  };
  const today = todayIn(zone);
  const when = (iso) => {
    const d = iso ? parseDbTimestamp(iso) : null;
    const key = d && !Number.isNaN(d.getTime()) ? dayOfInstant(d, zone) : null;
    return key ? dayKeyWords(key, { year: true, today }) : '';
  };

  return (
    <div className="cc-page cc-tools-page">
      <div className="cc-col">
        <PageOpening title="Tools" />
        <SearchField ref={findRef} label="Find a tool" placeholder="Find a tool" value={find} onChange={setFind} className="cc-tools-find" />
        <Card label="Tools" className="cc-part cc-tools-card">
          {links === null ? <Loading label="Loading your tools" /> : links === 'problem' ? (
            <p className="cc-quiet">Your tool links didn’t load. Check your connection and try again.</p>
          ) : shown.length === 0 ? <Empty>{`No tool matches “${find.trim()}”.`}</Empty> : (
            <Rows>
              {shown.map((t) => (
                <Row
                  key={t.tool}
                  name={t.label}
                  sub={TIME[t.tool]}
                  value={copied?.tool === t.tool && !copied.failed
                    ? <span className="cc-tools-copied" role="status">Copied</span>
                    : <TextLink aria-label={`Copy the link to ${t.label}`} onClick={() => copy(t)}>Copy link</TextLink>}
                />
              ))}
            </Rows>
          )}
          {copied && <p className="cc-note cc-tools-line"><span className="ds-address">{copied.line}</span></p>}
        </Card>
        <Card label="Saved from your links" className="cc-part cc-tools-saved">
          {saves === null ? <Loading label="Loading saved work" /> : saves.length === 0 ? (
            <Empty>Nothing has been saved from your links yet.</Empty>
          ) : (
            <Rows>
              {saves.map((s) => (
                <Row key={s.id} name={s.title || s.tool_label} sub={[s.tool_label, s.email, when(s.updated_at || s.created_at)].filter(Boolean).join(' · ')} />
              ))}
            </Rows>
          )}
        </Card>
      </div>
    </div>
  );
}
