// One function for 8 addresses (api/_router.js):
// /api/alignment-email → api/_routes/alignment-email.js
// /api/booking-email → api/_routes/booking-email.js
// /api/guest-copy → api/_routes/guest-copy.js
// /api/agreement-link → api/_routes/agreement-link.js (Phase 6b run 3: a quote's and a sponsor's link pages)
// /api/one-click → api/_routes/one-click.js (073, M29: the one-click link pages' server part)
// /api/data-export → api/_routes/data-export.js (083: Download my data's emailed link; the Friday pack 2, part 3)
// /api/complaint → api/_routes/complaint.js (088: the "Make a complaint" form; legal final, 4 Dec)
// /api/session-notice → api/_routes/session-notice.js (095: a booked, moved or cancelled call tells its client; follow-up 15)
import alignmentEmail from './_routes/alignment-email.js';
import bookingEmail from './_routes/booking-email.js';
import guestCopy from './_routes/guest-copy.js';
import agreementLink from './_routes/agreement-link.js';
import oneClick from './_routes/one-click.js';
import dataExport from './_routes/data-export.js';
import complaint from './_routes/complaint.js';
import sessionNotice from './_routes/session-notice.js';
import { route } from './_router.js';

export const config = { maxDuration: 60 };

export default route({
  'alignment-email': alignmentEmail,
  'booking-email': bookingEmail,
  'guest-copy': guestCopy,
  'agreement-link': agreementLink,
  'one-click': oneClick,
  'data-export': dataExport,
  'complaint': complaint,
  'session-notice': sessionNotice,
});
