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
export default function OutsideFrame({ children, markHref, markLabel, width = 'full', className = '' }) {
  return (
    <div className={`hc-out ${className}`.trim()}>
      <main className="hc-out-pg">
        <div className="hc-out-col">
          <a className="hc-out-mark" href={markHref} target="_blank" rel="noopener noreferrer" aria-label={markLabel}>
            <BoldCrosshair size={28} />
          </a>
          <div className={`hc-out-body hc-out-body--${width}`}>{children}</div>
        </div>
      </main>
    </div>
  );
}
