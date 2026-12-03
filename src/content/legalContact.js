// The one place the privacy and complaints contact is written (legal final, 4 Dec 2026): the legal pages name it, the
// "Make a complaint" form sends to it (api/_routes/complaint.js), and the acknowledgement points to it. Change it here
// and everything follows.
export const CONTACT_EMAIL = 'tim@theclarityproject.co.uk';

/** The complaints form: its address in the portal, and how the legal text writes it (made a link by LegalDocBody). */
export const COMPLAINT_PATH = '/make-a-complaint';
export const COMPLAINT_ADDRESS = `portal.theclarityproject.co.uk${COMPLAINT_PATH}`;

/** The date the final legal text takes effect, shown at the top of each document. */
export const LEGAL_EFFECTIVE = 'Effective from 4 December 2026';

/** Our registration number with the Information Commissioner’s Office, named in the Privacy Policy, section 1. */
export const icoNumber = 'ZC302333';

/** Our privacy officer, named in the Privacy Policy, section 1 (Tim, 3 Dec). */
export const PRIVACY_OFFICER = 'Dr Tim Dutton';
