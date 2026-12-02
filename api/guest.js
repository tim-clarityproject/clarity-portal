// One function for 6 addresses (api/_router.js):
// /api/alignment-email → api/_routes/alignment-email.js
// /api/booking-email → api/_routes/booking-email.js
// /api/guest-copy → api/_routes/guest-copy.js
// /api/agreement-link → api/_routes/agreement-link.js (Phase 6b run 3: a quote's and a sponsor's link pages)
// /api/one-click → api/_routes/one-click.js (073, M29: the one-click link pages' server part)
// /api/data-export → api/_routes/data-export.js (083: Download my data's emailed link; the Friday pack 2, part 3)
import alignmentEmail from './_routes/alignment-email.js';
import bookingEmail from './_routes/booking-email.js';
import guestCopy from './_routes/guest-copy.js';
import agreementLink from './_routes/agreement-link.js';
import oneClick from './_routes/one-click.js';
import dataExport from './_routes/data-export.js';
import { route } from './_router.js';

export const config = { maxDuration: 60 };

export default route({
  'alignment-email': alignmentEmail,
  'booking-email': bookingEmail,
  'guest-copy': guestCopy,
  'agreement-link': agreementLink,
  'one-click': oneClick,
  'data-export': dataExport,
});
