import { useEffect, useMemo, useRef, useState } from 'react';
import { DisclosureArrow, IconButton, Loading, PageOpening, SearchField, useToast } from '../../components/design';
import { Card, Empty, Row, Rows } from '../../components/design/Blocks';
import { ToolSavedRows } from './toolSaves';
import { supabase } from '../../lib/supabase';
import { copyText } from '../../lib/copyText.js';
import { TOOLS } from '../../lib/navigation';
import { STRAIGHT_IN_TOOLS, linkLine, pickClients, savedLine, searchTools } from '../../lib/guest/straightIn';
import { TextLink, useCoachPortal } from './parts';

// Tools (NEXT.md 9 Dec 17:55, Tim's Need; migration 175): every guest tool with Copy link beside it, found by typing,
// so a link is in Tim's clipboard within 30 seconds of deciding to use a tool on a call. Each tool has one standing
// link per coach (Calendly's own-link model, coach_tool_links), so nothing has to be made first; each opening of it is
// a fresh private copy (StraightIn.jsx). Copy link puts "Here's the link: …" on the clipboard, ready for Zoom's chat,
// and the row says Copied. Under it, the work people saved through these links (coach_tool_saves; the owner sees
// every coach's).
//
// The Tools button on Today and on a session's page opens this page (ToolsLink).
//
// "For a client" (17:55 point 2; 186): pick one of the coach's clients (found by typing, names shown only once something
// is typed, so a shared screen never lists them) and Copy link copies that client's own standing link for the tool
// (coach_tool_link_for), so what they save lands on their page. The × beside "For Ava Lindqvist." goes back to the
// standing links (NEXT.md 10 Dec 00:22 answer 6: no "Anyone").

const TIME = { grow: TOOLS.grow?.time, 'give-feedback': TOOLS.fb?.time, 'prepare-conversation': TOOLS.prep?.time, 'health-check': TOOLS.hc?.time };
const COPIED_MS = 4000;

export default function Tools() {
  const toast = useToast();
  const { clients } = useCoachPortal();
  const [forClient, setForClient] = useState(null); // { id, name } | null
  const [picking, setPicking] = useState(false);
  const [who, setWho] = useState('');
  const matches = useMemo(() => pickClients(clients, who), [clients, who]);
  const [links, setLinks] = useState(null); // [{ tool, link_path }] | 'problem'
  const [saves, setSaves] = useState(null);
  const [savedOpen, setSavedOpen] = useState(false);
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
    let path = pathOf(t.tool);
    if (forClient) {
      const { data, error } = await supabase.rpc('coach_tool_link_for', { p_client: forClient.id, p_tool: t.tool });
      path = !error && data?.ok ? data.link_path : null;
      if (!path) { toast.error('That link didn’t load. Check your connection and try again.'); return; }
    }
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

  return (
    <div className="cc-page cc-tools-page">
      <div className="cc-col">
        <PageOpening title="Tools" />
        <SearchField ref={findRef} label="Find a tool" placeholder="Find a tool" value={find} onChange={setFind} className="cc-tools-find" />
        <div className="cc-tools-for" data-part="tools-for">
          {forClient ? (
            // "For Ava Lindqvist." with a × beside the name to clear it, as Google's chips do; no "Anyone" (NEXT.md 10 Dec
            // 00:22 answer 6). Cleared, Copy link gives the standing links again.
            <p className="cc-note cc-tools-forline" role="status">
              <span>{`For ${forClient.name}.`}</span>
              <IconButton className="cc-tools-clear" label={`Clear ${forClient.name}`} onClick={() => { setForClient(null); setCopied(null); }} />
            </p>
          ) : picking ? (
            <>
              <SearchField label="Find a client" placeholder="Find a client" value={who} onChange={setWho} className="cc-tools-find" autoFocus />
              {who.trim() && (matches.length ? (
                <Rows>
                  {matches.map((c) => (
                    <Row key={c.id} name={c.name} label={`For ${c.name}`} onClick={() => { setForClient({ id: c.id, name: c.name }); setPicking(false); setWho(''); setCopied(null); }} />
                  ))}
                </Rows>
              ) : <p className="cc-quiet">{`No client matches “${who.trim()}”.`}</p>)}
              <TextLink onClick={() => { setPicking(false); setWho(''); }}>Cancel</TextLink>
            </>
          ) : <TextLink aria-expanded="false" onClick={() => setPicking(true)}>For a client</TextLink>}
        </div>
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
        {/* B400 (NEXT.md 10 Dec 00:22 point 2, called B391 there): the page is found on a shared screen, so the search
            and Copy link sit alone and the saved work, with other people's objectives and emails, waits behind one
            line, opened by a tap, as Calendly keeps its booked list off the link page. Its rows are drawn only open. */}
        {Array.isArray(saves) && (
          <div className="cc-tools-saved-fold" data-part="tools-saved">
            {saves.length === 0 ? <p className="cc-quiet">Nothing has been saved from your links yet.</p> : (
              <>
                <button type="button" className="ds-more cc-tools-saved-open" aria-expanded={savedOpen} aria-controls="cc-tools-saved-rows" onClick={() => setSavedOpen((v) => !v)}>
                  <span>{savedLine(saves.length)}</span><DisclosureArrow open={savedOpen} />
                </button>
                <div id="cc-tools-saved-rows">
                  {savedOpen && <Card label="Saved from your links" className="cc-part cc-tools-saved"><ToolSavedRows saves={saves} /></Card>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

