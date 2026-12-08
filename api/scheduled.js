// One function for 4 addresses (api/_router.js):
// /api/billing-nightly → api/_routes/billing-nightly.js
// /api/billing-settle → api/_routes/billing-settle.js (127: Mark as settled once its Undo has had its time)
// /api/coach-reminders → api/_routes/coach-reminders.js
// /api/workshop-emails → api/_routes/workshop-emails.js
import billingNightly from './_routes/billing-nightly.js';
import billingSettle from './_routes/billing-settle.js';
import coachReminders from './_routes/coach-reminders.js';
import workshopEmails from './_routes/workshop-emails.js';
import { route } from './_router.js';

export const config = { maxDuration: 300 };

export default route({
  'billing-nightly': billingNightly,
  'billing-settle': billingSettle,
  'coach-reminders': coachReminders,
  'workshop-emails': workshopEmails,
});
