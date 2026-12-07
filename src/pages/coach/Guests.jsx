import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, LoadError, Loading } from '../../components/design';
import { Card, Empty, PageOpening } from '../../components/design/Blocks';
import { GUEST_WORDS, guestLinkState, guestPerson, healthCheckState, HEALTH_CHECK_TOOL } from '../../lib/coach/guestLinks';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { GuestLinkActions, SendToolPanel } from './SendTool';
import { useGuestLinkActions, useGuestLinks, useHealthCheckLinks } from './useGuestLinks';
import { Line, TextLink } from './parts';
import './people.css';

// Guests (the Friday pack, part 3; migration 078): every tool the coach has sent (the owner: everyone's, each naming
// the coach who sent it), newest first, with where each stands, the person's own page when the link was sent from one,
// Copy link and End this link; and Send a tool for someone with no page yet (their first name and email asked).
export default function Guests() {
  const navigate = useNavigate();
  const { links: toolLinks, loading, message, reload } = useGuestLinks();
  // The Health Checks sent from here (follow-up 14, item 5; 094) join the list by when they were sent. Their code is
  // never kept, so they have no Copy link or End this link.
  const { links: hcLinks, reload: reloadHc } = useHealthCheckLinks();
  const at = (v) => parseDbTimestamp(v)?.getTime() || 0;
  const links = [...toolLinks, ...hcLinks.map((h) => ({ ...h, hc: true, link_id: `hc-${h.token}` }))].sort((a, b) => at(b.created_at) - at(a.created_at));
  const [sending, setSending] = useState(false);
  const actions = useGuestLinkActions({ onChanged: reload });
  const action = <Button variant="primary" onClick={() => setSending(true)}>{GUEST_WORDS.send}</Button>;
  return (
    <div className="cc-page">
      <div className="cc-col cc-people">
        <PageOpening title={GUEST_WORDS.title} line={GUEST_WORDS.line} action={action} />
        {loading ? <Loading label="Loading the tools you’ve sent" />
          : message ? <LoadError onRetry={reload} message={message} />
            : (
              <Card label={GUEST_WORDS.label} className="cc-links-card cc-guests">
                {links.length === 0 ? (
                  <Empty>{GUEST_WORDS.none}</Empty>
                ) : links.map((l) => {
                  if (l.hc) {
                    const hcSmall = [`${HEALTH_CHECK_TOOL.label} for ${l.label}.`, healthCheckState(l), l.mine === false && l.coach_first_name ? `From ${l.coach_first_name}.` : null].filter(Boolean).join(' ');
                    return <Line key={l.link_id} title={<span className="ds-address">{l.email}</span>} small={hcSmall} />;
                  }
                  const page = l.profile_id ? `/coach/clients/${l.profile_id}` : l.lead_id ? `/coach/leads/${l.lead_id}` : null;
                  const small = [`${l.tool_label}.`, guestLinkState(l), l.mine === false && l.coach_first_name ? `From ${l.coach_first_name}.` : null].filter(Boolean).join(' ');
                  return (
                    <Line key={l.link_id} title={<span className="ds-address">{guestPerson(l)}</span>} small={small}>
                      <GuestLinkActions link={l} actions={actions}>
                        {page && <TextLink aria-label={`Open the page for ${guestPerson(l)}`} onClick={() => navigate(page)}>Open their page</TextLink>}
                      </GuestLinkActions>
                    </Line>
                  );
                })}
              </Card>
            )}
      </div>
      <SendToolPanel open={sending} onClose={() => setSending(false)} onMade={() => { reload(); reloadHc(); }} askName withHealthCheck draftKey="send-tool:guests" />
      {actions.confirm}
    </div>
  );
}
