import { Chevron } from '../../../components/design';
import { Card, Row, Rows } from '../../../components/design/Blocks';
import FactRow from './FactRow';
import './money.css';

// "Where it is" (M28 v6 "sent"; cycle 4, B38): Sent, Opened, Signed and Settled as fact rows, then the reminder line and
// the day it runs out. The Sent page shows it, and the agreement's own page shows the same card while the agreement
// waits to be signed, as DocuSign shows an envelope's history on the envelope, with a row to the Sent page (`onOpen`).
export default function WhereItIs({ where, onOpen = null, openName = null }) {
  if (!where) return null;
  return (
    <>
      <Card label="Where it is" data-where-it-is="">
        <Rows label="Where it is">
          {where.rows.map((r) => <FactRow key={r.label} name={r.label} value={r.value} />)}
          {onOpen && <Row name={openName} value={<Chevron direction="right" />} onClick={onOpen} className="cc-money-go" data-action="open-sent" />}
        </Rows>
      </Card>
      {(where.note || where.expiry) && (
        <div className="cc-money-notes">
          {where.note && <p className="cc-money-note">{where.note}</p>}
          {where.expiry && <p className="cc-money-note">{where.expiry}</p>}
        </div>
      )}
    </>
  );
}
