import { StrictMode, lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { loadWithReload } from '../lib/loadWithReload';
import { diag } from '../utils/diag';
import PageError from './PageError';
import '../lib/colourMode/boot.js';
import '../globalStyles';
import { ToastProvider } from '../components/design/Toast';
import { keepPlaceOnReveal } from '../lib/keepPlace';

// Anything that opens on the same page keeps your place (Tim, 13 Nov).
keepPlaceOnReveal();

// The outside Strategic Alignment Health Check as its own small page
// (health-check.html; vercel.json sends /health-check and /health-check/* here). It renders only
// the Health Check (mock-up M7b version 51), built from the portal's shared
// parts, so it loads the portal's styles and fonts (src/globalStyles.js) and
// follows the device's light or dark (src/lib/colourMode/boot.js): no
// sign-in, menu or Breathe button. The portal's own older copy of the page and
// its /health-check route were deleted on 24 Nov (Tim): this is the only one.

// Reloads once if a tab opened before a deploy asks for a file that has gone.
const HealthCheck = lazy(() => loadWithReload(() => import('./HealthCheckPage')));

// The private link carries a secret token in the path: never write it into
// the local diagnostics log (as the portal's App.jsx).
const redactHealthCheckToken = (pathname) => pathname.replace(/^(\/health-check\/).*/, '$1[token]');

const blank = <div className="ui-root" />;

function Diagnostics() {
  const location = useLocation();
  useEffect(() => {
    diag('HEALTH_CHECK_BOOT', { pathname: redactHealthCheckToken(location.pathname) });
  }, [location.pathname]);
  return null;
}

// Anything else that reaches this page goes to the portal.
function LeaveForPortal() {
  useEffect(() => { window.location.replace('/'); }, []);
  return blank;
}

// Errors here are recorded for the owner's Needs you too (full sweep item 3; migration 100), started once the page is up.
import('../lib/appErrors/capture').then((m) => m.startErrorCapture()).catch(() => {});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Diagnostics />
      <PageError>
        <ToastProvider>
        <Routes>
          {/* K60 (NEXT.md 10 Dec 22:50): the bare /health-check (and /health-check/) is the email and code screen, for
              someone who has lost their link; vercel.json sends it here too. Keyed apart, so finding the link opens
              its own address as a fresh page. */}
          <Route path="/health-check" element={<Suspense fallback={blank}><HealthCheck key="no-link" /></Suspense>} />
          <Route path="/health-check/:token" element={<Suspense fallback={blank}><HealthCheck key="link" /></Suspense>} />
          <Route path="*" element={<LeaveForPortal />} />
        </Routes>
        </ToastProvider>
      </PageError>
    </BrowserRouter>
  </StrictMode>,
);
