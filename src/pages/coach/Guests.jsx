import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, LoadError, Loading } from '../../components/design';
import { Card, Empty, PageOpening } from '../../components/design/Blocks';
import { GUEST_WORDS, guestLinkState, guestPerson } from '../../lib/coach/guestLinks';
import { GuestLinkActions, SendToolPanel } from './SendTool';
import { useGuestLinkActions, useGuestLinks } from './useGuestLinks';
import { Line, TextLink } from './parts';
import './people.css';

// Guests (the Friday pack, part 3; migration 078): every tool the coach has sent (the owner: everyone's, each naming
// the coach who sent it), newest first, with where each stands, the person's own page when the link was sent from one,
// Copy link and End this link; and Send a tool for someone with no page yet (their first name and email asked).
export default function Guests() {
  const navigate = useNavigate();
  const { links, loading, message, reload } = useGuestLinks();
  const [sending, setSending] = useState(false);
  const actions = useGuestLinkActions({ onChanged: reload });
  const action = <Button variant="primary" onClick={() => setSending(true)}>{GUEST_WORDS.send}</Button>;
  return (
    <div className="cc-page">
      <div className="cc-col cc-people">
        <PageOpening label="Your guest links" title={GUEST_WORDS.title} line={GUEST_WORDS.line} action={action} />
        {loading ? <Loading label="Loading the tools you’ve sent" />
          : message ? <LoadError onRetry={reload} message={message} />
            : (
              <Card label={GUEST_WORDS.label} className="cc-links-card cc-guests">
                {links.length === 0 ? (
                  <Empty>{GUEST_WORDS.none}</Empty>
                ) : links.map((l) => {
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
      <SendToolPanel open={sending} onClose={() => setSending(false)} onMade={reload} askName draftKey="send-tool:guests" />
      {actions.confirm}
    </div>
  );
}
