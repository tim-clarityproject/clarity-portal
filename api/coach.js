// One function for 13 addresses (api/_router.js):
// /api/coach-billing → api/_routes/coach-billing.js
// /api/coach-calendar → api/_routes/coach-calendar.js
// /api/coach-calendar-connect → api/_routes/coach-calendar-connect.js
// /api/coach-send → api/_routes/coach-send.js
// /api/coach-invite → api/_routes/coach-invite.js
// /api/coach-auth-reset → api/_routes/coach-auth-reset.js
// /api/coach-email-in → api/_routes/coach-email-in.js
// /api/agreement-sign → api/_routes/agreement-sign.js (a client signs; the signed PDF is made and kept)
// /api/agreement-pdf → api/_routes/agreement-pdf.js (a signed agreement's kept PDF, for its client or coach)
// /api/coach-agreements → api/_routes/coach-agreements.js (Phase 6b run 3: sending, reminders, changes, cancelling)
// /api/agreement-settle → api/_routes/agreement-settle.js (Phase 6b run 3: the client's first payment at signing)
// /api/partner-health-check → api/_routes/partner-health-check.js (075: a Health Check partner sends a link)
// /api/partner-agreement → api/_routes/partner-agreement.js (092: a partner signed; the signed PDF is kept and emailed)
// /api/plan → api/_routes/plan.js (085: Choose this plan opens Stripe Checkout, Manage my plan Stripe's customer portal)
import coachBilling from './_routes/coach-billing.js';
import coachCalendar from './_routes/coach-calendar.js';
import coachCalendarConnect from './_routes/coach-calendar-connect.js';
import coachSend from './_routes/coach-send.js';
import coachInvite from './_routes/coach-invite.js';
import coachAuthReset from './_routes/coach-auth-reset.js';
import coachEmailIn from './_routes/coach-email-in.js';
import agreementSign from './_routes/agreement-sign.js';
import agreementPdf from './_routes/agreement-pdf.js';
import coachAgreements from './_routes/coach-agreements.js';
import agreementSettle from './_routes/agreement-settle.js';
import partnerHealthCheck from './_routes/partner-health-check.js';
import partnerAgreement from './_routes/partner-agreement.js';
import plan from './_routes/plan.js';
import { route } from './_router.js';

export const config = { maxDuration: 60 };

export default route({
  'coach-billing': coachBilling,
  'coach-calendar': coachCalendar,
  'coach-calendar-connect': coachCalendarConnect,
  'coach-send': coachSend,
  'coach-invite': coachInvite,
  'coach-auth-reset': coachAuthReset,
  'coach-email-in': coachEmailIn,
  'agreement-sign': agreementSign,
  'agreement-pdf': agreementPdf,
  'coach-agreements': coachAgreements,
  'agreement-settle': agreementSettle,
  'partner-health-check': partnerHealthCheck,
  'partner-agreement': partnerAgreement,
  'plan': plan,
});
