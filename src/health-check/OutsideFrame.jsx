import BoldCrosshair from '../components/design/BoldCrosshair';
import './outside.css';

// The outside Health Check's own page frame (M7b version 52.2, 27 Nov; the
// 25 Nov example pages' public booking page): the page colour edge to edge,
// one column (720px with 56px sides on a laptop, 20px on a phone), the
// crosshair at its top left as a link to the website, then the page. Used by
// the welcome, the email and code screen, the example report, the results and
// the loading screen. The guided steps keep the shared focus mode
// (HealthCheckTool); everything here is scoped to .hc-out (outside.css), so
// nothing in the signed-in portal changes.
//
//   width: 'book' (480px: the email and code screen), 'wide' (560px: the
//          welcome) or 'full' (the column: results and the example report)
// `sender`: who sent the link (075's alignment_sender, "Adie sent you this."), on the crosshair's own row, so it takes no
// height (the welcome's Begin stays in view on a small phone, health-check.md rule 4).
export default function OutsideFrame({ children, markHref, markLabel, width = 'full', className = '', sender = null }) {
  return (
    <div className={`hc-out ${className}`.trim()}>
      <main className="hc-out-pg">
        <div className="hc-out-col">
          <div className={sender ? 'hc-out-markrow' : undefined}>
            {/* Straight in from a coach's link (186): no link off the page, so nothing opens a new tab on a shared screen. */}
            {markHref ? (
              <a className="hc-out-mark" href={markHref} target="_blank" rel="noopener noreferrer" aria-label={markLabel}>
                <BoldCrosshair size={28} />
              </a>
            ) : <span className="hc-out-mark" aria-hidden="true"><BoldCrosshair size={28} /></span>}
            {sender && <p className="hc-out-sender">{sender}</p>}
          </div>
          <div className={`hc-out-body hc-out-body--${width}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}
