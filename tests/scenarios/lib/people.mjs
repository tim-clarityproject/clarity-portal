// Invented people, organisations and places for the scenarios. Every name is made up from two short lists (first names
// and surnames chosen as ordinary words that don't belong together), every address is @example.com and every number is
// in Ofcom's drama range (+44 7700 900000 to 900999), so nothing here can reach or name a real person.

export const FIRST = ['Ailsa', 'Bram', 'Corin', 'Delphine', 'Ezra', 'Fenna', 'Gideon', 'Hester', 'Ivo', 'Juno', 'Kester', 'Linnea', 'Magnus', 'Nell', 'Orrin', 'Perpetua', 'Quill', 'Rosalind', 'Silas', 'Tamsin', 'Ulric', 'Verity', 'Wren', 'Xanthe', 'Yorick', 'Zelda'];
export const LAST = ['Ashgrove', 'Blackthorn', 'Cobbold', 'Dunmore', 'Eastling', 'Farthing', 'Glenholm', 'Hartwell', 'Inchcape', 'Juniper', 'Kettering', 'Lockwood', 'Marchbank', 'Nettleford', 'Oakhurst', 'Pennywhistle', 'Quarrendon', 'Rookwood', 'Saltmarsh', 'Thistlewood', 'Underhill', 'Vantwell', 'Wexcombe', 'Yarrowby'];
const ACCENTED = [['Zoë', 'Ångström'], ['Siân', 'Lefèvre'], ['Renée', 'Nuñez-Østergaard'], ['Mátyás', 'Kovač'], ['Chloé', 'Dvořák'], ['Saoirse', 'Ó Faoláin']];
const APOSTROPHE = [['Niamh', 'O’Dowd'], ['Declan', 'D’Arcy'], ['Aoife', 'O’Callaghan-Reyes'], ['Jean', 'D’Aubigny'], ['Liam', 'M’Bareck']];
const ONE_NAME = ['Ravindra', 'Teodora', 'Ondine', 'Bartholomew', 'Isolde', 'Caspian'];
const LONG = [['Maximiliana Clementine', 'Featherstonehaugh-Worthington'], ['Bartholomew Aurelius', 'Montgomery-Fotheringay'], ['Anastasia Persephone', 'Wolstenholme-Cartwright']];

export const ORGS = ['Harrowgate Kestrels', 'Fenwick Lantern Co', 'Saltash Rowing Club', 'Brackenridge School', 'Northmoor Netball League', 'Quillon Analytics', 'Corrie Bay Rugby', 'Larchfield Academy', 'Thornbury Cycling Union', 'Mallowdale Hospital Trust'];
export const SPONSORS = ['Wexcombe Family Trust', 'The Lockwood Foundation', 'Inchcape Sports Fund'];

const SYL = ['la', 've', 'ri', 'no', 'ta', 'mi', 'so', 'ke'];
/** Made-up syllables from a number, so every name is unique: 0 gives "", 9 gives "vela". */
const syllables = (n) => { let out = ''; let x = n; while (x > 0) { out += SYL[x % 8]; x = Math.floor(x / 8); } return out; };
const surname = (n) => { const a = LAST[Math.floor(n / FIRST.length) % LAST.length]; const k = Math.floor(n / (FIRST.length * LAST.length)); return k ? `${a}-${LAST[(k * 7) % LAST.length]}` : a; };

/** A person's name for a contact kind, chosen by the scenario's number: the same every run, and unique within a set. */
export function personFor(contact, n) {
  const f = FIRST[n % FIRST.length];
  if (contact === 'accents') { const [a, b] = ACCENTED[n % ACCENTED.length]; return { name: `${a} ${b}${syllables(Math.floor(n / ACCENTED.length))}`, first: a }; }
  if (contact === 'apostrophe') { const [a, b] = APOSTROPHE[n % APOSTROPHE.length]; return { name: `${a} ${b}${syllables(Math.floor(n / APOSTROPHE.length))}`, first: a }; }
  if (contact === 'one_name') { const a = ONE_NAME[n % ONE_NAME.length]; return { name: `${a}${syllables(Math.floor(n / ONE_NAME.length))}`, first: null, oneName: true }; }
  if (contact === 'long_name') { const [a, b] = LONG[n % LONG.length]; return { name: `${a} ${b}${syllables(Math.floor(n / LONG.length))}`, first: a.split(' ')[0] }; }
  return { name: `${f} ${surname(n)}`, first: f };
}

/** A made-up address from a name: ascii only, @example.com, made unique by the scenario's number. */
export function emailFor(name, n, tag = '') {
  const base = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ØøÅå]/g, 'o').replace(/[^A-Za-z ]/g, '').trim().toLowerCase().split(/\s+/).join('.');
  return `${tag}${base || 'client'}.s${n}@example.com`;
}
/** Ofcom's drama range: +44 7700 900000 to 900999. */
export const mobileFor = (n) => `+44 7700 900${String(n % 1000).padStart(3, '0')}`;

/**
 * The places. `zone` is the IANA zone the client lives by; `search` is what a coach would type to find it (the place as
 * the client says it); `region` the state or country, `abbr` the zone's short name, `dst` whether its clocks change.
 */
export const PLACES = {
  uk: { label: 'London, UK', zone: 'Europe/London', search: 'London', region: 'England', abbr: 'GMT', dst: true },
  us_eastern: { label: 'Boston, Massachusetts, US', zone: 'America/New_York', search: 'Boston', region: 'Massachusetts', abbr: 'EST', dst: true },
  us_central_dubuque: { label: 'Dubuque, Iowa, US', zone: 'America/Chicago', search: 'Dubuque', region: 'Iowa', abbr: 'CST', dst: true },
  us_arizona: { label: 'Phoenix, Arizona, US', zone: 'America/Phoenix', search: 'Phoenix', region: 'Arizona', abbr: 'MST', dst: false },
  us_pacific: { label: 'Seattle, Washington, US', zone: 'America/Los_Angeles', search: 'Seattle', region: 'Washington', abbr: 'PST', dst: true },
  canada: { label: 'Calgary, Alberta, Canada', zone: 'America/Edmonton', search: 'Calgary', region: 'Alberta', abbr: 'MST', dst: true },
  dubai: { label: 'Dubai, UAE', zone: 'Asia/Dubai', search: 'Dubai', region: 'United Arab Emirates', abbr: 'GST', dst: false },
  india: { label: 'Pune, India', zone: 'Asia/Kolkata', search: 'Pune', region: 'India', abbr: 'IST', dst: false },
  australia: { label: 'Perth, Western Australia', zone: 'Australia/Perth', search: 'Perth', region: 'Western Australia', abbr: 'AWST', dst: false },
  new_zealand: { label: 'Wellington, New Zealand', zone: 'Pacific/Auckland', search: 'Wellington', region: 'New Zealand', abbr: 'NZST', dst: true },
  // A client who travels: lives by one zone, often in another for a while.
  traveller: { label: 'Toronto, Ontario, Canada (often in Singapore)', zone: 'America/Toronto', search: 'Toronto', region: 'Ontario', abbr: 'EST', dst: true, away: 'Asia/Singapore' },
};
