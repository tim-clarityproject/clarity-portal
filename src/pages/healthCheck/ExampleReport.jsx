import { useState } from 'react';
import { EXAMPLE } from '../../health-check/example';
import HealthCheckResults from './HealthCheckResults';
import './healthCheck.css';

// The example report's own content (M7b "Example report"): Tessaline
// Partners, an invented private equity firm, read only. The page around it gives the Back link, the
// title and the button that starts a Health Check.
export const EXAMPLE_META = [`${EXAMPLE.org}, ${EXAMPLE.team}`, EXAMPLE.date];

// cards: the reference cards of M7b version 52.2 (outside and inside alike). meta: false when the page shows the
// meta line itself (inside the portal it is the page opening's line).
export default function ExampleReport({ onEdit, cards = false, meta = true }) {
  const [sort, setSort] = useState('att');
  return (
    <>
      {meta && <div className={cards ? 'hc-meta hc-meta--open' : 'hc-meta'}>{EXAMPLE_META.map((m) => <span key={m}>{m}</span>)}</div>}
      <div className="hc-example-intro">
        {EXAMPLE.intro.map((line) => <p key={line}>{line}</p>)}
      </div>
      <HealthCheckResults draft={EXAMPLE.draft} asOf={EXAMPLE.asOf} theirs sort={sort} onSort={setSort} onExampleEdit={onEdit} cards={cards} />
    </>
  );
}
