import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Chevron, Empty, ErrorMessage, Figure, MoreLink, Row, useIsPhone } from '../../components/design';
import { useCachedLoad } from '../../lib/pageCache';
import { currentAgreement, loadHours, showsBilling } from '../../lib/coaching/agreements';
import { HOURS_CACHE, INVOICES, accountRows, invoiceList } from '../../lib/coaching/clientMoney';
import { coachingCard } from '../../lib/coaching/coachingCard';
import { GATING_ON, PLAN_WORDS, included, planLine } from '../../lib/levels';
import { askPlan, usePortalLevel } from '../../lib/plans/planClient';
import { getLocalDateKey } from '../../lib/dateFormatter';
import { useAgreements } from '../coaching/agreementData';

// My Account, Coaching (Polish 1; example-pages-25nov.html "My Account", Coaching; M28 s-acct's rows
// kept): the Your coaching card (the agreement's name, the price, then rows only, and Read the
// agreement) and, beside it, Invoices (the newest three, All invoices). A client an organisation
// funds sees who funds it and no amount. Your plan and Block of hours keep their rows under them,
// each only where there is something behind it. Replaces MyAccountMoney's rows on this page.

export default function AccountCoaching({ userId, coachName, startChat }) {
  const navigate = useNavigate();
  const phone = useIsPhone();
  const { data } = useAgreements(userId);
  const hours = useCachedLoad({ userId, name: HOURS_CACHE, load: () => loadHours(userId) });
  // Your plan, for someone whose level isn't given to them (085's my_portal_level): a coaching client, an organisation
  // seat or a coach never sees a plan to choose (paid-plans-and-legal.md, Part 1).
  const lv = usePortalLevel(GATING_ON ? userId : null);
  const choosesPlan = GATING_ON && lv.known && !included(lv);
  const running = Boolean(lv.own?.gives && ['active', 'cancelling', 'past_due'].includes(lv.own.status));
  const [manageProblem, setManageProblem] = useState(null);
  const [managing, setManaging] = useState(false);
  const manage = async () => {
    if (managing) return;
    setManaging(true);
    setManageProblem(null);
    const answer = await askPlan('manage', {}, lv);
    if (answer.ok) { window.location.assign(answer.url); return; }
    setManaging(false);
    setManageProblem(answer.message);
  };
  const today = getLocalDateKey();
  const version = currentAgreement(data.agreements);
  const card = coachingCard(version, new Date().getFullYear(), today, coachName);
  const seesInvoices = showsBilling(data);
  const invoices = seesInvoices ? invoiceList(data.invoices, today) : [];
  const more = accountRows({
    hasAgreement: false,
    seesInvoices: false,
    // B58/B51: someone whose coaching includes a level but who also pays for a plan of their own still reaches Your plan
    // (its renewal day and the 14 days), named by the plan they pay for.
    planLine: choosesPlan ? planLine(lv.level) : (GATING_ON && running ? planLine(lv.own.level) : null),
    hours: Array.isArray(hours.data) ? hours.data : [],
  });

  return (
    <div className="acct-coaching">
      <div className="ds-grid2">
        {card ? (
          <Card className="acct-your-coaching" label="Your coaching" labelAs="h2">
            <p className="ds-q acct-q">{card.title}</p>
            {card.figure && <Figure value={card.figure.value} unit={card.figure.unit} className="acct-fig" />}
            {card.rows.map((r) => <Row key={r.key} name={r.name} value={r.value} />)}
            <div className="acct-card-link"><MoreLink onClick={() => navigate(card.to)}>Read the agreement</MoreLink></div>
          </Card>
        ) : (
          <Card className="acct-your-coaching" label="Your coaching">
            <Empty>{`Your coaching agreement shows here once ${coachName || 'your coach'} sends it.`}</Empty>
          </Card>
        )}
        <Card className="acct-invoices" label={INVOICES.title}>
          {version?.fundedBy ? <Empty>{INVOICES.funded(version.fundedBy)}</Empty>
            : invoices.length ? (
              <>
                {/* B252 (cycle 25; Stripe's customer portal has Pay on the row): an invoice still to settle carries Settle my
                    invoice on its own row, Stripe's secure page in a new tab, never a page further on. */}
                {invoices.slice(0, 3).map((inv) => (
                  <div key={inv.id} className="acct-inv">
                    <Row name={inv.number} value={inv.overdue ? `${inv.meta}, ${INVOICES.overdue.toLowerCase()}` : inv.meta} />
                    {!inv.settled && /^https:\/\//.test(inv.url || '') && (
                      <div className="acct-inv-settle"><Button variant="outline" aria-label={`${INVOICES.settle}, ${inv.number}`} onClick={() => window.open(inv.url, '_blank', 'noopener,noreferrer')}>{INVOICES.settle}</Button></div>
                    )}
                  </div>
                ))}
                <div className="acct-card-link"><MoreLink onClick={() => navigate('/my-account/invoices')}>All invoices</MoreLink></div>
              </>
            ) : <Empty>{INVOICES.none}</Empty>}
        </Card>
      </div>
      {(more.length > 0 || (GATING_ON && running) || (phone && coachName && startChat)) && (
        <Card className="acct-more">
          {more.map((r) => <Row key={r.key} name={r.title} sub={r.meta} value={<Chevron direction="right" />} onClick={() => navigate(r.to)} />)}
          {/* Manage my plan opens Stripe's own customer portal: change card, switch plan or cancel. */}
          {GATING_ON && running && <Row name={PLAN_WORDS.manage} value={<Chevron direction="right" />} onClick={manage} />}
          {manageProblem && <ErrorMessage>{manageProblem}</ErrorMessage>}
          {/* Chat to the coach: in the header on a laptop, here on a phone. */}
          {phone && coachName && startChat && <Row name={`Chat to ${coachName}`} onClick={startChat} />}
        </Card>
      )}
    </div>
  );
}
