# The best tool's step count for each job

Working rules 2 and 11 (Tim, 7 Dec 2026): every job is held to its best tool, and a scenario fails when it takes more
steps than that tool. These are the counts the scenario runner holds the portal to (`benchmarks.mjs`, `BEST`; the
benchmarks test fails if the two disagree). Each is counted from the tool's own help article's steps, written out
below so anyone can count again. They are Claude's counts of 7 Dec 2026 from those articles, not timed walks of the
tools themselves: **Tim, please check the five marked ⚑ against the tools as you use them**; a different count is a
one-line change in `benchmarks.mjs`.

**What a step is**, the same for the portal and the best tool: one click or tap; one box typed into, however long the
words; one press of Enter. A pick from a list is two (open it, choose); a search box is two (type, choose). Reaching
the page where the job starts isn't counted for either (the client list, the calendar, the invoices list, To-dos).

| Part | Best tool | Steps | Counted as | Source |
|---|---|---|---|---|
| Add a client (`add`) | Pipedrive, Add person (fewer than HubSpot's Create contact, which has first and last name boxes), with Google Calendar's time zone search for the zone | 3 + 1 email + 2 organisation + 1 phone + 2 second email + 2 zone + 1 traveller | "+ Person" (1), Name (1), Save (1); Email (1); Organisation by search (2); Phone (1); a second email by "+ Add one more" and typing (2); the zone by search (2); a traveller's tick (1) | support.pipedrive.com, "How can I add a contact?"; support.google.com/calendar/answer/37064 ("Use Google Calendar in different time zones") ⚑ |
| Engagement, agreement and invoicing (`setup`) | Stripe Billing (a subscription or invoice from a saved price on the customer) and DocuSign (send from a template) | 6 DocuSign + 5 Stripe; + 2 for a start date that isn't today (a workshop's day always is, as it's picked: B453, cycle 34); + 5 for a split (a second subscription); + 4 for a deposit then the rest (a second invoice); + 1 for a new paying organisation's billing email (NEXT.md 10 Dec 12:22, 3c: Stripe can't email a new customer without one; since B433 each scenario's organisation is new; picked, not typed, where one is on record). Pro bono: 6 (DocuSign alone) | DocuSign: Start (1), Use a template (1), the template (1), name (1), email (1), Send (1). Stripe: Create subscription (1), the price by search (2), Email invoice (1), Create (1) | support.docusign.com, "Send an envelope using a template"; docs.stripe.com/billing/subscriptions/create ("Create a subscription in the Dashboard") ⚑ |
| Book a session (`book`) | Google Calendar, an event with a guest and Zoom | 8; + 1 for a length other than an hour; + 1 for a place (in person, or the phone number); + 1 for each of Google's own month presses to a day in a later month | Click the slot (1), More options (1), title (1), guest by search (2), Add Zoom Meeting (1), Save (1), Send to guests (1); Next month (1 a month from the month it opens on; NEXT.md 9 Dec 18:22, booking 0002, 0014, 0022 and 0029) | support.google.com/calendar/answer/72143 ("Create an event"), answer/37033 ("Invite people to your event") |
| Move it (`move`) | Google Calendar | 5 | Open the event (1), its date or time by the picker (2), Save (1), Send the update (1) | support.google.com/calendar/answer/37118 ("Change or delete an event") |
| Cancel it (`cancel`) | Google Calendar, and its Undo | 3; + 1 to Undo it | Open the event (1), Delete (1), Send the cancellation or Don't send (1: Google asks the two as two buttons, so not telling the guests is the same one press, B483); Undo in the "Event deleted" bar (1), which puts the event back and sends nothing | support.google.com/calendar/answer/37118 |
| Send an invoice (`invoice`) | Stripe Invoicing, Create invoice | 6; + 2 for a due date other than 30 days; + 2 for each extra line; + 6 for a split (a second invoice) | Create invoice (1), the customer by search (2), the item by search, its price and currency with it (2), Send invoice (1) | docs.stripe.com/invoicing/dashboard ("Create an invoice") ⚑ |
| Put it right (`correction`) | Stripe Dashboard | Refund in full 3, part refund 4, void 4, credit note 6 | Refund: open the payment (1), Refund (1), the amount for a part (1), Refund (1). Void: open (1), More (1), Void invoice (1), confirm (1). Credit note: open (1), Create credit note (1), amount (1), reason (2), Issue (1) | docs.stripe.com/refunds; docs.stripe.com/invoicing/overview#void; docs.stripe.com/invoicing/dashboard/credit-notes ⚑ |
| Add a to-do (`todo`) | Todoist, Quick Add; from the calendar, Google Calendar's task at a time | 3, whatever it holds; 4 from the calendar | Quick Add (q) (1), the words with the date, time, repeat ("every monday", "every! 2 weeks"), priority (p1 to p4) and #project or @label typed in (1), Enter (1). From the calendar (cycle 6): click the slot (1), Task (1), the title (1), Save (1), since a calendar holds events and tasks and Todoist has no events to choose between | todoist.com/help/articles/use-task-quick-add-in-todoist; todoist.com/help/articles/introduction-to-dates-and-time; support.google.com/calendar/answer/106237 ("Create and manage tasks in Google Calendar") ⚑ |
| Choose a time zone (`zone`) | Google Calendar's time zone search | 2 where it's chosen; 1 to read it where it's only shown | Type the place (1), choose it (1) | support.google.com/calendar/answer/37064 ⚑ |

The time zone set's booking surface counts 1 to read the suggestions; the session panel counts 1 (open it). A
session's time on a chosen day (the days across the clocks changing) is Google Calendar's own event, **5 and one for
each of Google's month presses** (`zoneOwnTimeBest`): Create (1), the date by its picker (open 1, the day 1, Next month
once a month from the month it opens on, as Book a session counts them since NEXT.md 9 Dec 18:22), the start time by its
picker (open 1, choose 1). **B439 (cycle 33; NEXT.md 10 Dec 07:22 point 3) corrected this from 4.** The 4 was counted
for main's "Choose my own time" (the link, the date by its picker, the time) and left out opening Book a call, which
the suggestions' own count of 1 includes, and Google's month presses, which `book` counts; so every one of the 48 days
across a clock change failed by that one step whatever the portal did (it had 8 to 16 steps before cycle 6's month list,
5 since: Book a coaching session, the months, the month, the day, the time). On Tue 2 Nov 2027, seen from December 2026,
Google takes 5 + 11 = 16 and the portal 5. Google also never shows the guest's own time without the event's Time zone and
its search (3 more), which the count leaves out, so the portal is held to less than Google really takes.
