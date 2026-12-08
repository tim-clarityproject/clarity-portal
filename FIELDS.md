# FIELDS.md: every field in The Clarity Portal

Made on 7 Dec 2026 (refine loop, lane 2; NEXT.md "7 Dec, 18:55: find every small thing without Tim looking", items 1 to 3, and "7 Dec, 19:22", item 1) by reading the code, not by walking pages. Every element in `src/**/*.jsx` that holds something a person enters, typed or picked, was read by `node scripts/check-fields.mjs --inventory` (rolldown's parser, so nothing in a comment counts), then each one was judged against the rules below. A row's id is the side's letter, the file's name and its place in the file (`C-CALENDARPANELS-07`); the guard's allowlist and BUILD-LIST.md's B-F bugs name these ids.

**Sides:** C coach, R partner (Health Check partner), P client, H the Strategic Alignment Health Check (outside and inside), G guests and visitors (one-click links, booking, quote, workshop, poll, data download, legal), S sign-in, D the shared parts every side uses, X the design gallery (development and previews only; counted, never judged). **Emails and PDFs ask for nothing:** no email template or PDF in `src/lib/email`, `src/lib/pdf` or `api/` holds a form; their links open the pages listed here.

## The rules each field is held to

1. **Nothing typed that could be picked** (CLAUDE.md, "Never make someone type what they could pick"; working rule 2): a place or time zone uses `ZoneSearch`; a time a time list (`TimePick`, 15 minutes, as Google Calendar); a date the date picker (`DatePicker` / `CalendarPopover`, the `MonthGrid picker`); a currency, length or frequency choices; a person, client or organisation search-and-pick (`WhoPicker`, `OrganisationChoice`, `OrganisationPick`, the client search).
2. **Accepts real-world data and says plainly when it's too long or wrong:** accents, apostrophes, one-word names, long text, emoji, every currency and time zone.
3. **The same kind of field uses the same component and wording everywhere.**
4. **Every list, table and search has an empty state, sorting and paging.**

## Counts

| | |
|---|---|
| Fields inventoried | **961** in 182 files (893 in 173 files of the portal itself, 68 in the design gallery) |
| By side | coach 500, client 232, shared parts 67, guests and visitors 55, sign-in 22, Health Check 12, partner 5 |
| Typed or picked (the portal’s 893) | 415 typed (words, numbers, money, contacts, and the raw date and time boxes); 478 picked (choices, pickers, switches, ticks, steppers, files) |
| Fields failing a rule | **53** fields marked Fail, in **31 bugs** below (F1 to F31; F21 and F22 are each one shared fault across many fields, F25 and F28 to F30 are wording and lists) |
| Free-text boxes with no length limit | 74 in the portal (F22) |
| Fixed lists a coach picks from | 34 (section "Fixed lists"); a coach can add to 5 of them and change 6 at all today |

## Failures, as bug rows for BUILD-LIST.md

Severity: **stops a job**, **slows it**, or **polish**. Each row's fields are marked Fail in the inventory with the bug's id.

| Id | Field | Page | Rule broken | Fix | Severity |
|---|---|---|---|---|---|
| F1 | Starts, Ends (C-CALENDARPANELS-07, -08) | Coach Calendar › an event's panel (`calendarPanels.jsx:303`) | 1: time typed into the browser's time box | `TimePick` (15-minute list) for both; Ends follows Starts as now | slows it (fixed in cycle 5: `TimePick`, T4) |
| F2 | The new time; What time? (C-SESSIONPAGE-06, C-SESSIONPARTS-02) | Coach session page › Move; session parts (`SessionPage.jsx:409`, `sessionParts.jsx:121`) | 1: time typed | `TimePick`, with the client's own zone shown beside it | slows it (fixed in cycle 5: `TimePick` and `ClientTimeLine`, T4) |
| F3 | Starts, own time (C-BOOKCALL-11) | Coach Book a call › "Another time" (`BookCall.jsx:170`) | 1: time typed | `TimePick` | slows it (fixed in cycle 5: `TimePick`, T4) |
| F4 | Day, Starts, Ends (C-CLIENTPANELS-22 to -24) | Coach Clients › Add workshop (`ClientPanels.jsx:643`) | 1: date and times typed | `DatePicker` and two `TimePick`s | slows it |
| F5 | Time, if it has one (C-TODOPARTS-07) | Coach To-dos › a to-do's panel (`todoParts.jsx:772`) | 1: time typed (quick add's chips pick it, the panel doesn't) | `TimePick`, the same as quick add's Date chip | slows it (fixed in cycle 4: `TimePick`) |
| F6 | The commit's time (P-DRAFT6PARTS-03) | Client Draft 6 tools' commit step (`Draft6Parts.jsx:35`) | 1: time typed | `TimePick` | slows it (fixed in cycle 4: `TimePick`, and the to-do keeps it, 107) |
| F7 | A workshop's date (C-WORKSHOPPAGE-03) | Coach workshop page, edit in place (`WorkshopPage.jsx:147`) | 1: date typed | `CalendarPopover` from the row | slows it |
| F8 | First day, Last day (C-SETTINGS-04, -05, -08, -09) | Coach Settings › Away, and Add cover (`Settings.jsx:200`, `:257`) | 1: dates typed | `DatePicker` with a range (Google Calendar's out of office) | slows it |
| F9 | Renews on; Expires (C-ORGANISATIONPAGE-14, -17) | Coach organisation page › a deal, a document (`OrganisationPage.jsx:390`, `:427`) | 1: dates typed | `DatePicker` | polish |
| F10 | Its day; The day (C-LEADPANELS-13, -21) | Coach Leads › next step, Add a to-do (`LeadPanels.jsx:90`, `:129`) | 1: dates typed | `DatePicker` (or quick add's day chips: today, tomorrow, next week) | slows it |
| F11 | Leaves, Lands (P-TRAVELPLAN-03, -04) | Client Travel and jet lag plan (`TravelPlan.jsx:233`) | 1: date and time typed together, in the device's zone, not the airport's | `DatePicker` plus `TimePick`, each time in its airport's zone | slows it |
| F12 | A date in a table cell; a board card's date field (C-PARTS-02, C-BOARDPAGE-04) | Coach Clients, Leads and Network tables' own date fields; Boards (`parts.jsx:278`, `BoardPage.jsx:338`) | 1: date typed | `CalendarPopover` from the cell | polish |
| F13 | Where is it?; Location; Place (C-BOOKCALL-06, C-CALENDARPANELS-17, C-CLIENTPANELS-26, C-ENGAGEMENTPARTS-21) | Coach Book a call, an event, Add workshop | 1: an in-person place typed with nothing to pick | The place box offers recent places, the client's city and the coach's office, then free text (Google Calendar's location) | polish |
| F14 | Who is it for? (C-BOOKCALL-17) | Coach Single-use link (`BookCall.jsx:274`) | 1: person typed; typing drops the client the link was made for | Search and pick from clients and leads, with "Someone new" | slows it |
| F15 | Which organisation?; Organisation (C-LEADPANELS-03, -07) | Coach Leads › Add lead, Edit details | 1, 3: organisation typed, though organisations are records since follow-up 16 | `OrganisationPick` (search, or add in place) | slows it |
| F16 | Who referred them? (C-LEADPANELS-05, -16) | Coach Leads › Add lead, Edit details | 1: referrer typed, linked to the Network only by an exact name match | Search and pick from the Network and clients, with "Someone new" | slows it |
| F17 | Which organisation? (C-SENDTOOL-02) | Coach Guests › Send a tool, the Health Check (`SendTool.jsx:97`) | 1: organisation typed | `OrganisationPick` | polish |
| F18 | Invited (C-BOOKCALL-04, C-CALENDARPANELS-18, C-CALENDARPICK-02) | Coach Book a call, an event, the calendar's quick pick | 1: guests pasted as "Name <email>" text | Google Calendar's Add guests: search clients, leads and the Network, or type an address | slows it |
| F19 | Birthday, day (C-CLIENTPAGE-01) | Coach client page › personal details (`ClientPage.jsx:118`) | 1: the day typed as a number beside a month list | One day-and-month pick (no year) | polish |
| F20 | Amounts and rates (C-FINANCES-08, -17, -23; C-FINANCESMORE-08, -17; C-INVOICESENT-02; C-NEWINVOICE-06; C-ORGBILLING-08; C-FINANCEPARTS-05; C-ENGAGEMENTPARTS-01) | Coach Finances, invoices, an organisation's billing, engagements | 3: money is typed in five different parts (`MoneyField`, `MoneyBox`, `PriceField`, `NumberField`, plain `TextField` with a "£" placeholder); some show no currency | One money field (Stripe's: the amount with its currency beside it, the coach's currency by default) everywhere | slows it |
| F21 | Every one-line `TextField` with a `maxLength` | All sides (`src/components/design/TextField.jsx`) | 2: the box stops taking letters with no word said; `TextBox` says "112 of 120" near its limit | `TextField` shows the same count as `TextBox` from 20 before its limit | polish |
| F22 | 74 free-text boxes with no `maxLength` (Limit column empty) | All sides | 2: past the database's limit the save is refused with a general error, never "Keep it under …" | A limit on each, said as `TextBox` says it; the server's refusal for length worded the same | polish |
| F23 | City or airport (D-TRAVELPLAN-01) | Client Travel and jet lag plan, Peak moments' "Where is it?" (`src/components/design/TravelPlan.jsx:322`, `src/lib/peakMoments/places.js`) | 1, 3: its own short city list, not `ZoneSearch` and `placeSearch`; Dubuque, Cedar Rapids and DBQ aren't found (sweep FK13) | The one place picker with airports (NEXT.md 18:50 and 18:58) | stops a job |
| F24 | When and where (P-TOUGHCONVERSATIONSTEP2COACHING-01; G-GUESTFEEDBACKTOOL-10) | Client and guest Give difficult feedback, the commit step | 1, 3: the commit's when is typed in a sentence; the Draft 6 tools pick a day and time | `DatePicker` and `TimePick` for when, a short box for where | slows it |
| F25 | Engagement kind's label | Coach client page, organisation page, admin client (`ENGAGEMENT_KINDS` in `src/lib/coach/model.js:235`) | 3: shown as "A set of sessions" and "Per session" where the form (`KIND_ASKS` in `engagementForm.js`) says "A set number of sessions" and "Per session: books when they like" | One list of labels, read from `KIND_ASKS` (or a short form defined beside it) | polish |
| F26 | Choices, one on each line (C-SETTINGS-25, `Settings.jsx:571`) | Coach Settings › Tags and fields › a choice field | 1, 3 (rule 30, lists are rows): options typed one per line in a textarea | Rows with Add, rename and remove (the 19:22 Notion select pattern) | polish |
| F27 | Unit (P-PERSONALOPERATINGPLANEDIT-07) | `PersonalOperatingPlanEdit.jsx` and `PersonalOperatingPlanReview.jsx` | 1: a unit typed; neither page is routed or imported any more | Delete both files | polish |
| F28 | Organisations tab | Coach Clients › Organisations (`OrganisationsTab.jsx`) | 4: A to Z only, no search, no paging | Sort (name, clients, last invoice), search, and Show more past 50, as Clients | polish |
| F29 | Past clients | Coach Clients › Past (`PastClients.jsx`) | 4: newest ending first only, no search or paging | Sort and search as Clients; Show more past 50 | polish |
| F30 | Guests | Coach Guests (`Guests.jsx`) | 4: newest first only, no search or paging | Search by name and tool; Show more past 50 | polish |
| F31 | Billing address; Address (C-ORGBILLING-02, C-ORGANISATIONSTAB-04) | Coach organisation billing and record | 1: an address in one box; its country isn't picked, and Stripe takes the country as a pick for tax | Stripe's address shape: lines, city, postcode, and the country picked | polish |
| F32 | When?; Day (C-HOURSLOG-01, P-TRAVELPLAN-07, -12) | Coach block of hours' log; client Travel and jet lag plan's key moments | 1: a day chosen from a drop-down of dates (check-fields learnt this in R3, 7 Dec) | `DatePicker` with its min and max | polish |

## Fixed lists a coach picks from

"Can add / rename / hide" is what a coach can do in the portal today. Where the database has a table but nothing in the portal writes to it, the list is fixed in practice.

| List | Where it's defined | Entries | Add | Rename | Hide | Notes |
|---|---|---|---|---|---|---|
| Outgoing (cost) groups: recurring outgoings and one-off costs | `OUTGOING_GROUPS` in `src/lib/finance/outgoings.js:10`; table `finance_outgoing_groups` (read in `CoachApp.jsx:654`, never written) | Associates, Software, Marketing, Travel, Training and supervision, Insurance and professional fees, Your pay, Tax | No | No | No | NEXT.md 19:22's first example |
| Income sectors (Money by sector, packages' sections, a bank payment's sector) | `DEFAULT_SECTORS` in `src/lib/finance/income.js:17`; table `finance_sectors` (read in `CoachApp.jsx:653`, never written) | Business, Sport, Medicine, Personal | No | No | No | |
| Tags (clients, leads, to-dos) | table `coach_tags`; Settings › Tags and fields (`Settings.jsx:590`) | the coach's own | Yes (Settings; to-do quick add makes one in place) | Yes | No (delete only) | No merge; delete keeps no record on past items |
| Own fields (clients, leads, Network) | table `coach_fields`; Settings › Tags and fields; `OWN_COLUMN_KINDS` in `network.js:517` | the coach's own; kinds Text, Number, Date, Choice | Yes | Yes | No (delete only) | A choice field's options are typed one per line (F26) |
| Lead stages | table `coach_lead_stages`; `START_STAGES` in `src/lib/coach/crm.js:78` | New, Call booked, Proposal sent, Deciding, Won | Yes | Yes | No (delete, keeping leads) | Move and likelihood too |
| Lead sources ("Where did they come from?") | `LEAD_SOURCES` in `crm.js:475` | Referred by someone, Discovery call page, Connection call page, Somewhere else | No | No | No | |
| Cold reasons | `COLD_REASONS` in `crm.js:732` | The timing wasn't right, No budget this year, … | No | No | No | |
| Lead contact roles | `CONTACT_ROLES` in `crm.js:1772` | Sponsor, Buyer, HR, Participant, … | No | No | No | |
| Deal kinds and how often | `DEAL_KINDS`, `DEAL_PER` in `crm.js:2317` | Agreement, Proposal; Once, Each month, Each year | No | No | No | |
| Engagement kinds | `KIND_ASKS` in `src/lib/coach/engagementForm.js:17`; `ENGAGEMENT_KINDS` in `model.js:235` | A set number of sessions, A fixed period, Ongoing, Per session, Pro bono | No | No | No | Two wordings (F25) |
| How an engagement is invoiced | `INVOICING` in `src/lib/coach/engagementInvoice.js:19` | Up front, monthly, per session, … | No | No | No | |
| Client stages (the Clients board) | `STAGES` in `model.js:338` | Starting, Active, Renewal due, Closing, Paused | No | No | No | |
| Session kinds | `SESSION_KINDS` in `src/lib/coach/day.js:920`; `BOOK_KINDS` in `calendar.js:2541` | Coaching session, Group session, Three-way meeting, Review, Discovery call, Session | No | No | No | |
| Session note boxes | `NOTE_BOXES` in `SessionPage.jsx:41` | Focus, Insight, Next time | No | No | No | |
| What happened in a session | `WHAT_HAPPENED` in `src/lib/agreements/sessionOutcome.js:8` | Held, late cancel, no show, … | No | No | No | |
| Call types (booking pages) | table `coach_call_types`; `CALL_TYPE_ROWS` in `calendar.js:2503` | Client call, Discovery call, Connection call | No | Yes (Settings › Booking) | Yes (switch off) | |
| Quick add kinds (calendar) | `QUICK_KINDS` in `calendar.js:1317` | Your own time, Networking call, Event, To-do, Client call | No | No | No | |
| Calendars | `CALENDARS` in `calendar.js:123` | Work, Personal, … | No | No | No | |
| Where (Zoom, in person, phone) | `PLACES` in `calendar.js:128`; `WHERE` in `BookCall.jsx` | Zoom, In person, … | No | No | No | |
| Single-use link purposes | `LINK_PURPOSES` in `calendar.js:1775` | | No | No | No | |
| Reminders, repeats, travel time, cut-offs | `REMINDERS`, `EVERY`, `ENDS` in `calendarPanels.jsx:36`; `CAL_REPEATS` `calendar.js:145`; `TRAVEL` `BookCall.jsx:26`; `CUTOFF_CHOICES` `calendar.js:1745` | | No | No | No | Choices, as Google Calendar; fine fixed |
| To-do lists | table `coach_todo_lists` | the coach's own | Yes (New list; quick add's #list makes one) | No (headings rename; a list doesn't) | Finish only | A list's client can be set |
| To-do priorities | `coach_todos.priority` 1 to 4 (102) | Priority 1 to 4 | No | No | No | Todoist's four; fine fixed |
| Client groups | table `coach_groups` (`ClientPanels.jsx:587`) | the coach's own | Yes | No | No (delete) | |
| Network focus lists | `FOCUS_LISTS` in `src/lib/coach/network.js:20` | Keep close, Maintain, Invest, Rebalance | No | No | No | The Network's "groups" |
| Network roles | `ROLES` in `network.js:1017` | Referrer, Sponsor, Client, Past client, Key contact, Network | No | No | No | |
| What you gave / asked for | `GAVE_KINDS`, `ASKED_KINDS` in `network.js:27` | Idea, Resource, Introduction, Favour, Other; Introduction, Referral, Advice, Favour, Other | No | No | No | |
| Keep-in-touch rhythms | `RHYTHMS`, `ADD_RHYTHMS` in `network.js:367` | Every 1, 2, 3, 6, 12 months | No | No | No | Fine fixed |
| An organisation's people's roles | `ROLES_049` in `OrganisationPage.jsx:41` | Sponsor, Invoices | No | No | No | |
| Workshop question kinds | `KINDS` in `WorkshopPage.jsx:22`; `WORKSHOP_QUESTIONS` `ClientPanels.jsx:600` | Short answer, Long answer | No | No | No | |
| Invoice due terms | `DUE_OPTIONS` in `financeParts.jsx:445`, `engagementInvoices.jsx:18`; `TERMS` in `OrgBilling.jsx:24` | On receipt, 14, 30, 60 days | No | No | No | Two copies of the same list |
| Invoice statuses (filter) | `STATUS_OPTIONS` in `FinancesMore.jsx:22` | | No | No | No | Fine fixed |
| Board column kinds (Boards, switched off) | `BOARD_COLUMN_KINDS` in `crm.js:1462` | Text, Number, Date, Money, … | No | No | No | |
| Currencies | `CURRENCY_LIST` in `src/lib/agreements/currency.js:11` | the 15 `currency_ok()` takes | No | No | No | Fine fixed |

**No list exists today for:** organisation types (an organisation has no type), workshop types (a workshop has no type), note types beyond the session's three boxes, and to-do labels apart from tags. Built-in lists a coach can't change at all: 28 of the 34.

## Lists, tables and searches (rule 4)

| List | Empty state | Sorting | Paging | Verdict |
|---|---|---|---|---|
| Clients (`Clients.jsx`) | Yes | Yes (menu) | Draws in parts as you scroll | Pass |
| Leads (`Leads.jsx`) | Yes | Yes | Board columns and the table fold, Show more | Pass |
| Network table (`NetworkTable.jsx`) | Yes | Yes, by column (`aria-sort`) | Pages | Pass |
| Organisations tab | Yes | A to Z only | None | Fail (F28) |
| Past clients | Yes | Newest ending first only | None | Fail (F29) |
| Guests | Yes | Newest first only | None | Fail (F30) |
| Invoices (`FinancesMore.jsx`) | Yes ("No invoices yet." / "No invoices match.") | Grouped by status | Search and filters | Pass |
| To-dos (`Todos.jsx`) | Yes | Priority, then time | Show more | Pass |
| Renewals (`Renewals.jsx`) | Yes | By end date | Show more | Pass |
| Search everything (client and coach) | Yes | Best match first | Recent searches; at most a screenful | Pass |

## The guard (lasting, in the build)

`scripts/check-fields.mjs` runs in `npm run build` after the words check, and `tests/performance/fields-guard.test.mjs` runs it with fixtures. It fails on a raw `type="time"`, `type="date"` or `type="datetime-local"` (on an `<input>` or a `TextField`, or worked out in code), or a free-text box whose words say place, city, town, airport, time zone, zone, location, country, currency, person, client, organisation, coach, partner, sponsor or who, outside the shared parts (`SHARED`). The 31 fields that broke it on 7 Dec are listed in its `ALLOWED` with their row ids above and their bugs (B-F1 to B-F16), each covering only its own count, so none can be added beside them; six boxes whose words only look like a pick are in `EXEMPT` with reasons. When a bug is fixed, its lines come out of `ALLOWED`; a line that matches nothing fails, so the list only shrinks.

**Copy rules:** `scripts/check-words.mjs` (already in the build) now also fails "Dr.", "Mr.", "Mrs." and "Ms." with a full stop (fixtures in `tests/performance/words.test.mjs`); none are in src or api today. **Gaps left, not duplicated here:** the words and capitals checks read every string in `src/` and `api/` (the sign-in email templates are built from `src/lib/email`, so they're covered), but "pay" wording to clients is checked only on page lines (`tests/performance/page-lines.test.mjs`), not in emails, PDFs or toasts; sentence fragments are checked only on page lines; and there's no single file of every visible string yet (NEXT.md 18:55 item 4).

## The inventory

Each table is one page or part, with its route where the router names it. **Holds** is the kind of thing; **Limit** the `maxLength` (empty: none). Fail rows name their bug.

### Coach (500 fields)

#### CoachChat, `src/components/coach/CoachChat.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-COACHCHAT-01 | Which app should open? | choice | Choice (:94) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### AdminClient, `src/pages/coach/AdminClient.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ADMINCLIENT-01 | Move to a coach · Choose a coach | choice | Dropdown (:66) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Automations (/coach/leads/automations), `src/pages/coach/Automations.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-AUTOMATIONS-01 | {AUTOMATION_WORDS.when} | choice (length, frequency, currency or when) | Dropdown (:145) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-AUTOMATIONS-02 | {AUTOMATION_WORDS.stage} | choice | Dropdown (:147) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-AUTOMATIONS-03 | {draft.trigger === 'lead_quiet' ? AUTOMATION_WORDS.days : AUTOMATION_WORDS.times | choice | Dropdown (:148) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-AUTOMATIONS-04 | {AUTOMATION_WORDS.call} | choice | Dropdown (:149) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-AUTOMATIONS-05 | {AUTOMATION_WORDS.then} | choice | Dropdown (:150) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-AUTOMATIONS-06 | {AUTOMATION_WORDS.todo} · {AUTOMATION_WORDS.todoExample} | short text | TextField (:153) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-AUTOMATIONS-07 | {AUTOMATION_WORDS.todoWhen} | choice (length, frequency, currency or when) | Dropdown (:154) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-AUTOMATIONS-08 | {AUTOMATION_WORDS.toStage} | choice | Dropdown (:157) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### BoardPage, `src/pages/coach/BoardPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BOARDPAGE-01 | Layout | choice | InlineChoice (:226) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOARDPAGE-02 | Name | name | TextField (:334) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOARDPAGE-03 | Stage | choice | Dropdown (:335) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOARDPAGE-04 | {c.name} | date (typed) | TextField (:338) | Google Calendar: the date picker (MonthGrid picker) | set | **Fail**: a date typed into the browser’s date box, not the date picker (F12) |
| C-BOARDPAGE-05 | Notes | free text | TextBox (:342) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-BOARDPAGE-06 | Name | name | TextField (:363) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOARDPAGE-07 | {`Stage ${i + 1}’s name`} | name | input (:371) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOARDPAGE-08 | {`Field ${i + 1}’s name`} | name | input (:381) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOARDPAGE-09 | {`What kind of field ${c.name // `field ${i + 1}`} is`} | choice | select (:382) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOARDPAGE-10 | {shareLabel(associates)} | tick or switch | SwitchRow (:391) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### Boards (/coach/boards), `src/pages/coach/Boards.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BOARDS-01 | {BOARD_WORDS.nameLabel} | short text | TextField (:71) | Notion: a one-line box | set | **Pass**: words only the person can write |

#### BookCall, `src/pages/coach/BookCall.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BOOKCALL-01 | Who is it with? · Choose | choice | Dropdown (:131) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-02 | Their name | name | TextBox (:132) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOOKCALL-03 | What kind of session? | choice | Dropdown (:133) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-04 | {INVITED_LABEL} · {INVITED_EXAMPLE} | free text | TextBox (:136) | Notion: a growing text box with its limit shown near the end | set | **Fail**: guests pasted as text, not picked from clients, leads and the Network (F18) |
| C-BOOKCALL-05 | Where? | choice | InlineChoice (:142) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-06 | Where is it? | free text | TextBox (:145) | Notion: a growing text box with its limit shown near the end | set | **Fail**: an in-person place typed with no suggestions (recent places, the client's city) (F13) |
| C-BOOKCALL-07 | {TRAVEL_LABEL} | choice | Dropdown (:146) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-08 | How long? | choice (length, frequency, currency or when) | InlineChoice (:150) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-09 | When? | choice (length, frequency, currency or when) | InlineChoice (:157) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-10 | When? | date (picked) | DatePicker (:169) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-11 | Starts | time (typed) | TextField (:170) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F3) |
| C-BOOKCALL-12 | How often? | choice (length, frequency, currency or when) | Dropdown (:179) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-13 | How many calls? | number (stepped) | Stepper (:185) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-14 | Another time for that call | choice | InlineChoice (:192) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-15 | The link | short text | TextField (:268) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-BOOKCALL-16 | What’s it for? | choice | Dropdown (:273) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-17 | Who is it for? | name | TextBox (:274) | HubSpot: a name box | set | **Fail**: the single-use link's person typed; typing drops the client it was made for (F14) |
| C-BOOKCALL-18 | Call name · {purpose.callName} | name | TextBox (:275) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOOKCALL-19 | How long? | choice (length, frequency, currency or when) | InlineChoice (:276) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-20 | Ends | choice | Dropdown (:277) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-21 | Notice needed | number (stepped) | Stepper (:278) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| C-BOOKCALL-22 | Open this far ahead | number (stepped) | Stepper (:279) | Apple: a stepper |  | **Pass**: picked, nothing typed |

#### BookingSettings, `src/pages/coach/BookingSettings.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BOOKINGSETTINGS-01 | {label} | number (stepped) | Stepper (:31) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| C-BOOKINGSETTINGS-02 | Name | name | TextBox (:64) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOOKINGSETTINGS-03 | A line under the name | name | TextBox (:65) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BOOKINGSETTINGS-04 | {r.label} | number (stepped) | Stepper (:69) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| C-BOOKINGSETTINGS-05 | {`Question ${i + 1}`} | free text | TextBox (:77) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-BOOKINGSETTINGS-06 | Open for booking | tick or switch | SwitchRow (:83) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-BOOKINGSETTINGS-07 | Its link | short text | TextField (:84) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-BOOKINGSETTINGS-08 | Clients can move or cancel a session themselves | choice | Dropdown (:114) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BOOKINGSETTINGS-09 | To-dos with a time count as busy | tick or switch | SwitchRow (:125) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### BusinessSettings, `src/pages/coach/BusinessSettings.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BUSINESSSETTINGS-01 | {label} | short text | TextField (:13) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### Calendar (/coach/calendar, /coach/calendar/book +2), `src/pages/coach/Calendar.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CALENDAR-01 | Show | choice | Dropdown (:154) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDAR-02 | {monthTitle(day)} | date (picked) | MonthGrid (:174) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |

#### ClientPage (/coach/clients/:id), `src/pages/coach/ClientPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CLIENTPAGE-01 | Birthday, day | number | TextField (:118) | Stripe: a number box with its unit |  | **Fail**: the birthday's day typed as a number beside a month list (F19) |
| C-CLIENTPAGE-02 | Month · Choose a month | choice (length, frequency, currency or when) | Dropdown (:119) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-CLIENTPAGE-03 | Partner | short text | TextField (:121) | Notion: a one-line box | set | **Pass**: a family detail (their partner's name), not a person in the practice |
| C-CLIENTPAGE-04 | Children | short text | TextField (:122) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-CLIENTPAGE-05 | Other | free text | TextBox (:123) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-CLIENTPAGE-06 | A new note | free text | TextBox (:612) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-CLIENTPAGE-07 | (none) | file | input (:640) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-CLIENTPAGE-08 | Time zone | place or time zone (picked) | ZoneSearch (:698) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-CLIENTPAGE-09 | Frequent traveller | tick or switch | SwitchRow (:699) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CLIENTPAGE-10 | Paused | tick or switch | SwitchRow (:700) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CLIENTPAGE-11 | Move to a coach · Choose a coach | choice | Dropdown (:718) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPAGE-12 | {`Type ${profile.name} to confirm`} | name | TextField (:757) | HubSpot: a name box |  | **Pass**: words only the person can write |
| C-CLIENTPAGE-13 | Sessions | number | TextField (:803) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-CLIENTPAGE-14 | Or hours of time credit | number | TextField (:804) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-CLIENTPAGE-15 | {label} · {label} | search | SearchField (:846) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### ClientPanels, `src/pages/coach/ClientPanels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CLIENTPANELS-01 | Organisation | choice | Dropdown (:59) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-02 | The organisation’s name | name | TextField (:60) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-CLIENTPANELS-03 | Name | name | TextField (:258) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-CLIENTPANELS-04 | Email | email | TextField (:259) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-CLIENTPANELS-05 | Mobile · Optional, with its country code | phone | TextField (:260) | Apple Contacts: phone box with country |  | **Pass**: typed contact for someone new; checked on save |
| C-CLIENTPANELS-06 | Coach | choice | Dropdown (:262) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-07 | Referred by · Optional | short text | TextField (:270) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-CLIENTPANELS-08 | Time zone | place or time zone (picked) | ZoneSearch (:276) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-09 | Frequent traveller | tick or switch | SwitchRow (:277) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-10 | (none) | person or organisation (picked) | OrganisationChoice (:346) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-11 | Dana Whitfield <dana@example.com> · cc-team-paste | free text | textarea (:349) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| C-CLIENTPANELS-12 | (none) | file | input (:353) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-13 | What to export | choice | Dropdown (:410) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-14 | Format | choice | InlineChoice (:411) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-15 | Organisation | choice | Dropdown (:512) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-16 | Coach | choice | Dropdown (:515) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-17 | Name this view · e.g. Media clients | name | TextField (:541) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-CLIENTPANELS-18 | Name · e.g. Leadership team | name | TextField (:593) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-CLIENTPANELS-19 | (none) | person or organisation (picked) | OrganisationChoice (:594) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-20 | Title | short text | TextField (:641) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-CLIENTPANELS-21 | (none) | person or organisation (picked) | OrganisationChoice (:642) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-22 | Day | date (typed) | TextField (:643) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F4) |
| C-CLIENTPANELS-23 | Starts | time (typed) | TextField (:645) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F4) |
| C-CLIENTPANELS-24 | Ends | time (typed) | TextField (:646) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F4) |
| C-CLIENTPANELS-25 | Time zone | place or time zone (picked) | ZoneSearch (:648) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-CLIENTPANELS-26 | Place · e.g. In person, Leeds | short text | TextField (:649) | Notion: a one-line box | set | **Fail**: a workshop's place typed with no suggestions (F13) |
| C-CLIENTPANELS-27 | Places | number | TextField (:650) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### ClosePage (/coach/clients/:id/close), `src/pages/coach/ClosePage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CLOSEPAGE-01 | {`Which portal level does ${first} keep?`} | choice | Dropdown (:131) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Finances (/coach/finances, /coach/finances/:tab), `src/pages/coach/Finances.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-FINANCES-01 | Show | choice | SegmentedControl (:191) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-02 | Which income | choice | Dropdown (:192) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-03 | {label} · £ | number | TextField (:334) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-FINANCES-04 | Each month’s target | choice (length, frequency, currency or when) | InlineChoice (:338) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-FINANCES-05 | Raise them all by a percentage · % | number | TextField (:351) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-FINANCES-06 | Period | choice | SegmentedControl (:412) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-07 | Who’s it from? | person or organisation (picked) | WhoPicker (:510) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-FINANCES-08 | Amount · £ | number | TextField (:512) | Stripe: a number box with its unit |  | **Fail**: an amount in a plain box with a £ placeholder, not the money field with its currency (F20) |
| C-FINANCES-09 | When did it arrive? | date (picked) | DatePicker (:513) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-FINANCES-10 | Which sector? | choice | Dropdown (:516) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-11 | What was it for? · Such as an invoice number | short text | TextField (:517) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-FINANCES-12 | (none) | short text | ReceiptField (:518) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-FINANCES-13 | What to export | choice | Dropdown (:552) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-14 | Format | choice | InlineChoice (:553) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-15 | How far ahead | choice | SegmentedControl (:597) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-16 | What is it? · {once ? 'Such as a conference ticket' : 'Such as Zoom'} | short text | TextField (:693) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-FINANCES-17 | Amount · £ | number | TextField (:695) | Stripe: a number box with its unit |  | **Fail**: an amount in a plain box with a £ placeholder, not the money field with its currency (F20) |
| C-FINANCES-18 | When? | date (picked) | DatePicker (:696) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-FINANCES-19 | How often? | choice (length, frequency, currency or when) | Dropdown (:697) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-FINANCES-20 | Which group? | choice | Dropdown (:699) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCES-21 | From when? | date (picked) | DatePicker (:700) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-FINANCES-22 | (none) | short text | ReceiptField (:701) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-FINANCES-23 | What’s in your business account today? · £ | number | TextField (:739) | Stripe: a number box with its unit |  | **Fail**: an amount in a plain box with a £ placeholder, not the money field with its currency (F20) |
| C-FINANCES-24 | Share of profit to set aside for tax · % | number | TextField (:771) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-FINANCES-25 | Keep cash above · {poundsWords(keepAbove)} | number | TextField (:772) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### FinancesMore, `src/pages/coach/FinancesMore.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-FINANCESMORE-01 | Search invoices · Search invoices | search | SearchField (:57) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-02 | Client | choice | Dropdown (:59) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-03 | Status | choice | Dropdown (:60) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-04 | Year | choice | Dropdown (:61) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-05 | By how much? | choice | InlineChoice (:147) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-06 | Percentage · % | number | TextField (:148) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-FINANCESMORE-07 | From when? | choice (length, frequency, currency or when) | Dropdown (:149) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-08 | {vatOn ? 'Organisations, + VAT' : 'Organisations'} · £ | number | TextField (:183) | Stripe: a number box with its unit |  | **Fail**: an amount in a plain box with a £ placeholder, not the money field with its currency (F20) |
| C-FINANCESMORE-09 | {vatOn ? 'Self-funded, including VAT' : 'Self-funded'} · £ | number | TextField (:184) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-FINANCESMORE-10 | What do you call it? · Such as Returning client | short text | TextField (:221) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-FINANCESMORE-11 | How much off? | choice | InlineChoice (:222) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-12 | {form.kind === 'percent' ? 'Percentage' : 'Amount'} · {form.kind === 'percent' ? | number | TextField (:223) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-FINANCESMORE-13 | Which packages? | choice | Dropdown (:224) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-14 | What is it? · Such as a VAT return | short text | TextField (:314) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-FINANCESMORE-15 | When is it due? | date (picked) | DatePicker (:316) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-16 | How often? | choice (length, frequency, currency or when) | Dropdown (:317) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-FINANCESMORE-17 | Amount to pay, if any · It shows on the cash flow | number | TextField (:319) | Stripe: a number box with its unit |  | **Fail**: an amount in a plain box, not the money field with its currency (F20) |
| C-FINANCESMORE-18 | Format | choice | InlineChoice (:349) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### GroupPage (/coach/groups/:id), `src/pages/coach/GroupPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-GROUPPAGE-01 | One of your clients | choice | Dropdown (:108) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-GROUPPAGE-02 | Name | name | TextField (:111) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-GROUPPAGE-03 | Email | email | TextField (:112) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-GROUPPAGE-04 | A group session counts against | choice | InlineChoice (:114) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### LeadPanels, `src/pages/coach/LeadPanels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-LEADPANELS-01 | Who is it? | name | TextField (:46) | HubSpot: a name box | set | **Pass**: a new lead's name; nobody to pick yet |
| C-LEADPANELS-02 | What’s their email? | email | TextField (:47) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-LEADPANELS-03 | Which organisation? | short text | TextField (:48) | Notion: a one-line box | set | **Fixed (cycle 7, h3)**: Add lead's "Who?" searches contacts and organisations in one box, with "Add “…” as an organisation" and "Add a person" (12:40 item 3); the lead page's Organisation row is OrganisationPick in place (F15) |
| C-LEADPANELS-04 | Where did they come from? | choice | Dropdown (:49) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-05 | Who referred them? | name | TextField (:50) | HubSpot: a name box | set | **Fail**: the referrer typed and matched only by exact name to the Network (F16) |
| C-LEADPANELS-06 | Name | name | TextField (:81) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-LEADPANELS-07 | Organisation | short text | TextField (:82) | Notion: a one-line box | set | **Fail**: a lead's organisation typed, not picked from Organisations (OrganisationPick) (F15) |
| C-LEADPANELS-08 | Role | short text | TextField (:83) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-LEADPANELS-09 | Email | email | TextField (:84) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-LEADPANELS-10 | Mobile | phone | TextField (:85) | Apple Contacts: phone box with country | set | **Pass**: typed contact for someone new; checked on save |
| C-LEADPANELS-11 | Stage | choice | Dropdown (:86) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-12 | Next step | short text | TextField (:89) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-LEADPANELS-13 | Its day | date (typed) | TextField (:90) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F10) |
| C-LEADPANELS-14 | Value · e.g. 13,500 | number | TextField (:93) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-LEADPANELS-15 | Where they came from | choice | Dropdown (:94) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-16 | Who referred them? | name | TextField (:95) | HubSpot: a name box | set | **Fail**: the referrer typed and matched only by exact name to the Network (F16) |
| C-LEADPANELS-17 | Notes | free text | TextBox (:96) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-LEADPANELS-18 | How did it go? | free text | TextBox (:126) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-LEADPANELS-19 | What happens next? | short text | TextField (:127) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-LEADPANELS-20 | When? | choice (length, frequency, currency or when) | Dropdown (:128) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-21 | The day | date (typed) | TextField (:129) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F10) |
| C-LEADPANELS-22 | Stage | choice | Dropdown (:130) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-23 | {q.question} | short text | TextField (:134) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-LEADPANELS-24 | {`What do you want to remember about ${firstName(lead.name) // 'this lead'}?`} | name | TextBox (:157) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-LEADPANELS-25 | {q.question} | short text | TextField (:174) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-LEADPANELS-26 | What happened? | choice | Dropdown (:196) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-27 | What happened, in your words? | short text | TextField (:197) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-LEADPANELS-28 | When should you check in again? | choice (length, frequency, currency or when) | Dropdown (:198) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-29 | Move them to | choice | Dropdown (:293) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-30 | {s.is_won ? 'The last stage’s name' : `Stage ${i + 1}’s name`} | name | input (:304) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-LEADPANELS-31 | {`How likely ${name} is to win, as a percentage`} | number | input (:306) | Stripe: a number box with its unit | set | **Pass**: a number typed; checked on save |
| C-LEADPANELS-32 | Name, Email, Organisation Dana Whitfield, dana@example.com, Kestrel Group · cc-l | email (as text) | textarea (:386) | Gmail: an address box that checks the address |  | **Pass**: words only the person can write |
| C-LEADPANELS-33 | (none) | file | input (:390) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-34 | {c.heading // (c.sample ? `Column ${c.index + 1}, “${c.sample.slice(0, 40)}”` :  | choice | Dropdown (:412) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-35 | What to export | choice | Dropdown (:462) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-36 | Format | choice | InlineChoice (:463) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-37 | Only quiet leads | tick or switch | SwitchRow (:576) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-LEADPANELS-38 | Name this view · e.g. Quiet leads | name | TextField (:601) | HubSpot: a name box | set | **Pass**: words only the person can write |

#### NameNote, `src/pages/coach/NameNote.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-NAMENOTE-01 | {`A note to ${first}`} | free text | TextBox (:44) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### NetworkMap, `src/pages/coach/NetworkMap.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-NETWORKMAP-01 | {MAP_WORDS.show} | choice | Dropdown (:87) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKMAP-02 | {MAP_WORDS.find} · {MAP_WORDS.find} | search | SearchField (:89) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### NetworkPanels, `src/pages/coach/NetworkPanels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-NETWORKPANELS-01 | {ADD_WORDS.who} | name | TextField (:58) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-NETWORKPANELS-02 | {ADD_WORDS.role} | choice | Dropdown (:59) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-03 | {ADD_WORDS.rhythm} | choice | Dropdown (:60) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-04 | {PANEL_WORDS.email} | email | TextField (:137) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-NETWORKPANELS-05 | {PANEL_WORDS.phone} | phone | TextField (:138) | Apple Contacts: phone box with country | set | **Pass**: typed contact for someone new; checked on save |
| C-NETWORKPANELS-06 | {RATING_WORDS[k].question} | choice | Dropdown (:150) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-07 | {W.search} · {W.search} | search | SearchField (:173) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-08 | {PANEL_WORDS.kind} | choice | InlineChoice (:224) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-09 | {words.question} | free text | TextBox (:225) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-NETWORKPANELS-10 | {PANEL_WORDS.when} | choice (length, frequency, currency or when) | Dropdown (:226) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-11 | {PERSON_WORDS.howOften} | choice (length, frequency, currency or when) | Dropdown (:258) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-12 | (none) | list of rows | EmailRows (:297) | Todoist: one row each, add and remove |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-13 | (none) | tick or switch | Checkbox (:348) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-14 | {COLUMNS_WORDS.name} | name | TextField (:405) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-NETWORKPANELS-15 | {COLUMNS_WORDS.kind} | choice | Dropdown (:406) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-16 | {c.label} | tick or switch | SwitchRow (:414) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-17 | (none) | file | input (:495) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-18 | cc-net-paste | free text | textarea (:501) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| C-NETWORKPANELS-19 | {c.heading // (c.sample ? `Column ${c.index + 1}, “${c.sample.slice(0, 40)}”` :  | choice | Dropdown (:521) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-20 | What to export | choice | Dropdown (:580) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-NETWORKPANELS-21 | Format | choice | InlineChoice (:581) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### NetworkTable, `src/pages/coach/NetworkTable.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-NETWORKTABLE-01 | {TABLE_WORDS.search} · Search by name or organisation | search | SearchField (:116) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### OpenForCalls (/coach/calendar/open), `src/pages/coach/OpenForCalls.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-OPENFORCALLS-01 | Day | date (picked) | DatePicker (:124) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-OPENFORCALLS-02 | {WEEK_WORDS.starts} | time (picked) | TimePick (:127) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |
| C-OPENFORCALLS-03 | {WEEK_WORDS.ends} | time (picked) | TimePick (:128) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |
| C-OPENFORCALLS-04 | Which calls can be booked here? | choice | Dropdown (:130) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### OrganisationPage (/coach/organisations/:id), `src/pages/coach/OrganisationPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ORGANISATIONPAGE-01 | {label} | number | TextField (:311) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-ORGANISATIONPAGE-02 | {label} | short text | TextField (:319) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-03 | Organisation area | tick or switch | SwitchRow (:322) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-ORGANISATIONPAGE-04 | Name | name | TextField (:358) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-05 | Email | email | TextField (:359) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-ORGANISATIONPAGE-06 | Role there · e.g. HR director | short text | TextField (:360) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-07 | A note · e.g. Decides on renewals | short text | TextField (:364) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-08 | (none) | list of rows | EmailRows (:367) | Todoist: one row each, add and remove |  | **Pass**: picked, nothing typed |
| C-ORGANISATIONPAGE-09 | What is it called? · e.g. Portal seats | short text | TextField (:385) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-10 | What is it? | choice | Dropdown (:386) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ORGANISATIONPAGE-11 | Where is it up to? | choice | Dropdown (:387) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ORGANISATIONPAGE-12 | Value · e.g. £13,500 | short text | TextField (:388) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-13 | How often? | choice (length, frequency, currency or when) | Dropdown (:389) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-ORGANISATIONPAGE-14 | Renews on, if it does | date (typed) | TextField (:390) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F9) |
| C-ORGANISATIONPAGE-15 | A detail · e.g. 20 seats | short text | TextField (:391) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-16 | Name · e.g. Non-disclosure agreement | name | TextField (:426) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-ORGANISATIONPAGE-17 | Expires, if it does | date (typed) | TextField (:427) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F9) |
| C-ORGANISATIONPAGE-18 | (none) | file | input (:430) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |

#### OrganisationPick, `src/pages/coach/OrganisationPick.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ORGANISATIONPICK-01 | {canAdd ? 'Search, or type a new name' : 'Search your organisations'} · {boxId} | name | input (:29) | HubSpot: a name box |  | **Pass**: words only the person can write |

#### OrganisationsTab, `src/pages/coach/OrganisationsTab.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ORGANISATIONSTAB-01 | Name | name | TextField (:56) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-ORGANISATIONSTAB-02 | Billing contact · Optional | short text | TextField (:58) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGANISATIONSTAB-03 | Billing email · Optional | email | TextField (:59) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-ORGANISATIONSTAB-04 | Address · Optional | free text | TextBox (:61) | Notion: a growing text box with its limit shown near the end | set | **Fail**: an address in one box; the country isn't picked (F31) |
| C-ORGANISATIONSTAB-05 | Time zone | place or time zone (picked) | ZoneSearch (:62) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-ORGANISATIONSTAB-06 | Notes · Optional | free text | TextBox (:63) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### PastClients (/coach/clients/past), `src/pages/coach/PastClients.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-PASTCLIENTS-01 | {CHECK_INS_SWITCH} | tick or switch | SwitchRow (:56) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-PASTCLIENTS-02 | Search past clients · Search past clients | search | SearchField (:66) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### SendTool, `src/pages/coach/SendTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-SENDTOOL-01 | {GUEST_WORDS.whichTool} | choice | InlineChoice (:92) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SENDTOOL-02 | {GUEST_WORDS.whichOrganisation} | short text | TextField (:97) | Notion: a one-line box | set | **Fail**: the Health Check link's organisation typed, not picked from Organisations (F17) |
| C-SENDTOOL-03 | {GUEST_WORDS.theirName} | short text | TextField (:103) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-SENDTOOL-04 | {GUEST_WORDS.theirEmail} | email | TextField (:108) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |

#### SessionPage (/coach/sessions/:id), `src/pages/coach/SessionPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-SESSIONPAGE-01 | {label} | free text | TextBox (:337) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-SESSIONPAGE-02 | Notes for supervision · e.g. I jumped to solutions when the silence went on. | free text | TextBox (:346) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-SESSIONPAGE-03 | What happened? · It hasn’t happened yet | choice | Dropdown (:393) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SESSIONPAGE-04 | {started ? 'How long was it?' : 'How long is it?'} | choice (length, frequency, currency or when) | InlineChoice (:394) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-SESSIONPAGE-05 | The new day · Choose a day | date (picked) | DatePicker (:408) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-SESSIONPAGE-06 | The new time | time (typed) | TextField (:409) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F2) |
| C-SESSIONPAGE-07 | {`Summary for ${whom}`} | free text | TextBox (:426) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-SESSIONPAGE-08 | {`Action ${i + 1}`} · What will they do? | free text | TextBox (:439) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-SESSIONPAGE-09 | {`Did “${a.title}” happen?`} | choice | SegmentedControl (:541) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Settings (/coach/settings, /coach/settings/:section), `src/pages/coach/Settings.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-SETTINGS-01 | {label} | short text | TextField (:65) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-SETTINGS-02 | {label} | tick or switch | SwitchRow (:99) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-03 | Time zone | place or time zone (picked) | ZoneSearch (:150) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-SETTINGS-04 | First day | date (picked) | DatePicker | Google Calendar: the date picker (MonthGrid picker) |  | **Pass**: picked from the date picker (F8 fixed, B81, cycle 5) |
| C-SETTINGS-05 | Last day | date (picked) | DatePicker | Google Calendar: the date picker (MonthGrid picker) |  | **Pass**: picked from the date picker (F8 fixed, B81, cycle 5) |
| C-SETTINGS-06 | Cover coach | choice | Dropdown (:254) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SETTINGS-07 | Client · Choose a client | choice | Dropdown (:255) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SETTINGS-08 | First day | date (picked) | DatePicker | Google Calendar: the date picker (MonthGrid picker) |  | **Pass**: picked from the date picker (F8 fixed, B81, cycle 5) |
| C-SETTINGS-09 | Last day | date (picked) | DatePicker | Google Calendar: the date picker (MonthGrid picker) |  | **Pass**: picked from the date picker (F8 fixed, B81, cycle 5) |
| C-SETTINGS-10 | {k.label} | tick or switch | SwitchRow (:284) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-11 | On my phone | tick or switch | SwitchRow (:292) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-12 | Second time zone | choice | Dropdown (:371) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SETTINGS-13 | Add a city | place or time zone (picked) | ZoneSearch (:381) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-SETTINGS-14 | {zonePlace(z)} | tick or switch | SwitchRow (:384) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-15 | Work | tick or switch | SwitchRow (:435) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-16 | Personal | tick or switch | SwitchRow (:436) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-17 | Family | tick or switch | SwitchRow (:437) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-18 | {CONNECT_WORDS.standInGoogle} | tick or switch | SwitchRow (:455) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-19 | {CONNECT_WORDS.standInZoom} | tick or switch | SwitchRow (:456) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-20 | {EMAIL_SETTINGS.gmail.label} | tick or switch | SwitchRow (:485) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-21 | {GMAIL_WORDS.standInCopy} | tick or switch | SwitchRow (:491) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-22 | {GMAIL_WORDS.standIn} | tick or switch | SwitchRow (:492) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-23 | Name · e.g. Sector | name | TextField (:566) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-SETTINGS-24 | Kind | choice | InlineChoice (:567) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SETTINGS-25 | cc-field-options | free text | textarea (:571) | Notion: a growing text box with its limit shown near the end |  | **Fail**: a choice field's options typed one per line, not rows to add, rename and remove (F26) |
| C-SETTINGS-26 | {`Rename ${label}`} | short text | TextField (:617) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-SETTINGS-27 | Tag | short text | TextField (:629) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-SETTINGS-28 | {label} | short text | TextField (:673) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-SETTINGS-29 | Switched on | tick or switch | SwitchRow (:891) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-SETTINGS-30 | First name | name | TextField (:923) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-SETTINGS-31 | Full name | name | TextField (:924) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-SETTINGS-32 | Email | email | TextField (:925) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-SETTINGS-33 | What will they do? | choice | InlineChoice (:927) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SETTINGS-34 | Appearance | choice | InlineChoice (:967) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### SuggestQuestionPanel, `src/pages/coach/SuggestQuestionPanel.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-SUGGESTQUESTIONPANEL-01 | Which tool is it for? | choice | Dropdown (:71) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SUGGESTQUESTIONPANEL-02 | What’s the question? | free text | TextBox (:73) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-SUGGESTQUESTIONPANEL-03 | {`How will ${first} answer it?`} | choice | SegmentedControl (:78) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-SUGGESTQUESTIONPANEL-04 | Which words fit the question? | choice | Dropdown (:81) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### TodoListPage (/coach/todos/lists/:id), `src/pages/coach/TodoListPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-TODOLISTPAGE-01 | Heading | free text | TextBox (:36) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-TODOLISTPAGE-02 | Client | choice | Dropdown (:128) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOLISTPAGE-03 | (none) | short text | HeadingBox (:151) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-TODOLISTPAGE-04 | (none) | short text | HeadingBox (:156) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### Todos (/coach/todos), `src/pages/coach/Todos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-TODOS-01 | Show as | choice | InlineChoice (:94) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOS-02 | For a client | choice | Dropdown (:160) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOS-03 | Search what’s done · Search what’s done | search | SearchField (:184) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### WeekHours, `src/pages/coach/WeekHours.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-WEEKHOURS-01 | {label} | choice | Dropdown (:19) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-WEEKHOURS-02 | {id} | choice | select (:23) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-WEEKHOURS-03 | {WEEK_WORDS.starts} | time (picked) | TimePick (:65) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |
| C-WEEKHOURS-04 | {WEEK_WORDS.ends} | time (picked) | TimePick (:66) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |

#### WorkshopPage (/coach/workshops/:id), `src/pages/coach/WorkshopPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-WORKSHOPPAGE-01 | Registration page | tick or switch | SwitchRow (:131) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-02 | {label} | number | TextField (:139) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-WORKSHOPPAGE-03 | {label} | date (typed) | TextField (:147) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F7) |
| C-WORKSHOPPAGE-04 | Email the day before | tick or switch | SwitchRow (:162) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-05 | Email 1 hour before | tick or switch | SwitchRow (:163) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-06 | (none) | tick or switch | Checkbox (:179) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-07 | (none) | file | input (:218) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-08 | A short survey the day after | tick or switch | SwitchRow (:222) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-09 | What each person gets | free text | TextBox (:230) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-WORKSHOPPAGE-10 | Paste names and emails, e.g. Dan Reid <dan@example.com> · cc-attendees | free text | textarea (:254) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| C-WORKSHOPPAGE-11 | Question | short text | TextField (:277) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-WORKSHOPPAGE-12 | Answer | choice | InlineChoice (:278) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-WORKSHOPPAGE-13 | Needed | tick or switch | SwitchRow (:279) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### AgreementSettings, `src/pages/coach/agreements/AgreementSettings.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-AGREEMENTSETTINGS-01 | What is it? | short text | TextField (:122) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-AGREEMENTSETTINGS-02 | What’s its price? | money | MoneyField (:123) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-AGREEMENTSETTINGS-03 | Anything to say about it? | short text | TextField (:124) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-AGREEMENTSETTINGS-04 | {i === 0 ? 'What would you say?' : undefined} · {i === 0 ? undefined : `Line ${i | free text | TextBox (:164) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-AGREEMENTSETTINGS-05 | What helps you say it? | free text | TextBox (:168) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### Builder (/coach/agreements/:id/edit), `src/pages/coach/agreements/Builder.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BUILDER-01 | {label} | choice | InlineChoice (:383) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BUILDER-02 | Their invoices email | email | TextField (:412) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| C-BUILDER-03 | What’s being built? | free text | TextBox (:430) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-BUILDER-04 | What is the work? | short text | TextField (:431) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-BUILDER-05 | {words} | money | MoneyBox (:467) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-BUILDER-06 | {words} | money | MoneyBox (:479) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-BUILDER-07 | What’s the organisation called? | short text | TextField (:533) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-BUILDER-08 | Where do their invoices go? | email | TextField (:534) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| C-BUILDER-09 | Their name | name | TextField (:548) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BUILDER-10 | Their role | short text | TextField (:549) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-BUILDER-11 | Their email | email | TextField (:550) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| C-BUILDER-12 | What’s the purchase order number? | short text | TextField (:566) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-BUILDER-13 | Their email | email | TextField (:595) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| C-BUILDER-14 | {monthTitle(`${month}-01`)} | date (picked) | MonthGrid (:619) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-BUILDER-15 | City or country · City, state, country or time zone | place or time zone (picked) | ZoneSearch (:638) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| C-BUILDER-16 | Currency or country · Currency or country | person or organisation (picked) | FindBox (:662) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-BUILDER-17 | Your own figure | money | MoneyBox (:691) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-BUILDER-18 | What kind? | choice | InlineChoice (:732) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BUILDER-19 | {form.type === 'reduced' ? `How much off, in ${c === 'GBP' ? 'pounds' : c}?` : ' | number | TextField (:733) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-BUILDER-20 | Level of access | choice | InlineChoice (:760) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BUILDER-21 | How many months? | choice (length, frequency, currency or when) | InlineChoice (:792) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BUILDER-22 | How many coaching sessions? | number | TextField (:794) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-BUILDER-23 | Its price in all | money | MoneyBox (:797) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-BUILDER-24 | The return on investment | free text | TextBox (:807) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-BUILDER-25 | What they said | free text | TextBox (:812) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-BUILDER-26 | Who said it | name | TextField (:813) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BUILDER-27 | {`A note to ${kindOf(t) === 'team' ? 'the sponsor' : ctx.first}`} | free text | TextBox (:839) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-BUILDER-28 | Send it as | choice | InlineChoice (:850) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BUILDER-29 | Its name | name | TextField (:932) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-BUILDER-30 | Your note | free text | TextBox (:933) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### Clauses (/coach/agreements/:id/clauses, /coach/agreements/:id/clauses/:key +2), `src/pages/coach/agreements/Clauses.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CLAUSES-01 | {i === 0 ? label : undefined} · {i === 0 ? undefined : `Paragraph ${i + 1}`} | free text | TextBox (:217) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### HoursLog (/coach/agreements/:id/hours), `src/pages/coach/agreements/HoursLog.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-HOURSLOG-01 | When? | date (a drop-down of dates) | Dropdown (:131) | Google Calendar: the date picker |  | **Fail**: a day chosen from a drop-down of dates, not the date picker (F32) |
| C-HOURSLOG-02 | How long? | choice (length, frequency, currency or when) | Dropdown (:132) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-HOURSLOG-03 | What was it for? · What was it for? | short text | input (:155) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### SignSend (/coach/agreements/:id/sign), `src/pages/coach/agreements/SignSend.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-SIGNSEND-01 | Your typed signature | short text | TextField (:104) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-SIGNSEND-02 | {`A note to ${kind === 'team' ? 'the sponsor' : first}`} | free text | TextBox (:108) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### agreementPanels, `src/pages/coach/agreements/agreementPanels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-AGREEMENTPANELS-01 | {question} | choice | InlineChoice (:63) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-AGREEMENTPANELS-02 | How much? · {c === 'GBP' ? 'e.g. 250' : undefined} | number | TextField (:256) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-AGREEMENTPANELS-03 | What’s it for? | short text | TextField (:262) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-AGREEMENTPANELS-04 | How much of the work has been delivered? | number | TextField (:331) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### builderParts, `src/pages/coach/agreements/builderParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-BUILDERPARTS-01 | {label} | number | TextField (:174) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-BUILDERPARTS-02 | {label} · {label ? undefined : ariaLabel} | number | TextField (:194) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-BUILDERPARTS-03 | Which currency? | choice (length, frequency, currency or when) | Dropdown (:218) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BUILDERPARTS-04 | How many coaching sessions | number | NumberBox (:241) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-BUILDERPARTS-05 | How long? | choice (length, frequency, currency or when) | Dropdown (:243) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-BUILDERPARTS-06 | {label} | tick or switch | SwitchRow (:254) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-BUILDERPARTS-07 | {label} | choice | InlineChoice (:256) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-BUILDERPARTS-08 | {label} | number | input (:320) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-BUILDERPARTS-09 | {label} · {placeholder} | short text | TextField (:373) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### calendarPanels, `src/pages/coach/calendarPanels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CALENDARPANELS-01 | Title · {QUICK_TITLE} | free text | TextBox (:79) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-CALENDARPANELS-02 | What is it? | choice | Dropdown (:82) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-03 | Title | free text | TextBox (:295) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-CALENDARPANELS-04 | All day | tick or switch | SwitchRow (:297) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-05 | {d.allDay ? 'First day' : 'Day'} | date (picked) | DatePicker (:298) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-06 | Last day | date (picked) | DatePicker (:299) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-07 | Starts | time (typed) | TextField (:303) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F1) |
| C-CALENDARPANELS-08 | Ends | time (typed) | TextField (:304) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F1) |
| C-CALENDARPANELS-09 | Which ones? | choice | InlineChoice (:310) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-10 | Repeats | choice (length, frequency, currency or when) | Dropdown (:318) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-11 | Every | number | TextField (:323) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-CALENDARPANELS-12 | Days, weeks, months or years | choice (length, frequency, currency or when) | Dropdown (:324) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-13 | When does it stop? | choice (length, frequency, currency or when) | Dropdown (:338) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-14 | Last day it repeats | date (picked) | DatePicker (:339) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-15 | How many times | number | TextField (:340) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| C-CALENDARPANELS-16 | Where is it? | choice | Dropdown (:345) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-17 | Location | free text | TextBox (:346) | Notion: a growing text box with its limit shown near the end | set | **Fail**: an in-person place typed with no suggestions (recent places, the client's city) (F13) |
| C-CALENDARPANELS-18 | {INVITED_LABEL} · {INVITED_EXAMPLE} | free text | TextBox (:349) | Notion: a growing text box with its limit shown near the end | set | **Fail**: guests pasted as text, not picked from clients, leads and the Network (F18) |
| C-CALENDARPANELS-19 | Add someone already in the portal · Type a name | search | SearchField (:355) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-20 | Notes | free text | TextBox (:381) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-CALENDARPANELS-21 | Remind me | choice | Dropdown (:382) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-22 | How | choice | InlineChoice (:383) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-23 | Show me as | choice | InlineChoice (:384) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-24 | Private | tick or switch | SwitchRow (:385) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-25 | What is it? | choice | Dropdown (:386) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-26 | Calendar | choice | Dropdown (:387) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-27 | {c.label} | tick or switch | SwitchRow (:406) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-28 | {ASSOCIATES_CALENDAR.label} | tick or switch | SwitchRow (:414) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-CALENDARPANELS-29 | {`A note to ${firstName(tell.name)}`} | name | TextBox (:440) | HubSpot: a name box |  | **Pass**: words only the person can write |

#### calendarPick, `src/pages/coach/calendarPick.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CALENDARPICK-01 | What’s it for? | free text | TextBox (:49) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-CALENDARPICK-02 | {INVITED_LABEL} · {INVITED_EXAMPLE} | free text | TextBox (:51) | Notion: a growing text box with its limit shown near the end | set | **Fail**: guests pasted as text, not picked from clients, leads and the Network (F18) |
| C-CALENDARPICK-03 | Add someone already in the portal · Type a name | search | SearchField (:56) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| C-CALENDARPICK-04 | How long? | choice (length, frequency, currency or when) | InlineChoice (:73) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-CALENDARPICK-05 | Where? | choice | InlineChoice (:74) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPICK-06 | {OFFER_ZONE_LABEL} | choice | Dropdown (:121) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARPICK-07 | How long? | choice (length, frequency, currency or when) | Dropdown (:122) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |

#### calendarWhatHappened, `src/pages/coach/calendarWhatHappened.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CALENDARWHATHAPPENED-01 | {WHAT_HAPPENED_QUESTION} | choice | InlineChoice (:62) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARWHATHAPPENED-02 | (none) | choice | Choice (:85) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-CALENDARWHATHAPPENED-03 | (none) | choice | Choice (:101) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### cancelSession, `src/pages/coach/cancelSession.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-CANCELSESSION-01 | (none) | tick or switch | Checkbox (:28) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### engagementInvoices, `src/pages/coach/engagementInvoices.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ENGAGEMENTINVOICES-01 | When is it due? | choice (length, frequency, currency or when) | InlineChoice (:97) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |

#### engagementParts, `src/pages/coach/engagementParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ENGAGEMENTPARTS-01 | Price of a session · {optional ? 'Optional' : 'For example 150'} | number | TextField (:33) | Stripe: a number box with its unit |  | **Fail**: a price in PriceField, a third money component beside MoneyField and MoneyBox (F20) |
| C-ENGAGEMENTPARTS-02 | Currency | choice (length, frequency, currency or when) | Dropdown (:47) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-03 | What kind of engagement? | choice | InlineChoice (:62) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-04 | How many sessions? · Choose how many | choice | Dropdown (:65) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-05 | How often? | choice (length, frequency, currency or when) | InlineChoice (:75) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-06 | Usual length | choice (length, frequency, currency or when) | InlineChoice (:78) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-07 | How long? | choice (length, frequency, currency or when) | Dropdown (:85) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-08 | (none) | money | PriceField (:90) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-ENGAGEMENTPARTS-09 | Starts | date (picked) | DatePicker (:93) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-10 | Ends | date (picked) | DatePicker (:94) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-11 | {question} | choice | InlineChoice (:116) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-12 | Funded by | person or organisation (picked) | OrganisationPick (:120) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-13 | Billing contact · Optional | short text | TextField (:125) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ENGAGEMENTPARTS-14 | Billing email · Optional | email | TextField (:126) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| C-ENGAGEMENTPARTS-15 | Under which agreement? | choice | InlineChoice (:130) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-16 | How are they invoiced? | choice | InlineChoice (:151) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-ENGAGEMENTPARTS-17 | (none) | money | PriceField (:155) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-ENGAGEMENTPARTS-18 | Name · Optional, e.g. 6-month coaching | name | TextField (:234) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-ENGAGEMENTPARTS-19 | Where are the sessions? | choice | InlineChoice | Calendly: an event type's location (Zoom, phone call, in person) |  | **Pass**: picked, nothing typed (item 61, 118) |
| C-ENGAGEMENTPARTS-20 | Their phone number · Optional, for example +44 7700 900123 | phone | TextField | Calendly: the phone number for a phone call | set | **Pass**: a number only the coach can give |
| C-ENGAGEMENTPARTS-21 | Where is it? | free text | TextField | Google Calendar: the location box | set | **Fail**: an in-person place typed with no suggestions, as Book a call's (F13) |
| C-ENGAGEMENTPARTS-22 | Other lengths they can book | choice (length) | MultiChoice | Calendly: several durations on one event type |  | **Pass**: picked, nothing typed (item 61) |

#### financeParts, `src/pages/coach/financeParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-FINANCEPARTS-01 | {label} · Search clients and organisations | short text | TextField (:335) | Notion: a one-line box |  | **Pass**: WhoPicker's own search box: search and pick clients and organisations |
| C-FINANCEPARTS-02 | (none) | file | input (:378) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-FINANCEPARTS-03 | Description · {many ? 'What this line is for' : (form.what.trim() // 'The same a | short text | TextField (:423) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-FINANCEPARTS-04 | Quantity | number | TextField (:429) | Stripe: a number box with its unit | set | **Pass**: a number typed; checked on save |
| C-FINANCEPARTS-05 | Unit price · {symbol} | number | TextField (:433) | Stripe: a number box with its unit |  | **Fail**: a unit price in a plain box, not the money field (F20) |
| C-FINANCEPARTS-06 | Who is it for? | person or organisation (picked) | WhoPicker (:516) | HubSpot: search and pick, or add new |  | **Pass**: picked, nothing typed |
| C-FINANCEPARTS-07 | What is it for? · A keynote, a team day or anything else | short text | TextField (:517) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-FINANCEPARTS-08 | Currency | choice (length, frequency, currency or when) | Dropdown (:519) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-FINANCEPARTS-09 | When is it due? | choice (length, frequency, currency or when) | InlineChoice (:520) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-FINANCEPARTS-10 | {`Pause reminders for ${firstWord}`} | tick or switch | SwitchRow (:600) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### frameParts, `src/pages/coach/frameParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-FRAMEPARTS-01 | Search everything · Search everything | search | input (:225) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| C-FRAMEPARTS-02 | (none) | date (picked) | DateSwitch (:246) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |

#### googleCalendars, `src/pages/coach/googleCalendars.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-GOOGLECALENDARS-01 | {c.name} | tick or switch | SwitchRow (:54) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### panels, `src/pages/coach/needsYou/panels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-PANELS-01 | The email’s words | email (as text) | TextBox (:57) | Gmail: an address box that checks the address | set | **Pass**: words only the person can write |
| C-PANELS-02 | (none) | tick or switch | Checkbox (:175) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-PANELS-03 | {`What should ${coachFirst} change?`} | free text | TextBox (:369) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-PANELS-04 | What’s the purchase order? · e.g. PO-48213 | short text | TextField (:417) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-PANELS-05 | What’s the new price? | money | MoneyField (:480) | Stripe Invoicing: amount with its currency |  | **Pass**: an amount typed, its currency beside it |
| C-PANELS-06 | From when? | choice (length, frequency, currency or when) | InlineChoice (:481) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |

#### InvoiceSent (/coach/invoices/:id), `src/pages/coach/orgBilling/InvoiceSent.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-INVOICESENT-01 | How much should go back? | choice | InlineChoice (:103) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-INVOICESENT-02 | How much? · {currency === 'GBP' ? 'e.g. 120' : undefined} | number | TextField (:107) | Stripe: a number box with its unit |  | **Fail**: an amount in a plain box, not the money field with its currency (F20) |

#### NewInvoice (/coach/organisations/:id/invoices/new), `src/pages/coach/orgBilling/NewInvoice.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-NEWINVOICE-01 | (none) | tick or switch | Checkbox (:127) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-NEWINVOICE-02 | (none) | file | input (:184) | Gmail and Drive: attach, drop or choose |  | **Pass**: picked, nothing typed |
| C-NEWINVOICE-03 | What’s the purchase order? | short text | TextField (:190) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-NEWINVOICE-04 | What’s your supplier number? | short text | TextField (:194) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-NEWINVOICE-05 | Do they have a reference? | short text | TextField (:197) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-NEWINVOICE-06 | What’s your hourly rate for this invoice? · e.g. £300 | number | TextField (:200) | Stripe: a number box with its unit |  | **Fail**: an hourly rate in a plain box with an e.g. £300 placeholder (F20) |

#### OrgBilling (/coach/organisations/:id/billing), `src/pages/coach/orgBilling/OrgBilling.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-ORGBILLING-01 | What’s their legal name? | name | TextField (:125) | HubSpot: a name box | set | **Pass**: words only the person can write |
| C-ORGBILLING-02 | What’s their billing address? | free text | TextBox (:126) | Notion: a growing text box with its limit shown near the end | set | **Fail**: a billing address in one box; the country isn't picked (Stripe asks it as a pick) (F31) |
| C-ORGBILLING-03 | Where do invoices go? | email | TextField (:128) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| C-ORGBILLING-04 | What’s your supplier number with them? · e.g. SUP-004417 | short text | TextField (:135) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGBILLING-05 | Needs a purchase order | tick or switch | SwitchRow (:136) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-ORGBILLING-06 | What’s the purchase order? | short text | TextField (:137) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGBILLING-07 | Do they have a reference? · e.g. a cost centre or project | short text | TextField (:138) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-ORGBILLING-08 | What’s your hourly rate for them? · e.g. £300 | number | TextField (:140) | Stripe: a number box with its unit |  | **Fail**: an hourly rate in a plain box with an e.g. £300 placeholder (F20) |
| C-ORGBILLING-09 | When do they settle? | choice (length, frequency, currency or when) | InlineChoice (:143) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-ORGBILLING-10 | Add a timesheet page | tick or switch | SwitchRow (:150) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-ORGBILLING-11 | Evidence must be attached | tick or switch | SwitchRow (:151) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-ORGBILLING-12 | They want invoices on their supplier portal | tick or switch | SwitchRow (:152) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-ORGBILLING-13 | What’s their portal’s address? · https:// | short text | TextField (:155) | Notion: a one-line box | set | **Pass**: words only the person can write |

#### parts, `src/pages/coach/parts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-PARTS-01 | {label} | choice | select (:271) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-PARTS-02 | {label} | date (typed) | input (:278) | Google Calendar: the date picker (MonthGrid picker) |  | **Fail**: a date typed into the browser’s date box, not the date picker (F12) |

#### pastParts, `src/pages/coach/pastParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-PASTPARTS-01 | {PAST_WORDS.note(first)} | free text | TextBox (:69) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### peopleParts, `src/pages/coach/peopleParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-PEOPLEPARTS-01 | {search.label} · {search.label} | search | SearchField (:37) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### sessionParts, `src/pages/coach/sessionParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-SESSIONPARTS-01 | Which day? · Choose a day | date (picked) | DatePicker (:120) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-SESSIONPARTS-02 | What time? | time (typed) | TextField (:121) | Google Calendar: a 15-minute time list (TimePick) |  | **Fail**: a time typed into the browser’s time box, not picked (F2) |
| C-SESSIONPARTS-03 | How long is it? | choice (length, frequency, currency or when) | InlineChoice (:124) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-SESSIONPARTS-04 | What kind is it? | choice | Dropdown (:125) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### todayParts, `src/pages/coach/todayParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-TODAYPARTS-01 | When will you do it? | choice (length, frequency, currency or when) | Dropdown (:476) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-TODAYPARTS-02 | How was your energy this week? | choice (length, frequency, currency or when) | InlineChoice (:657) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-TODAYPARTS-03 | (none) | choice | EnergyChoice (:682) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODAYPARTS-04 | (none) | choice | EnergyChoice (:751) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODAYPARTS-05 | What would you change? · e.g. Keep Wednesday mornings for writing | free text | TextBox (:785) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### todoAdd, `src/pages/coach/todoAdd.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-TODOADD-01 | What needs doing? · {placeholder} | short text | input (:85) | Notion: a one-line box | set | **Pass**: words only the person can write |
| C-TODOADD-02 | What needs doing? | short text | MarkedBox (:152) | Notion: a one-line box |  | **Pass**: words only the person can write |
| C-TODOADD-03 | Another day | date (picked) | DatePicker (:182) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-TODOADD-04 | Time | choice | Dropdown (:185) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOADD-05 | Search your clients and leads · Search your clients and leads | search | SearchField (:204) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### todoParts, `src/pages/coach/todoParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| C-TODOPARTS-01 | {label} | choice | Dropdown (:619) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-02 | New item · New item | free text | TextBox (:666) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-TODOPARTS-03 | To-do | free text | TextBox (:741) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-TODOPARTS-04 | When I’ll do it | date (picked) | DayChoice (:757) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-05 | Deadline | date (picked) | DayChoice (:758) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-06 | {picking === 'when' ? 'Which day will you do it?' : 'Which day is the deadline?' | date (picked) | DatePicker (:762) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-07 | Time, if it has one | time (picked) | TimePick (:768) | Google Calendar: a 15-minute time list (TimePick) |  | **Pass**: picked from the one time picker, or typed as people type it (F5, fixed in cycle 4) |
| C-TODOPARTS-08 | After work | tick or switch | SwitchRow (:773) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-09 | List | choice | Dropdown (:778) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-10 | Heading | choice | Dropdown (:782) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-11 | Client | choice | Dropdown (:787) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-12 | How long will it take? | choice (length, frequency, currency or when) | Dropdown (:800) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-13 | Repeats | choice (length, frequency, currency or when) | Dropdown (:810) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| C-TODOPARTS-14 | Notes · Anything to remember | free text | TextBox (:834) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| C-TODOPARTS-15 | Reminder | choice | Dropdown (:865) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

### Partner (Health Check partner) (5 fields)

#### PartnerApp, `src/pages/coach/PartnerApp.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| R-PARTNERAPP-01 | Which organisation is it for? | short text | TextField (:133) | Notion: a one-line box | set | **Pass**: a partner keeps no organisation records, so the name is the link's label |
| R-PARTNERAPP-02 | What’s their first name? | name | TextField (:137) | HubSpot: a name box | set | **Pass**: words only the person can write |
| R-PARTNERAPP-03 | What’s their email? | email | TextField (:141) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| R-PARTNERAPP-04 | (none) | tick or switch | Checkbox (:275) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| R-PARTNERAPP-05 | {AW.fullName} | short text | TextField (:279) | Notion: a one-line box | set | **Pass**: words only the person can write |

### Client (232 fields)

#### NamingModal, `src/components/NamingModal.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-NAMINGMODAL-01 | {`Name for your ${itemType}`} · Type here | name | TextField (:38) | HubSpot: a name box |  | **Pass**: words only the person can write |

#### PersonalGoalModal, `src/components/PersonalGoalModal.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PERSONALGOALMODAL-01 | Your Mission · Type here | free text | TextBox (:55) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### SiteMenu, `src/components/SiteMenu.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SITEMENU-01 | (none) | search | ClientSearch (:259) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### SettleChoice, `src/components/agreements/SettleChoice.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SETTLECHOICE-01 | {SETTLE_QUESTION} | choice | InlineChoice (:18) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### SigningChoices, `src/components/agreements/SigningChoices.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SIGNINGCHOICES-01 | (none) | tick or switch | Checkbox (:12) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-SIGNINGCHOICES-02 | (none) | tick or switch | Checkbox (:13) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### OwnQuestionsSection, `src/components/ownQuestions/OwnQuestionsSection.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-OWNQUESTIONSSECTION-01 | What’s your question? · {exampleFor(question.tool, role)} | free text | TextBox (:230) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-OWNQUESTIONSSECTION-02 | How will you answer it? | choice | SegmentedControl (:243) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-OWNQUESTIONSSECTION-03 | Which words fit your question? | choice | Dropdown (:251) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### ownSteps, `src/components/ownQuestions/ownSteps.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-OWNSTEPS-01 | {q.wording} | choice | Choice (:100) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-OWNSTEPS-02 | Your answer | free text | TextBox (:125) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### HistoryList, `src/components/ui/HistoryList.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-HISTORYLIST-01 | {search.label} · {search.placeholder} | search | SearchField (:159) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| P-HISTORYLIST-02 | {filterLabel} | choice | Dropdown (:174) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-HISTORYLIST-03 | {subLabels[activeFilter] // `Which kind of ${activeFilterDef.label.toLowerCase() | choice | Dropdown (:181) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### NameDialog, `src/components/ui/NameDialog.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-NAMEDIALOG-01 | Name | name | TextBox (:63) | HubSpot: a name box | set | **Pass**: words only the person can write |

#### BreathingPage (/breathe), `src/pages/BreathingPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-BREATHINGPAGE-01 | How long? | choice (length, frequency, currency or when) | SegmentedControl (:271) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| P-BREATHINGPAGE-02 | Orb | choice | SegmentedControl (:281) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-BREATHINGPAGE-03 | Sound | choice | Dropdown (:293) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### DailyJournal (/daily-journal), `src/pages/DailyJournal.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-DAILYJOURNAL-01 | {i === 0 ? 'Journal' : 'Journal, continued'} · {i === lastTIndex ? 'Start writin | free text | TextBox (:445) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### EditPersonalDetails (/edit-profile), `src/pages/EditPersonalDetails.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-EDITPERSONALDETAILS-01 | First name · Type here | name | TextField (:268) | HubSpot: a name box | set | **Pass**: words only the person can write |
| P-EDITPERSONALDETAILS-02 | Last name · Type here | name | TextField (:285) | HubSpot: a name box | set | **Pass**: words only the person can write |
| P-EDITPERSONALDETAILS-03 | edit-email | email | input (:303) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| P-EDITPERSONALDETAILS-04 | Role, optional · Type here | short text | TextField (:314) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-EDITPERSONALDETAILS-05 | Organisation, optional · Type here | short text | TextField (:324) | Notion: a one-line box |  | **Pass**: the client's own employer; there's no list of theirs to pick from |

#### Home (/welcome), `src/pages/Home.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-HOME-01 | What needs doing? · What do you need to do? | short text | input (:555) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-HOME-02 | Which Strategy does it serve? · Choose a Strategy | choice | Dropdown (:574) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-HOME-03 | Which week? | choice (length, frequency, currency or when) | Dropdown (:577) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| P-HOME-04 | (none) | search | SearchBox (:664) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### IfThenPlanning (/pressure-plan), `src/pages/IfThenPlanning.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-IFTHENPLANNING-01 | {PP.QUESTIONS.moment} | free text | TextBox (:48) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-IFTHENPLANNING-02 | Which day? | date (picked) | DatePicker (:56) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-IFTHENPLANNING-03 | {PP.NO_DATE} | choice | MultiChoice (:57) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-IFTHENPLANNING-04 | {PP.QUESTIONS.well} | free text | TextBox (:70) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-IFTHENPLANNING-05 | {PP.holdQuestion(m.text)} | choice | Choice (:85) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-IFTHENPLANNING-06 | {PP.actQuestion(m.text)} | free text | TextBox (:103) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-IFTHENPLANNING-07 | {PP.QUESTIONS.chance} | free text | TextBox (:123) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-IFTHENPLANNING-08 | {r.label} | free text | TextBox (:146) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### InversionStep1Goal (/pre-mortem), `src/pages/InversionStep1Goal.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-INVERSIONSTEP1GOAL-01 | {PM.QUESTIONS.plan} | free text | TextBox (:39) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-INVERSIONSTEP1GOAL-02 | {PM.QUESTIONS.likely} | choice | MultiChoice (:51) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-INVERSIONSTEP1GOAL-03 | {PM.QUESTIONS.hurt} | choice | MultiChoice (:59) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-INVERSIONSTEP1GOAL-04 | {PM.preventQuestion(cause.text)} | free text | TextBox (:70) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-INVERSIONSTEP1GOAL-05 | {PM.warnQuestion(cause.text)} | free text | TextBox (:83) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### MyAccount (/my-account), `src/pages/MyAccount.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-MYACCOUNT-01 | Show my Mission at the top of every page | tick or switch | SwitchRow (:274) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-MYACCOUNT-02 | (none) | choice | ColourModeChoice (:283) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-MYACCOUNT-03 | Show the Breathe button | tick or switch | SwitchRow (:302) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### MyJournal, `src/pages/MyJournal.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-MYJOURNAL-01 | {dateLabel} | date (picked) | DatePicker (:238) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-MYJOURNAL-02 | {r.label} | choice | PillChoice (:256) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-MYJOURNAL-03 | {q.label} · Type here | free text | TextBox (:273) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### OnboardingMission (/onboarding-mission), `src/pages/OnboardingMission.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-ONBOARDINGMISSION-01 | Your Mission · Type here | free text | TextBox (:173) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### PersonalOperatingPlanEdit, `src/pages/PersonalOperatingPlanEdit.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PERSONALOPERATINGPLANEDIT-01 | Your Mission statement · Define your Mission in clear, compelling language... | free text | TextBox (:434) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PERSONALOPERATINGPLANEDIT-02 | {`Strategy ${sIndex + 1} name`} · Strategy name | name | TextBox (:447) | HubSpot: a name box | set | **Pass**: words only the person can write |
| P-PERSONALOPERATINGPLANEDIT-03 | {`Strategy ${sIndex + 1} description`} · Why does this matter? How does it suppo | free text | TextBox (:448) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PERSONALOPERATINGPLANEDIT-04 | {`Tactic ${tIndex + 1}`} · What's the specific action? | free text | TextBox (:466) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PERSONALOPERATINGPLANEDIT-05 | {`Tactic ${tIndex + 1} tracking type`} | choice | SegmentedControl (:473) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PERSONALOPERATINGPLANEDIT-06 | (none) | number | input (:490) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| P-PERSONALOPERATINGPLANEDIT-07 | Unit · £, hours... | short text | TextField (:498) | Notion: a one-line box | set | **Fail**: an objective's unit typed; the page isn't routed any more (dead code) (F27) |

#### PersonalOperatingPlanReview, `src/pages/PersonalOperatingPlanReview.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PERSONALOPERATINGPLANREVIEW-01 | (none) | tick or switch | Checkbox (:334) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-PERSONALOPERATINGPLANREVIEW-02 | (none) | number | input (:355) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| P-PERSONALOPERATINGPLANREVIEW-03 | {`Reflection or comment on ${tactic.action}`} · Add a reflection or comment... | free text | TextBox (:361) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### PlanMeeting (/plan-meeting), `src/pages/PlanMeeting.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PLANMEETING-01 | {MP.QUESTIONS[key]} | free text | TextBox (:33) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-PLANMEETING-02 | {MP.QUESTIONS.kind} | choice | Choice (:43) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMEETING-03 | {MP.NOTHING} | choice | MultiChoice (:91) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### PlanMyDayStep1, `src/pages/PlanMyDayStep1.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PLANMYDAYSTEP1-01 | {q.label} · Type here | free text | TextBox (:234) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### ReviewPlan, `src/pages/ReviewPlan.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-REVIEWPLAN-01 | {q.label} · Type here | free text | TextBox (:332) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### StopDoingAudit (/time-audit), `src/pages/StopDoingAudit.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-STOPDOINGAUDIT-01 | {`Activity ${index + 1}`} · Type here | free text | TextBox (:260) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-STOPDOINGAUDIT-02 | {`Action for ${item.activity}`} | choice | Choice (:300) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-STOPDOINGAUDIT-03 | Which one will you take action on first? · Choose an activity... | choice | Choice (:310) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-STOPDOINGAUDIT-04 | How specifically will you take action on this? · Type here | free text | TextBox (:323) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-STOPDOINGAUDIT-05 | What will you do with the time instead? · Type here | free text | TextBox (:327) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### ToughConversationStep1Feedback (/give-difficult-feedback), `src/pages/ToughConversationStep1Feedback.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-01 | What would success look like for you? | free text | TextBox (:172) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-02 | What have you noticed? | short text | FormField (:207) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-03 | What have you noticed? · I’ve noticed… | free text | TextBox (:208) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-04 | What’s the impact of that? | short text | FormField (:210) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-05 | What’s the impact of that? · The impact of that is… | free text | TextBox (:211) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-06 | What do you need from them? | short text | FormField (:213) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP1FEEDBACK-07 | What do you need from them? · So, what I need from you is… | free text | TextBox (:214) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### ToughConversationStep2Coaching (/give-difficult-feedback/questions), `src/pages/ToughConversationStep2Coaching.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-TOUGHCONVERSATIONSTEP2COACHING-01 | When and where will you have the conversation? | free text | TextBox (:242) | Notion: a growing text box with its limit shown near the end |  | **Fail**: the commit's when typed in a sentence, not picked (the Draft 6 tools pick a day and time) (F24) |
| P-TOUGHCONVERSATIONSTEP2COACHING-02 | Edit your script · Type here | free text | TextBox (:273) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-TOUGHCONVERSATIONSTEP2COACHING-03 | (none) | tick or switch | Checkbox (:333) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-TOUGHCONVERSATIONSTEP2COACHING-04 | Add your own question · Type here | free text | TextBox (:341) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### Plan, `src/pages/account/Plan.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PLAN-01 | {PLAN_WORDS.howOften} | choice (length, frequency, currency or when) | SegmentedControl (:171) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |

#### ProfileFields, `src/pages/account/ProfileFields.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PROFILEFIELDS-01 | {label} | short text | TextField (:61) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-PROFILEFIELDS-02 | What should we call you? | short text | TextField (:196) | Notion: a one-line box |  | **Pass**: words only the person can write |
| P-PROFILEFIELDS-03 | What’s your last name? | name | SavingBox (:212) | HubSpot: a name box |  | **Pass**: words only the person can write |
| P-PROFILEFIELDS-04 | What’s your email? | email | TextField (:222) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| P-PROFILEFIELDS-05 | Which best describes you? | choice | Choice (:238) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PROFILEFIELDS-06 | {`What’s your ${words.organisation}?`} | short text | SavingBox (:241) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### AgreementParts, `src/pages/coaching/AgreementParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-AGREEMENTPARTS-01 | {bare ? undefined : label} · {bare ? label : undefined} | choice | InlineChoice (:144) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Coaching, `src/pages/coaching/Coaching.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-COACHING-01 | What do you want to talk about next time? | free text | TextBox (:293) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-COACHING-02 | (none) | tick or switch | Checkbox (:322) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### CoachingSessions, `src/pages/coaching/CoachingSessions.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-COACHINGSESSIONS-01 | Day | choice | InlineChoice (:40) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Settle, `src/pages/coaching/Settle.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SETTLE-01 | {SETTLE_QUESTION} | choice | InlineChoice (:181) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### SignAgreement, `src/pages/coaching/SignAgreement.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SIGNAGREEMENT-01 | {FULL_NAME} | short text | TextField (:290) | Notion: a one-line box | set | **Pass**: words only the person can write |
| P-SIGNAGREEMENT-02 | {name} | signature (typed name) | SignBox (:294) | DocuSign: type your name to sign |  | **Pass**: picked, nothing typed |
| P-SIGNAGREEMENT-03 | (none) | tick or switch | Checkbox (:298) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-SIGNAGREEMENT-04 | (none) | tick or switch | Checkbox (:300) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-SIGNAGREEMENT-05 | (none) | choice | SettleSwitch (:303) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### EmailPreview, `src/pages/emailPreview/EmailPreview.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-EMAILPREVIEW-01 | Which email | choice | Choice (:29) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-EMAILPREVIEW-02 | Width | choice | SegmentedControl (:30) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### EmotionalWashTool, `src/pages/emotionalWash/EmotionalWashTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-EMOTIONALWASHTOOL-01 | {question('words')} | choice | MultiChoice (:123) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-EMOTIONALWASHTOOL-02 | Your own word | free text | TextBox (:141) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-EMOTIONALWASHTOOL-03 | {question('what')} | free text | TextBox (:274) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-EMOTIONALWASHTOOL-04 | {question('family')} | choice | Choice (:287) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-EMOTIONALWASHTOOL-05 | {question('strength')} | choice | Choice (:313) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-EMOTIONALWASHTOOL-06 | {question('story')} | free text | TextBox (:329) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-EMOTIONALWASHTOOL-07 | {question('d', th)} | choice | Choice (:370) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-EMOTIONALWASHTOOL-08 | {question('c', th)} | free text | TextBox (:394) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-EMOTIONALWASHTOOL-09 | When | date (picked) | DatePicker (:401) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-EMOTIONALWASHTOOL-10 | Which Strategy does it serve? | choice | Choice (:411) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### GetUnstuckTool, `src/pages/getUnstuck/GetUnstuckTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-GETUNSTUCKTOOL-01 | {question('goal', plan)} · {PLACEHOLDER.goal} | free text | TextBox (:186) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-GETUNSTUCKTOOL-02 | {question('will', plan)} | choice | MultiChoice (:209) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### HealthCheckInside, `src/pages/healthCheckInside/HealthCheckInside.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-HEALTHCHECKINSIDE-01 | Team · e.g. Leadership team | short text | TextField (:719) | Notion: a one-line box | set | **Pass**: words only the person can write |

#### PeakMoments, `src/pages/peakMoments/PeakMoments.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PEAKMOMENTS-01 | What is it called? · e.g. Cup final | free text | TextBox (:338) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PEAKMOMENTS-02 | Is it for work or your personal life? | choice | Choice (:357) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-03 | What do you need from it? | choice | Choice (:375) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-04 | One day or several? | choice | Choice (:393) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-05 | {m.span === SPAN.days ? 'First day' : 'Which day?'} | date (picked) | DatePicker (:401) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-06 | Last day | date (picked) | DatePicker (:408) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-07 | Search for its city · Search for its city | search | SearchField (:428) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-08 | Where is it? | choice | Choice (:435) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-09 | Does it repeat? | choice (length, frequency, currency or when) | Choice (:458) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-10 | When does it stop? · It keeps going | date (picked) | DatePicker (:467) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-11 | {reviewQuestion(moment.kind, moment.name)} | choice | Choice (:598) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PEAKMOMENTS-12 | {REVIEW_HELPED} | free text | TextBox (:614) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PEAKMOMENTS-13 | {REVIEW_NEXT} | free text | TextBox (:623) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PEAKMOMENTS-14 | {REVIEW_NEXT_CHANCE} | free text | TextBox (:637) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### CheckIn (/monthly-review, /monthly-review/:month +1), `src/pages/performance/CheckIn.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-CHECKIN-01 | (none) | list of rows | PriorityRows (:513) | Todoist: one row each, add and remove | set | **Pass**: picked, nothing typed |
| P-CHECKIN-02 | {g.question} | free text | TextBox (:523) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-CHECKIN-03 | {q.statement // q.question} | choice | Choice (:715) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-CHECKIN-04 | {d.label} | number (stepped) | Stepper (:788) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| P-CHECKIN-05 | Other drinks, in units | number | NumberField (:793) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| P-CHECKIN-06 | How do you want to add it? | choice | Choice (:1107) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-CHECKIN-07 | What needs doing? | free text | TextBox (:1124) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-CHECKIN-08 | {strategyName ? 'Which Strategy does it serve?' : 'Which Strategy?'} | choice | Choice (:1126) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### CoachingCommitments, `src/pages/performance/CoachingCommitments.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-COACHINGCOMMITMENTS-01 | {`Did “${a.title}” happen?`} | choice | SegmentedControl (:41) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### CommitTodo, `src/pages/performance/CommitTodo.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-COMMITTODO-01 | {question} | free text | TextBox (:11) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-COMMITTODO-02 | {COMMIT_STRATEGY} | choice | Dropdown (:13) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Dashboard (/dashboard), `src/pages/performance/Dashboard.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-DASHBOARD-01 | Show | choice | Dropdown (:449) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-DASHBOARD-02 | Show | choice | SegmentedControl (:455) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-DASHBOARD-03 | (none) | choice | SpanSwitch (:533) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### PerformanceSprint (/performance-sprint), `src/pages/performance/PerformanceSprint.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PERFORMANCESPRINT-01 | Log by | choice | SegmentedControl (:584) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PERFORMANCESPRINT-02 | How much does it move its Strategy? | choice | Choice (:769) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### PlanBuilder (/performance-plan/build, /performance-plan/edit), `src/pages/performance/PlanBuilder.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PLANBUILDER-01 | My Mission · {MISSION_PLACEHOLDER[role]} | free text | TextBox (:382) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANBUILDER-02 | What do you want to be known for? | free text | TextBox (:391) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-PLANBUILDER-03 | Who do you serve? | name | TextBox (:396) | HubSpot: a name box |  | **Pass**: a Mission question in the person's own words |
| P-PLANBUILDER-04 | What does great look like in 3 years? | free text | TextBox (:397) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-PLANBUILDER-05 | {`Strategy ${j + 1}`} · {`e.g. ${ideas[1]}`} | free text | TextBox (:450) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANBUILDER-06 | Which Strategy? | choice | Dropdown (:536) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANBUILDER-07 | Which days do you work? | choice | MultiChoice (:573) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANBUILDER-08 | How long is your first Performance Sprint? | choice (length, frequency, currency or when) | SprintLengthChoice (:591) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| P-PLANBUILDER-09 | (none) | choice | SprintStartChoice (:597) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANBUILDER-10 | (none) | choice | StandardChoice (:603) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### PlanMyDay (/daily-plan, /daily-plan/:date), `src/pages/performance/PlanMyDay.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PLANMYDAY-01 | How well? | choice | InlineChoice (:774) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-02 | {leadUpQuestion(leadUp.moment.kind, leadUp.moment.name)} | name | TextBox (:795) | HubSpot: a name box | set | **Pass**: words only the person can write |
| P-PLANMYDAY-03 | Your recent answers | choice | Choice (:799) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-04 | One thing you’re grateful for today | free text | TextBox (:810) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANMYDAY-05 | {name} | choice | Choice (:822) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-06 | How you want to be today | free text | TextBox (:826) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANMYDAY-07 | What needs doing? · What do you need to do? | short text | input (:852) | Notion: a one-line box | set | **Pass**: words only the person can write |
| P-PLANMYDAY-08 | Which Strategy does it serve? · Choose a Strategy | choice | Dropdown (:872) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-09 | What will you do today? | choice | MultiChoice (:879) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-10 | From your Backlog | choice | MultiChoice (:899) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-11 | Which of your Strategies does today move forward? | choice | MultiChoice (:923) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-PLANMYDAY-12 | {RISK_QUESTION} | free text | TextBox (:942) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANMYDAY-13 | {responseQuestion(answers.risk)} | free text | TextBox (:943) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### PlanPartPanel, `src/pages/performance/PlanPartPanel.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PLANPARTPANEL-01 | My Mission · {MISSION_PLACEHOLDER[role]} | free text | TextBox (:201) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANPARTPANEL-02 | What is the Strategy? | free text | TextBox (:228) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PLANPARTPANEL-03 | Which Outcome Objectives does it serve? · Which Outcome Objectives does it serve | choice | MultiChoice (:237) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Recovery (/recovery, /recovery/today +1), `src/pages/performance/Recovery.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-RECOVERY-01 | (none) | tick or switch | Checkbox (:171) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| P-RECOVERY-02 | What will help you recharge today? · e.g. An evening with no screens | free text | TextBox (:325) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-RECOVERY-03 | Total hours | number (stepped) | Stepper (:554) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| P-RECOVERY-04 | Quality | choice | Choice (:569) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-RECOVERY-05 | How are you feeling? | choice | Choice (:633) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### ReviewMyDay (/daily-review, /daily-review/:date), `src/pages/performance/ReviewMyDay.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-REVIEWMYDAY-01 | Did you do it? | choice | Choice (:669) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-REVIEWMYDAY-02 | How did you want to be today? | choice | Choice (:689) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-REVIEWMYDAY-03 | {wayQuestion(way)} | choice | Choice (:706) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-REVIEWMYDAY-04 | {whereQuestion(way)} | free text | TextBox (:715) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-REVIEWMYDAY-05 | What went well today? | free text | TextBox (:774) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-REVIEWMYDAY-06 | What will you do differently tomorrow? | free text | TextBox (:801) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-REVIEWMYDAY-07 | Which of your Strategies moved today? | choice | LevelChoice (:812) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-REVIEWMYDAY-08 | (none) | list of rows | PriorityRows (:834) | Todoist: one row each, add and remove | set | **Pass**: picked, nothing typed |
| P-REVIEWMYDAY-09 | What else is on your mind? | free text | TextBox (:842) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-REVIEWMYDAY-10 | In your own words · e.g. Calm under pressure | free text | TextBox (:1033) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### SprintReview (/performance-sprint/review), `src/pages/performance/SprintReview.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SPRINTREVIEW-01 | What worked best | free text | TextBox (:398) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-SPRINTREVIEW-02 | What would make the next sprint better | free text | TextBox (:416) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-SPRINTREVIEW-03 | What’s next? | choice | Choice (:516) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### SprintStart (/performance-sprint/start), `src/pages/performance/SprintStart.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-SPRINTSTART-01 | (none) | choice | SprintLengthChoice (:444) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-SPRINTSTART-02 | What do you want to call it? · {SPRINT_LABEL_PLACEHOLDER[role]} | free text | TextBox (:446) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-SPRINTSTART-03 | (none) | choice | SprintStartChoice (:464) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-SPRINTSTART-04 | What’s your performance standard this time? | choice | StandardChoice (:471) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-SPRINTSTART-05 | Which Strategy? | choice | Dropdown (:515) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### WeeklyDebrief (/performance-sprint/debrief, /performance-sprint/debrief/:sprintId/:week), `src/pages/performance/WeeklyDebrief.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-WEEKLYDEBRIEF-01 | {label} | free text | TextBox (:811) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-WEEKLYDEBRIEF-02 | {scalingQuestion(week)} | choice (length, frequency, currency or when) | InlineChoice (:835) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| P-WEEKLYDEBRIEF-03 | {notLower} | free text | TextBox (:852) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-WEEKLYDEBRIEF-04 | {STRESS_QUESTION} | choice | Choice (:898) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-WEEKLYDEBRIEF-05 | {`Share with ${view.coach}`} | tick or switch | SwitchRow (:1075) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### PrepareConversationTool, `src/pages/prepareConversation/PrepareConversationTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-PREPARECONVERSATIONTOOL-01 | {QUESTIONS[key]} | free text | TextBox (:53) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-PREPARECONVERSATIONTOOL-02 | {QUESTIONS.how} | free text | TextBox (:101) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### TeamCheckTool, `src/pages/teamCheck/TeamCheckTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-TEAMCHECKTOOL-01 | What’s their name? · e.g. Sam Carter | name | TextField (:211) | HubSpot: a name box | set | **Pass**: words only the person can write |
| P-TEAMCHECKTOOL-02 | What’s their role? · e.g. Head of Marketing | short text | TextField (:212) | Notion: a one-line box | set | **Pass**: words only the person can write |
| P-TEAMCHECKTOOL-03 | Who reports to you | list of rows | NameRows (:267) | Todoist: one row each, add and remove |  | **Pass**: picked, nothing typed |
| P-TEAMCHECKTOOL-04 | {question('w', s.person)} | free text | TextBox (:289) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-TEAMCHECKTOOL-05 | {question(s.kind, s.person)} | choice | Choice (:306) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-TEAMCHECKTOOL-06 | {question('c', commitPerson(check))} | free text | TextBox (:326) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### Draft6Parts, `src/pages/toolFocus/Draft6Parts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-DRAFT6PARTS-01 | {question} | free text | TextBox (:32) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| P-DRAFT6PARTS-02 | {dayLabel} | date (picked) | DatePicker (:34) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-DRAFT6PARTS-03 | Time, if it has one; What time? | time (picked) | TimePick (:39) | Google Calendar: a 15-minute time list (TimePick) |  | **Pass**: picked from the one time picker, optional but the Pressure plan's (F6 and R3, fixed in cycle 4) |
| P-DRAFT6PARTS-04 | {f.label} | free text | TextBox (:55) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### TravelPlan, `src/pages/travelPlan/TravelPlan.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-TRAVELPLAN-01 | From | place (searched, own list) | PlaceField (:231) | Google Flights: city and airport search |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-02 | To | place (searched, own list) | PlaceField (:232) | Google Flights: city and airport search |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-03 | Leaves | date and time (typed) | TextField (:233) | Google Calendar: date picker then time list |  | **Fail**: a date and time typed together (F11) |
| P-TRAVELPLAN-04 | {landsLabel} | date and time (typed) | TextField (:234) | Google Calendar: date picker then time list |  | **Fail**: a date and time typed together (F11) |
| P-TRAVELPLAN-05 | {`What do you need to be sharpest for in ${city}?`} | choice | MultiChoice (:378) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-06 | Name · e.g. Keynote at the sales conference | name | TextBox (:390) | HubSpot: a name box | set | **Pass**: words only the person can write |
| P-TRAVELPLAN-07 | Day | date (a drop-down of dates) | Dropdown (:401) | Google Calendar: the date picker |  | **Fail**: a day chosen from a drop-down of dates, not the date picker (F32) |
| P-TRAVELPLAN-08 | Start time | choice | Dropdown (:402) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-09 | Bedtime | choice | Dropdown (:469) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-10 | Wake time | choice | Dropdown (:470) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-11 | Start time | choice | Dropdown (:810) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-TRAVELPLAN-12 | Day | date (a drop-down of dates) | Dropdown (:817) | Google Calendar: the date picker |  | **Fail**: a day chosen from a drop-down of dates, not the date picker (F32) |
| P-TRAVELPLAN-13 | Start time | choice | Dropdown (:818) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### WheelAreas, `src/pages/wheelOfLife/WheelAreas.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-WHEELAREAS-01 | Name your area · e.g. Travel | name | TextBox (:144) | HubSpot: a name box | set | **Pass**: words only the person can write |

#### WheelCheckIn, `src/pages/wheelOfLife/WheelCheckIn.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-WHEELCHECKIN-01 | {label} | free text | TextBox (:194) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-WHEELCHECKIN-02 | {question} | choice | InlineChoice (:205) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-WHEELCHECKIN-03 | {question} | choice | Choice (:225) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-WHEELCHECKIN-04 | What gives you energy? | free text | TextBox (:246) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-WHEELCHECKIN-05 | What drains it? | free text | TextBox (:247) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| P-WHEELCHECKIN-06 | When? | date (picked) | DatePicker (:257) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-WHEELCHECKIN-07 | {COMMIT_STRATEGY} | choice | Dropdown (:262) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### WheelResults, `src/pages/wheelOfLife/WheelResults.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| P-WHEELRESULTS-01 | Date range | choice | Choice (:197) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| P-WHEELRESULTS-02 | From | date (picked) | DatePicker (:207) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-WHEELRESULTS-03 | To | date (picked) | DatePicker (:210) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| P-WHEELRESULTS-04 | Chart style | choice | SegmentedControl (:297) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

### Strategic Alignment Health Check (outside and inside) (12 fields)

#### HealthCheckPage, `src/health-check/HealthCheckPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| H-HEALTHCHECKPAGE-01 | Email | email | TextField (:723) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| H-HEALTHCHECKPAGE-02 | Access code | short text | TextField (:724) | Notion: a one-line box | set | **Pass**: words only the person can write |

#### HealthCheckCompare, `src/pages/healthCheck/HealthCheckCompare.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| H-HEALTHCHECKCOMPARE-01 | Earlier version | choice | Dropdown (:44) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| H-HEALTHCHECKCOMPARE-02 | Later version | choice | Dropdown (:45) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### HealthCheckResults, `src/pages/healthCheck/HealthCheckResults.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| H-HEALTHCHECKRESULTS-01 | Important means above | choice | Dropdown (:137) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| H-HEALTHCHECKRESULTS-02 | Sort by | choice | Dropdown (:147) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### HealthCheckTool, `src/pages/healthCheck/HealthCheckTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| H-HEALTHCHECKTOOL-01 | Started | choice | Dropdown (:180) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| H-HEALTHCHECKTOOL-02 | Due to finish | choice | Dropdown (:190) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| H-HEALTHCHECKTOOL-03 | (none) | date (picked) | CalendarPopover (:200) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| H-HEALTHCHECKTOOL-04 | {question} | choice | Choice (:365) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| H-HEALTHCHECKTOOL-05 | What’s your team trying to achieve? · e.g. Double recurring revenue by 2028 | free text | TextBox (:432) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| H-HEALTHCHECKTOOL-06 | {f.text} | choice | PillChoice (:501) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

### Guest and visitor (links, public pages) (55 fields)

#### AfterActionTool, `src/pages/afterAction/AfterActionTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-AFTERACTIONTOOL-01 | {question} | free text | TextBox (:51) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-AFTERACTIONTOOL-02 | From your peak moments and plans · Choose one | choice | Dropdown (:100) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-AFTERACTIONTOOL-03 | {options.length ? 'What was it?' : undefined} · {QUESTIONS.subject} | free text | TextBox (:103) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-AFTERACTIONTOOL-04 | {QUESTIONS.score} | choice | InlineChoice (:129) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-AFTERACTIONTOOL-05 | {QUESTIONS.line} | choice | InlineChoice (:148) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### QuotePage, `src/pages/agreementLink/QuotePage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-QUOTEPAGE-01 | (none) | tick or switch | Checkbox (:180) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### SponsorSign, `src/pages/agreementLink/SponsorSign.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-SPONSORSIGN-01 | {PO_LABEL} · {PO_HINT} | short text | TextField (:105) | Notion: a one-line box | set | **Pass**: words only the person can write |
| G-SPONSORSIGN-02 | {FULL_NAME} | short text | TextField (:107) | Notion: a one-line box | set | **Pass**: words only the person can write |
| G-SPONSORSIGN-03 | {YOUR_ROLE} | short text | TextField (:108) | Notion: a one-line box | set | **Pass**: words only the person can write |
| G-SPONSORSIGN-04 | {name} | signature (typed name) | SignBox (:110) | DocuSign: type your name to sign |  | **Pass**: picked, nothing typed |
| G-SPONSORSIGN-05 | (none) | tick or switch | Checkbox (:111) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### BookingPublic, `src/pages/coach/BookingPublic.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-BOOKINGPUBLIC-01 | {`${monthTitle(shownMonth)}. ${BOOKING.dayLabel}`} | date (picked) | MonthGrid (:124) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| G-BOOKINGPUBLIC-02 | Your time zone | place or time zone (picked) | ZoneSearch (:169) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| G-BOOKINGPUBLIC-03 | {BOOKING.name} | name | TextField (:288) | HubSpot: a name box | set | **Pass**: words only the person can write |
| G-BOOKINGPUBLIC-04 | {BOOKING.email} | email | TextField (:289) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| G-BOOKINGPUBLIC-05 | {questionLabel(q)} | short text | TextField (:293) | Notion: a one-line box | set | **Pass**: words only the person can write |
| G-BOOKINGPUBLIC-06 | {questionLabel(q)} | free text | TextBox (:294) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-BOOKINGPUBLIC-07 | (none) | time (picked) | TimePicker (:309) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |
| G-BOOKINGPUBLIC-08 | (none) | time (picked) | TimePicker (:391) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |
| G-BOOKINGPUBLIC-09 | Your time zone | place or time zone (picked) | ZoneSearch (:465) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |
| G-BOOKINGPUBLIC-10 | (none) | tick or switch | Checkbox (:468) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### PollPage (/coach/calendar/polls/:id), `src/pages/coach/PollPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-POLLPAGE-01 | Whose times | choice | InlineChoice (:70) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-POLLPAGE-02 | Their time zone | place or time zone (picked) | ZoneSearch (:104) | Google Calendar and Calendly: place and zone search |  | **Pass**: picked, nothing typed |

#### WorkshopPublic, `src/pages/coach/WorkshopPublic.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-WORKSHOPPUBLIC-01 | Your name | name | TextField (:91) | HubSpot: a name box | set | **Pass**: words only the person can write |
| G-WORKSHOPPUBLIC-02 | Your email | email | TextField (:92) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| G-WORKSHOPPUBLIC-03 | {x.q} | free text | TextBox (:96) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-WORKSHOPPUBLIC-04 | {x.q} | short text | TextField (:97) | Notion: a one-line box | set | **Pass**: words only the person can write |
| G-WORKSHOPPUBLIC-05 | {`${x.q} 1 is not at all, 5 is very.`} | choice | InlineChoice (:146) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-WORKSHOPPUBLIC-06 | {x.q} | choice | InlineChoice (:147) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-WORKSHOPPUBLIC-07 | {x.q} | free text | TextBox (:148) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### GuestFeedbackTool, `src/pages/guest/GuestFeedbackTool.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-GUESTFEEDBACKTOOL-01 | {QUESTIONS.success} | free text | TextBox (:43) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-02 | {QUESTIONS.noticed} | short text | FormField (:52) | Notion: a one-line box |  | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-03 | {QUESTIONS.noticed} · I’ve noticed… | free text | TextBox (:53) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-04 | {QUESTIONS.impact} | short text | FormField (:55) | Notion: a one-line box |  | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-05 | {QUESTIONS.impact} · The impact of that is… | free text | TextBox (:56) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-06 | {QUESTIONS.need} | short text | FormField (:58) | Notion: a one-line box |  | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-07 | {QUESTIONS.need} · So, what I need from you is… | free text | TextBox (:59) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-08 | (none) | tick or switch | Checkbox (:79) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| G-GUESTFEEDBACKTOOL-09 | {QUESTIONS.own} · Type here | free text | TextBox (:83) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| G-GUESTFEEDBACKTOOL-10 | {QUESTIONS.when} | free text | TextBox (:96) | Notion: a growing text box with its limit shown near the end | set | **Fail**: the commit's when typed in a sentence, not picked (the Draft 6 tools pick a day and time) (F24) |

#### GuestLink, `src/pages/guest/GuestLink.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-GUESTLINK-01 | Email | email | TextField (:819) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| G-GUESTLINK-02 | Access code | short text | TextField (:830) | Notion: a one-line box |  | **Pass**: words only the person can write |
| G-GUESTLINK-03 | Code | number | TextField (:909) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### ComplaintPage, `src/pages/legal/ComplaintPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-COMPLAINTPAGE-01 | {W.name} | name | TextField (:110) | HubSpot: a name box | set | **Pass**: words only the person can write |
| G-COMPLAINTPAGE-02 | {W.email} | email | TextField (:114) | Gmail: an address box that checks the address | set | **Pass**: typed contact for someone new; checked on save |
| G-COMPLAINTPAGE-03 | {W.words} · {W.example} | free text | TextBox (:118) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| G-COMPLAINTPAGE-04 | lg-leave-empty | short text | input (:122) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### OneClickPage, `src/pages/oneClick/OneClickPage.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| G-ONECLICKPAGE-01 | (none) | tick or switch | Checkbox (:291) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| G-ONECLICKPAGE-02 | (none) | tick or switch | Checkbox (:292) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| G-ONECLICKPAGE-03 | {FULL_NAME} | short text | TextField (:293) | Notion: a one-line box | set | **Pass**: words only the person can write |
| G-ONECLICKPAGE-04 | {name} | signature (typed name) | SignBox (:294) | DocuSign: type your name to sign |  | **Pass**: picked, nothing typed |
| G-ONECLICKPAGE-05 | (none) | choice | SettleSwitch (:296) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-ONECLICKPAGE-06 | (none) | time (picked) | TimePicker (:333) | Google Calendar: a 15-minute time list |  | **Pass**: picked, nothing typed |
| G-ONECLICKPAGE-07 | (none) | choice | Picker (:443) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| G-ONECLICKPAGE-08 | (none) | choice | Picker (:562) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

### Sign-in (visitor) (22 fields)

#### AuthField, `src/components/auth/AuthField.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-AUTHFIELD-01 | {placeholder} · {fieldId} | short text | input (:46) | Notion: a one-line box |  | **Pass**: words only the person can write |
| S-AUTHFIELD-02 | {placeholder} · {fieldId} | password | input (:108) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |

#### SignInParts, `src/components/signin/SignInParts.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-SIGNINPARTS-01 | {placeholder ?? label} · {fieldId} | short text | input (:111) | Notion: a one-line box |  | **Pass**: words only the person can write |
| S-SIGNINPARTS-02 | {label} · email | email | Field (:119) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| S-SIGNINPARTS-03 | {label} · {autoComplete === 'new-password' ? 'new-password' : 'password'} · {fie | password | input (:143) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |
| S-SIGNINPARTS-04 | one-time-code · {autoId} | number | input (:402) | Stripe: a number box with its unit | set | **Pass**: a number typed; checked on save |

#### AccountPages (/my-account/password, /my-account/email), `src/pages/signin/AccountPages.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-ACCOUNTPAGES-01 | Current password | password | PasswordField (:122) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |
| S-ACCOUNTPAGES-02 | New password | password | PasswordField (:124) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |
| S-ACCOUNTPAGES-03 | (none) | email | EmailField (:282) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |

#### CoachAuth (/coach/sign-in/set-up, /coach/sign-in/recovery-codes +2), `src/pages/signin/CoachAuth.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-COACHAUTH-01 | {W.label} | code | CodeField (:265) | Apple: one-time code boxes |  | **Pass**: picked, nothing typed |
| S-COACHAUTH-02 | {W.label} · recovery-code | short text | Field (:491) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### CoachCode (/coach/sign-in/code), `src/pages/signin/CoachCode.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-COACHCODE-01 | {WORDS.label} | code | CodeField (:163) | Apple: one-time code boxes |  | **Pass**: picked, nothing typed |

#### CreateAccount (/auth/sign-up), `src/pages/signin/CreateAccount.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-CREATEACCOUNT-01 | First name · given-name | name | Field (:149) | HubSpot: a name box | set | **Pass**: words only the person can write |
| S-CREATEACCOUNT-02 | (none) | email | EmailField (:151) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| S-CREATEACCOUNT-03 | (none) | password | PasswordField (:153) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |

#### ForgotPassword (/forgot-password), `src/pages/signin/ForgotPassword.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-FORGOTPASSWORD-01 | (none) | email | EmailField (:45) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |

#### Invite (/auth/invite), `src/pages/signin/Invite.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-INVITE-01 | (none) | email | EmailField (:159) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| S-INVITE-02 | (none) | password | PasswordField (:160) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |

#### NewPassword (/auth/reset-password), `src/pages/signin/NewPassword.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-NEWPASSWORD-01 | (none) | password | PasswordField (:126) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |

#### SignIn (/auth/login, /coach/sign-in), `src/pages/signin/SignIn.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-SIGNIN-01 | (none) | email | EmailField (:159) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| S-SIGNIN-02 | (none) | password | PasswordField (:160) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |

#### SignInSecurity (/my-account/sign-in-security), `src/pages/signin/SignInSecurity.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| S-SIGNINSECURITY-01 | {COACH_AUTH_WORDS.code.label} | code | CodeField (:117) | Apple: one-time code boxes |  | **Pass**: picked, nothing typed |

### Shared parts (used on every side) (67 fields)

#### Blocks, `src/components/design/Blocks.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-BLOCKS-01 | {label // placeholder} · {placeholder} | short text | input (:347) | Notion: a one-line box |  | **Pass**: words only the person can write |
| D-BLOCKS-02 | {label} | short text | input (:401) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### BreathOrb, `src/components/design/BreathOrb.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-BREATHORB-01 | Orb | choice | SegmentedControl (:125) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Calendar, `src/components/design/Calendar.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-CALENDAR-01 | (none) | date (picked) | CalendarPopover (:229) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |

#### Choice, `src/components/design/Choice.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-CHOICE-01 | {label} | choice | Dropdown (:25) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-CHOICE-02 | {label} | choice | InlineChoice (:28) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### ColourModeChoice, `src/components/design/ColourModeChoice.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-COLOURMODECHOICE-01 | {label} | choice | Choice (:15) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### Controls, `src/components/design/Controls.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-CONTROLS-01 | {label} | choice | InlineChoice (:10) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-CONTROLS-02 | (none) | choice | InlineChoice (:80) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### FocusWriter, `src/components/design/FocusWriter.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-FOCUSWRITER-01 | {question} · {placeholder} | free text | textarea (:97) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### HabitEditor, `src/components/design/HabitEditor.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-HABITEDITOR-01 | {placeholder} · {nameBox} | free text | TextBox (:41) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| D-HABITEDITOR-02 | How will you measure it? | choice | Dropdown (:51) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-HABITEDITOR-03 | What’s the unit? · e.g. steps or litres | free text | TextBox (:58) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| D-HABITEDITOR-04 | Which is better? | choice | Choice (:71) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-HABITEDITOR-05 | What’s the target? | choice | Choice (:83) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-HABITEDITOR-06 | {`${id}-target`} | number | NumberField (:93) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| D-HABITEDITOR-07 | How much impact? | choice | Choice (:110) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### HubTile, `src/components/design/HubTile.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-HUBTILE-01 | (none) | tick or switch | Checkbox (:142) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |

#### KeepChangeRow, `src/components/design/KeepChangeRow.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-KEEPCHANGEROW-01 | {`What happens to ${name}?`} | choice | Choice (:45) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### LevelChoice, `src/components/design/LevelChoice.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-LEVELCHOICE-01 | {question ? question(option.label) : 'How much?'} | choice | InlineChoice (:42) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### LoggingRow, `src/components/design/LoggingRow.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-LOGGINGROW-01 | {label} | number | input (:28) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| D-LOGGINGROW-02 | {label} | number (stepped) | Stepper (:214) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| D-LOGGINGROW-03 | {label} | tick or switch | TickBox (:217) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| D-LOGGINGROW-04 | {label} | number | NumberField (:218) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| D-LOGGINGROW-05 | {name} | tick or switch | TickBox (:330) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| D-LOGGINGROW-06 | {`${name}, ${d.full}`} | number | input (:370) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### NextSteps, `src/components/design/NextSteps.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-NEXTSTEPS-01 | {label} | free text | TextBox (:28) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### ObjectiveEditor, `src/components/design/ObjectiveEditor.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-OBJECTIVEEDITOR-01 | {label} | choice | Choice (:43) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-OBJECTIVEEDITOR-02 | {`${id}-${key}`} | number | NumberField (:51) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| D-OBJECTIVEEDITOR-03 | {label} | date (picked) | DatePicker (:66) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| D-OBJECTIVEEDITOR-04 | {placeholder} · {nameBox} | free text | TextBox (:74) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| D-OBJECTIVEEDITOR-05 | How will you track it? | choice | Choice (:84) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### ObjectiveFigureRow, `src/components/design/ObjectiveFigureRow.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-OBJECTIVEFIGUREROW-01 | {entryLabel // name} | choice | Choice (:22) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-OBJECTIVEFIGUREROW-02 | {entryLabel // name} | number | NumberField (:23) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### PdfDownload, `src/components/design/PdfDownload.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-PDFDOWNLOAD-01 | (none) | choice | PdfChoice (:62) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### PriorityRows, `src/components/design/PriorityRows.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-PRIORITYROWS-01 | {itemLabel(i + 1)} · {i === 0 ? placeholder : undefined} | free text | TextBox (:98) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### RowList, `src/components/design/RowList.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-ROWLIST-01 | {itemLabel(i + 1)} · {i === 0 ? placeholder : undefined} | free text | TextBox (:81) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### SearchField, `src/components/design/SearchField.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-SEARCHFIELD-01 | {label} · {placeholder} | search | input (:21) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |

#### SleepTarget, `src/components/design/SleepTarget.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-SLEEPTARGET-01 | From | number (stepped) | Stepper (:118) | Apple: a stepper |  | **Pass**: picked, nothing typed |
| D-SLEEPTARGET-02 | To | number (stepped) | Stepper (:132) | Apple: a stepper |  | **Pass**: picked, nothing typed |

#### SprintSettings, `src/components/design/SprintSettings.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-SPRINTSETTINGS-01 | {label} | choice | InlineChoice (:36) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-SPRINTSETTINGS-02 | {`${id}-weeks`} | number | NumberField (:42) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| D-SPRINTSETTINGS-03 | {label} | choice | Choice (:78) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-SPRINTSETTINGS-04 | (none) | date (picked) | CalendarPopover (:84) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| D-SPRINTSETTINGS-05 | {label} | choice | Choice (:110) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-SPRINTSETTINGS-06 | {`${id}-pct`} | number | NumberField (:120) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### TextBox, `src/components/design/TextBox.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-TEXTBOX-01 | {label ? undefined : ariaLabel} · {placeholder} | free text | textarea (:140) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| D-TEXTBOX-02 | {placeholder} | free text | FocusWriter (:164) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |

#### TextField, `src/components/design/TextField.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-TEXTFIELD-01 | {fieldId} | short text | input (:16) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### Timer, `src/components/design/Timer.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-TIMER-01 | How long? | choice (length, frequency, currency or when) | Choice (:235) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| D-TIMER-02 | Minutes · e.g. 12 | number | TextField (:247) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |

#### TodoPanels, `src/components/design/TodoPanels.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-TODOPANELS-01 | {label} | choice | Choice (:55) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-02 | What needs doing? · e.g. Book a physio assessment | free text | TextBox (:133) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| D-TODOPANELS-03 | Which Strategy does it serve? · Choose a Strategy | choice | Dropdown (:138) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-04 | Which Strategy does it serve? | choice | Choice (:139) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-05 | {moveQuestion(nameOf(strategies, form.strategyId))} | choice | Choice (:143) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-06 | Which week? | choice (length, frequency, currency or when) | Dropdown (:150) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-07 | What did you do? · e.g. Ran a workshop that led to two referrals | free text | TextBox (:202) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| D-TODOPANELS-08 | Which Strategies did it help? | choice | MultiChoice (:206) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-09 | {helpQuestion(form.strategyIds.map((id) => nameOf(strategies, id)).filter(Boolea | choice | Choice (:209) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-10 | Which day? | choice | Choice (:211) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| D-TODOPANELS-11 | {label} | choice | Choice (:234) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### TravelPlan, `src/components/design/TravelPlan.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-TRAVELPLAN-01 | {placeholder} · {id} | short text | input (:322) | Notion: a one-line box |  | **Fail**: the travel plan's own city list, not ZoneSearch and placeSearch: Dubuque, Cedar Rapids and DBQ aren't found (F23) |

#### WhoSees, `src/components/design/WhoSees.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-WHOSEES-01 | Who can see this? | choice | Choice (:156) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### ZoneSearch, `src/components/design/ZoneSearch.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-ZONESEARCH-01 | {placeholder} · {boxId} | short text | input (:49) | Notion: a one-line box |  | **Pass**: words only the person can write |

#### ClientSearch, `src/components/search/ClientSearch.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| D-CLIENTSEARCH-01 | Search everything · ds-search-q | search | input (:204) | Gmail: search with results as you type | set | **Pass**: picked, nothing typed |
| D-CLIENTSEARCH-02 | (none) | date (picked) | DateSwitch (:241) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |

### Design gallery (development only) (68 fields)

#### Blocks25, `src/pages/designReference/Blocks25.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-BLOCKS25-01 | Your first name · b25-name | name | input (:43) | HubSpot: a name box |  | **Pass**: words only the person can write |
| X-BLOCKS25-02 | Late finishes | choice | InlineChoice (:58) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-BLOCKS25-03 | Steps | number | NumberBox (:64) | Stripe: a number box with its unit |  | **Pass**: a number typed; checked on save |
| X-BLOCKS25-04 | (none) | tick or switch | Checkbox (:69) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| X-BLOCKS25-05 | How well did you sleep? | choice | InlineChoice (:71) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-BLOCKS25-06 | (none) | date (picked) | MonthGrid (:137) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |

#### DailyPartsDemos, `src/pages/designReference/DailyPartsDemos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-DAILYPARTSDEMOS-01 | Which of your Strategies moved today? | choice | LevelChoice (:45) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DAILYPARTSDEMOS-02 | What will you do today? | choice | MultiChoice (:63) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DAILYPARTSDEMOS-03 | Share with Alex | tick or switch | SwitchRow (:85) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| X-DAILYPARTSDEMOS-04 | Total hours | number (stepped) | Stepper (:91) | Apple: a stepper |  | **Pass**: picked, nothing typed |

#### DesignReference, `src/pages/designReference/DesignReference.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-DESIGNREFERENCE-01 | (none) | choice | SprintLengthChoice (:418) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-02 | (none) | choice | SprintStartChoice (:419) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-03 | (none) | choice | StandardChoice (:420) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-04 | (none) | choice | StandardChoice (:421) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-05 | Sprint length | choice (length, frequency, currency or when) | SegmentedControl (:441) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-06 | View | choice | SegmentedControl (:894) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-07 | What needs doing? · e.g. Prepare the board pack for Thursday | free text | TextBox (:905) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-08 | (none) | tick or switch | Checkbox (:907) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-09 | (none) | tick or switch | Checkbox (:908) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-10 | (none) | tick or switch | Checkbox (:909) | Apple Settings: a switch or tick |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-11 | Which Strategy? | choice | Choice (:928) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-12 | How will you measure it? | choice | Choice (:929) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-13 | When will you do it? | choice (length, frequency, currency or when) | Choice (:940) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-14 | How long a Recovery? | choice (length, frequency, currency or when) | Choice (:946) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-15 | Which best describes you? | choice | Choice (:952) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-16 | What’s your Mission? | free text | TextBox (:975) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-17 | What went well today? · e.g. I held the line in the board meeting | free text | TextBox (:979) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-18 | What’s the team’s one priority this quarter? | free text | TextBox (:980) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-19 | What’s on your mind? · Write anything, and it saves as you go. | free text | TextBox (:993) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-20 | What would make the next sprint even better? · e.g. Finish by 18:30 on 4 nights  | free text | TextBox (:1015) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-21 | Which best describes you? | choice | Choice (:1046) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-22 | (none) | date (picked) | CalendarPopover (:1054) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-23 | By when? | date (picked) | DatePicker (:1070) | Google Calendar: the date picker |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-24 | Search my plans · Search by name or tool | search | SearchField (:1085) | Gmail: search with results as you type |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-25 | Which type? | choice | Dropdown (:1087) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-26 | From when? | choice (length, frequency, currency or when) | Dropdown (:1088) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-27 | What needs doing? · e.g. Send the board pack to the chair | free text | TextBox (:1226) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-28 | Which Strategy does it serve? | choice | Choice (:1227) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-29 | How much will it help? | choice | Choice (:1228) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-30 | Which week? | choice (length, frequency, currency or when) | Choice (:1229) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-31 | What did you do? · e.g. Closed the renewal with the biggest client | free text | TextBox (:1240) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-DESIGNREFERENCE-32 | Which Strategies did it help? | choice | MultiChoice (:1241) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-33 | {helpQuestion(win.strategies.map((v) => STRATEGY_OPTIONS.find((o) => o.value === | choice | Choice (:1248) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-34 | Which day? | choice | Choice (:1249) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-35 | Email · name@company.com | email | TextField (:1328) | Gmail: an address box that checks the address |  | **Pass**: typed contact for someone new; checked on save |
| X-DESIGNREFERENCE-36 | Password | password | TextField (:1329) | Apple and Google sign-in: show/hide password |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-37 | (none) | choice | ColourModeChoice (:1340) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-38 | How did today go? | choice | Choice (:1355) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-39 | How should the portal look? | choice | ColourModeChoice (:1397) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-DESIGNREFERENCE-40 | Show | choice | SegmentedControl (:1398) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### GetUnstuckDemos, `src/pages/designReference/GetUnstuckDemos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-GETUNSTUCKDEMOS-01 | What do you want to achieve? · e.g. Cut our time to hire to 30 days by March | free text | TextBox (:17) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |

#### OrbDemos, `src/pages/designReference/OrbDemos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-ORBDEMOS-01 | (none) | choice | OrbStyleChoice (:18) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-ORBDEMOS-02 | Pattern | choice | SegmentedControl (:24) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### TravelDemos, `src/pages/designReference/TravelDemos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-TRAVELDEMOS-01 | From | place (searched, own list) | PlaceField (:40) | Google Flights: city and airport search |  | **Pass**: picked, nothing typed |

#### VisualToolDemos, `src/pages/designReference/VisualToolDemos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-VISUALTOOLDEMOS-01 | How much does “Priya Shah” trust you as their leader? | choice | Choice (:21) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-VISUALTOOLDEMOS-02 | Who reports to you | list of rows | NameRows (:60) | Todoist: one row each, add and remove |  | **Pass**: picked, nothing typed |
| X-VISUALTOOLDEMOS-03 | How will you wash “The chair has never rated me”? | choice | FollowChoice (:102) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-VISUALTOOLDEMOS-04 | e.g. What would show me where I stand with the chair? | free text | TextBox (:116) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-VISUALTOOLDEMOS-05 | e.g. Ask the chair for 20 minutes before the next board meeting | free text | TextBox (:127) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-VISUALTOOLDEMOS-06 | Which words fit the feeling? | choice | MultiChoice (:144) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### WindDownDemos, `src/pages/designReference/WindDownDemos.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-WINDDOWNDEMOS-01 | What will you do today? | choice | MultiChoice (:64) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |

#### useSprintDemo, `src/pages/designReference/useSprintDemo.jsx`

| Id | Label | Holds | Component | Best-tool pattern | Limit | Verdict |
|---|---|---|---|---|---|---|
| X-USESPRINTDEMO-01 | How long is this sprint? | choice (length, frequency, currency or when) | Choice (:93) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-USESPRINTDEMO-02 | What do you want to call it? · {LABEL_EXAMPLE[role] // LABEL_EXAMPLE.leader} | free text | TextBox (:104) | Notion: a growing text box with its limit shown near the end | set | **Pass**: words only the person can write |
| X-USESPRINTDEMO-03 | When does it start? | choice (length, frequency, currency or when) | Choice (:125) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
| X-USESPRINTDEMO-04 | What’s your performance standard this time? | choice | Choice (:139) | Apple Settings: pick from the options |  | **Pass**: picked, nothing typed |
| X-USESPRINTDEMO-05 | What percentage? | number | TextBox (:148) | Stripe: a number box with its unit | set | **Pass**: a number typed; checked on save |
| X-USESPRINTDEMO-06 | What would make this sprint even better than the last? | free text | TextBox (:177) | Notion: a growing text box with its limit shown near the end |  | **Pass**: words only the person can write |
| X-USESPRINTDEMO-07 | When things went wrong, I bounced back quickly. | choice (length, frequency, currency or when) | Choice (:197) | Google Calendar and Calendly: pick a length, repeat or currency |  | **Pass**: picked, nothing typed |
