// The best tool's step count for each part of each job (working rules 2 and 11), as a function of the scenario, so a
// scenario fails when the portal takes more. Every count, its tool and its source is written out in benchmarks.md; keep
// the two in step (tests/scenarios/benchmarks.test.mjs checks the numbers match the table).
//
// A step: one click or tap, one box typed into (any length), one press of Enter. A pick from a list is two (open, choose);
// a search box is two (type, choose). Getting to the page where the job starts isn't counted, for either side.

export const BEST = {
  // Pipedrive's Add person (fewer steps than HubSpot's Create contact, whose name is two boxes): open, Name, Save;
  // Email; Organisation by search; Phone; a second email by "+ Add one more". The zone: Google Calendar's search.
  add: { tool: 'Pipedrive, Add person (and Google Calendar\'s time zone search)', base: 3, email: 1, org: 2, phone: 1, secondEmail: 2, zone: 2, traveller: 1 },
  // Stripe Billing from the customer (Create subscription, product by search, email invoice, Create) and DocuSign's
  // Use a template (Start, Use a template, the template, name, email, Send).
  // A new paying organisation's billing email (+1; NEXT.md 10 Dec 12:22, answer 3c): Stripe can't email a new customer
  // without one either. Since B433 every Add client scenario makes its own organisation, so it is always new here; where
  // the organisation already has a contact on record the email is picked, not typed, and the +1 wouldn't apply.
  setup: { tool: 'Stripe Billing (subscription or invoice from a saved price) and DocuSign (send from a template)', docusign: 6, stripe: 5, startDate: 2, split: 5, deposit: 4, orgEmail: 1 },
  // Google Calendar: click the slot, More options, title, guest by search, add Zoom, Save, Send. Length other than the
  // default hour: drag or pick the end (1). In person: Location (1). Phone: the number in Location (1). A day in a later
  // month: Google's own "Next month" presses to reach it, one a month from the month it opens on (NEXT.md 9 Dec 18:22,
  // booking 0002, 0014, 0022 and 0029: "that's a real step in Google too"), added by the driver that knows the day.
  book: { tool: 'Google Calendar, create an event with a guest', base: 8, length: 1, location: 1, month: 1 },
  // Open the event, the time by its picker (open, pick), Save, Send the update.
  move: { tool: 'Google Calendar, change an event\'s time', base: 5 },
  // Open the event, Delete, Send the cancellation (or Don't send: the same one press, B483). Then Undo in the
  // "Event deleted" bar (1), which puts it back and tells nobody.
  cancel: { tool: 'Google Calendar, delete an event with guests (and Undo)', base: 3, undo: 1 },
  // Stripe Invoicing: Create invoice, customer by search, the price by search (amount and currency come with it), Send.
  // A due date other than the default 30 days: its picker (2). Each extra line: the price by search (2).
  invoice: { tool: 'Stripe Invoicing, Create invoice', base: 6, due: 2, line: 2, split: 6 },
  // Stripe: open the payment, Refund, (the amount for a part refund), Refund. Void: open, More, Void, confirm. Credit
  // note: open, Create credit note, amount, reason (pick), Issue.
  correction: { tool: 'Stripe Dashboard (refund, void, credit note)', refund_full: 3, refund_part: 4, void: 4, credit_note: 6, none: 0 },
  // Todoist's Quick Add: open it (q), type the words (date, time, repeat, p1 and #client all typed inline), Enter.
  // From the calendar (cycle 6, h6): Google Calendar's quick create holds events and tasks, so a task at a time is
  // click the slot, Task, the title, Save: 4 (Todoist has no events, so its 3 never makes that choice).
  todo: { tool: 'Todoist, Quick Add with natural language (from the calendar: Google Calendar, a task at a time)', base: 3, calendar: 4 },
  // Google Calendar's time zone search: type the place, choose it. B439 (cycle 33; NEXT.md 10 Dec 07:22 point 3): a
  // session's time on a chosen day (the time zone set's booking surface across the clocks changing) is Google
  // Calendar's own event: Create (1), the date by its picker (open 1, the day 1) with Google's own month presses from
  // the month it opens on (one a month, as `book` counts them, NEXT.md 9 Dec 18:22), and the start time by its picker
  // (open 1, choose 1): 5 and the presses. Google then still shows only the coach's own time: seeing the guest's needs
  // the event's Time zone and its search too (3 more), which the count leaves out, so the portal is held to less.
  zone: { tool: 'Google Calendar, time zone search', base: 2, ownTime: 5, month: 1 },
};

const v = (s, k) => s.values[k];

/** Google Calendar's own month presses from the month it opens on (today's) to a day's month: one a month, never fewer than 0. */
export function googleMonthPresses(todayKey, dayKey) {
  const a = String(todayKey || '');
  const b = String(dayKey || '');
  if (!/^\d{4}-\d{2}/.test(a) || !/^\d{4}-\d{2}/.test(b)) return 0;
  return Math.max(0, (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
}

/** B439: Google Calendar's steps to a session's time on `dayKey`, from a calendar that opens on `todayKey`'s month. */
export const zoneOwnTimeBest = (todayKey, dayKey) => BEST.zone.ownTime + BEST.zone.month * googleMonthPresses(todayKey, dayKey);

/** The best tool's steps for a part of a scenario. */
export function bestSteps(part, s) {
  const f = s.facts;
  switch (part) {
    case 'add': {
      const b = BEST.add;
      return b.base + b.email + (f.organisation ? b.org : 0) + (f.person.mobile ? b.phone : 0) + (f.person.assistantEmail ? b.secondEmail : 0) + b.zone + (f.place.away ? b.traveller : 0);
    }
    case 'setup': {
      const b = BEST.setup;
      // B453 (cycle 34): a workshop's day is never today by default, so it is a start date that isn't today (+2: the
      // picker opened, the day), as Google Calendar and Calendly ask an event's day; pro bono too, as its day is asked.
      const day = v(s, 'lifecycle') === 'mid_month_start' || v(s, 'engagement') === 'team_workshop' ? b.startDate : 0;
      if (v(s, 'payer') === 'pro_bono') return b.docusign + (v(s, 'engagement') === 'team_workshop' ? b.startDate : 0);
      const newOrg = ['organisation', 'sponsor', 'split'].includes(v(s, 'payer')) ? b.orgEmail : 0;
      return b.docusign + b.stripe + day + newOrg + (v(s, 'invoicing') === 'split_invoices' ? b.split : 0) + (v(s, 'invoicing') === 'deposit_then_rest' ? b.deposit : 0);
    }
    case 'book': {
      const b = BEST.book;
      const length = v(s, 'length') || '60';
      const mode = v(s, 'mode') || 'zoom';
      return b.base + (length !== '60' ? b.length : 0) + (mode !== 'zoom' ? b.location : 0);
    }
    case 'move': return BEST.move.base;
    case 'cancel': return BEST.cancel.base + (v(s, 'undo') === 'undo' ? BEST.cancel.undo : 0);
    case 'invoice': {
      const b = BEST.invoice;
      const due = v(s, 'due') || 'in_30';
      const pattern = v(s, 'pattern') || v(s, 'invoicing');
      if (pattern === 'not_invoiced') return 0;
      return b.base + (due !== 'in_30' ? b.due : 0) + (v(s, 'lines') === 'several' ? b.line : 0) + (pattern === 'split_invoices' ? b.split : 0);
    }
    case 'correction': return BEST.correction[v(s, 'correction') || 'none'];
    case 'todo': return v(s, 'from') === 'calendar' ? BEST.todo.calendar : BEST.todo.base;
    case 'zone': return BEST.zone.base;
    default: return null;
  }
}
