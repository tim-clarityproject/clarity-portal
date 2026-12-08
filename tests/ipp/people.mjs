// The test people for the Individual Performance Plan run-throughs (working rule 13; NEXT.md 7 Dec 23:58 and 8 Dec
// 00:00). Invented names and answers; each is set on the local stand-in's standing client (person_settings'
// describes_you, country and time zone), so the plan's examples and role words are theirs.
export const PEOPLE = Object.freeze([
  {
    key: 'ceo',
    who: 'Farah Haddad, CEO of a 400-person logistics firm in Dubai; confident on her phone, impatient, between meetings.',
    role: 'ceo_executive', country: 'AE', timeZone: 'Asia/Dubai',
    mission: 'Build a logistics business our customers and people trust',
    objectives: [
      { name: 'On-time deliveries', now: '91', target: '97' },
      { name: 'Gross margin', now: '18', target: '22' },
      { name: 'Senior hires made', now: '0', target: '3' },
    ],
    strategies: ['Review the late-delivery list every Monday', 'Give each director one clear quarterly goal'],
    firstStep: 'Book Monday’s late-delivery review with ops',
  },
  {
    key: 'headcoach',
    who: 'Dan Whitlock, head coach of a rugby league club near Sydney; fine with tech, tired mid-season, wants it quick.',
    role: 'head_coach', country: 'AU', timeZone: 'Australia/Sydney',
    mission: 'Build a squad that plays for each other and wins',
    objectives: [
      { name: 'League position', now: '7', target: '3' },
      { name: 'Player availability', now: '78', target: '90' },
      { name: 'Academy players given a first-team game', now: '1', target: '4' },
    ],
    strategies: ['Review every session with my staff the same day'],
    firstStep: 'Set up Thursday’s review with the assistant coaches',
  },
  {
    key: 'ward',
    who: 'Grace Mensah, ward leader on a surgical ward in Leeds; low tech comfort, just off a night shift, a little low.',
    role: 'leader', country: 'GB', timeZone: 'Europe/London',
    mission: 'Run a ward where patients feel safe and staff want to stay',
    objectives: [
      { name: 'Staff leaving each year', now: '22', target: '12' },
      { name: 'Patient falls each month', now: '6', target: '2' },
    ],
    strategies: [],
    firstStep: '',
  },
  {
    key: 'newmanager',
    who: 'Leo Brandt, first-time engineering manager in Dubuque, Iowa; comfortable with tech, anxious, no clear goals yet.',
    role: 'other', country: 'US', timeZone: 'America/Chicago',
    mission: 'Help my new team ship work they are proud of',
    objectives: [
      { name: 'Releases shipped on time', now: '4', target: '10' },
      { name: 'Team engagement score', now: '62', target: '75' },
      { name: 'One-to-ones held', now: '0', target: '40' },
      { name: 'Bugs reopened', now: '15', target: '5' },
    ],
    strategies: ['Hold a short one-to-one with each person every week'],
    firstStep: 'Send the one-to-one invites for next week',
  },
]);
