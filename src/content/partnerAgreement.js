// The Health Check partner agreement (Tim, 3 Dec: partner-agreement-signing.md), kept as versioned content like the
// legal text (src/content/legal.js), never typed into a component. Each version is Tim's text word for word, with the
// Partner's own details as placeholders (section 1's Partner bullet and section 10), filled from what Tim enters for the
// partner (partner_details, migration 092). The database holds the same template (partner_agreement_versions) and
// fills it the same way, so what a partner reads, signs and gets as a PDF is exactly one text, whose SHA-256 is kept with
// the signature. tests/partner/partner-agreement.test.mjs checks that 092's copy of each version is this one, and that
// version 1 filled with the details in Tim's own file is that file exactly, with one change Tim made before anyone
// signed (3 Dec, after 15:00): the Partner is "they" and "their" throughout, never "he" and "his" (the test lists each
// sentence changed).
//
// A new version: add it here, then publish it in the database (go-live.md, 092's note), so partners sign it at their next
// sign-in. Published versions never change.

/** The Clarity Project's side: Tim signs a version by publishing it (Tim, 3 Dec, item 3). */
export const SIGNED_FOR = 'Signed for The Clarity Project LTD by Dr Tim Dutton, Director';

export const PARTNER_AGREEMENT_VERSIONS = [
  {
    version: 1,
    published: '2026-12-03',
    body: `# Health Check partner agreement

Version 1, 3 December 2026

## 1. Who this agreement is between

This agreement is between:

- **The Clarity Project LTD**, company number 12817337, 30 Francis Green Lane, Penkridge, Stafford, ST19 5HF ("we" or "The Clarity Project").
- **{{party_name}}**{{company_number}}, {{registered_address}} ("the Partner"). The Partner acts through its {{signer_role}}, {{signer_name}}, who is the only person who uses the partner login. In this agreement, "they" and "their" mean the Partner acting through {{signer_first_name}}.

It starts on 4 December 2026, or the day both people sign it if that is later. It carries on until either side ends it under section 8.

In this agreement:

- **The Portal** means The Clarity Portal at portal.theclarityproject.co.uk.
- **A Health Check** means the outside Strategic Alignment Health Check in the Portal.
- **A guest** means anyone who opens a Health Check link the Partner sent.
- **Guest answers** means everything a guest enters, and the results and PDF the Portal makes from them.

## 2. What the Partner does

The Partner uses a partner login to the Portal to send Health Checks to their own contacts and to give them their results.

2.1 We give the Partner a partner login. With it they can create and send Health Check links, and see the list and results of the links they sent. They cannot see anything else in the Portal.

2.2 Guests see the Partner's first name on their Health Check, under The Clarity Project's name.

2.3 When a guest finishes, their answers go to the Partner only. We see that the Health Check is finished, but not the answers.

2.4 The Partner keeps their login details private, uses the login themselves and nobody else, and tells us straight away if they think someone else has used it.

2.5 The Partner sends Health Check links only to people they have a real working reason to contact, such as a client, a prospective client or someone who asked for one.

## 3. Who is responsible for the data

The Clarity Project is responsible for guest answers held in the Portal. The Partner is responsible for any copy they take out of it.

3.1 Inside the Portal, The Clarity Project is the controller under the UK GDPR and the Data Protection Act 2018. The Partner uses the Portal on our behalf and follows this agreement and our Privacy Policy.

3.2 Outside the Portal, the Partner is the controller of any guest answers they download, copy, note down or use in their own work with a guest. They are responsible for meeting data protection law for that use, and for paying any data protection fee they owe to the ICO.

3.3 Each side helps the other meet the law. That includes passing on, within 5 working days, any request from a guest to see, correct or delete their data, or any complaint about it.

## 4. What the Partner may do with guest answers

The Partner uses guest answers only to give that guest their Health Check results and to talk them through.

4.1 The Partner may:

- discuss a guest's results with that guest, and with the people in the guest's organisation who took part or who the guest agrees can see them;
- use the results in work the guest has asked them to do for them;
- use figures that are fully anonymous and can't identify a person or an organisation.

4.2 The Partner must not:

- sell, rent or give guest answers to anyone else;
- add guests to a mailing list, or send them marketing, unless the guest has agreed to it separately;
- put guest answers into an AI tool that may use them to train its models;
- use guest answers to judge or rate an individual for their employer, such as in a performance review, hiring or redundancy decision;
- publish anything that could identify a guest or their organisation, unless the guest agrees in writing.

4.3 The Partner keeps guest answers confidential. This carries on after the agreement ends.

## 5. Keeping data safe and deleting it

The Partner keeps copies safe, deletes them within 2 years of their last contact with the guest, and tells us of any data breach within 24 hours.

5.1 The Partner keeps any copy of guest answers on devices and accounts that are protected by a password or passcode, kept up to date, and used only by them.

5.2 The Portal deletes Health Check data 2 years after the guest's last visit. The Partner deletes their own copies within 2 years of their last contact with that guest, or sooner if the guest asks.

5.3 If a guest asks the Partner to delete their answers, they delete their copies within 1 month and tell us, so we can delete them from the Portal too.

5.4 If the Partner loses guest answers, or thinks someone has seen them who shouldn't have, they tell us within 24 hours at tim@theclarityproject.co.uk. Each side then helps the other decide whether the ICO or the guest must be told, which the law requires within 72 hours.

## 6. Brand and what the Partner says about the Health Check

The Health Check stays The Clarity Project's tool, and the Partner describes it only as the evidence allows.

6.1 The Health Check, its questions, scoring, reports and name belong to The Clarity Project. The Partner may use them only through the Portal, while this agreement lasts.

6.2 The Partner does not copy the Health Check, or make their own version of it, during this agreement or for 12 months after it ends.

6.3 The Partner may say they are a partner of The Clarity Project. They don't say they work for us, or speak for us, unless we agree in writing.

6.4 The Partner doesn't claim more than the evidence shows. They never say the Health Check or The Clarity Project caused an organisation's results.

## 7. Money

Neither side pays the other anything under this agreement. Any change to this must be agreed in writing, under section 9.4.

## 8. Ending the agreement

Either side can end this agreement with 30 days' notice by email, or straight away if the other side seriously breaks it.

8.1 A serious break includes using guest answers in a way section 4 forbids, or not reporting a data breach under section 5.4.

8.2 When the agreement ends, we switch off the partner login. Links nobody has started stop working and show that the link has ended. A guest who has already started can finish, and their answers still go to the Partner.

8.3 After it ends, the Partner may keep their copies of guest answers only to finish work they are doing for those guests, and deletes them as section 5.2 says.

8.4 Sections 3, 4, 5, 6.2 and 9 carry on after the agreement ends.

## 9. General terms

Each side is responsible for its own breaches, and the law of England and Wales applies.

9.1 Each side is responsible for loss it causes the other by breaking this agreement or data protection law. Neither side is responsible for indirect loss, such as lost profit. Nothing in this agreement limits liability that the law doesn't allow to be limited.

9.2 The Portal is provided as it is. We aim to keep it running, but we don't promise it will never be unavailable.

9.3 The Partner is independent. Nothing here makes them an employee, agent or business partner of The Clarity Project in a legal sense.

9.4 Changes to this agreement count only if both sides agree them by email or in writing.

9.5 This agreement is the whole agreement about Health Check partnering. It is governed by the law of England and Wales, and only the courts of England and Wales can decide disputes about it.

## 10. Signing

The Clarity Project LTD signs this agreement through its director, Dr Tim Dutton, by publishing this version in the Portal. The Partner signs through its {{signer_role}}, {{signer_name}}, by signing it in the Portal. Each side gets a PDF copy by email with both signatures and the signing record.
`,
  },
];

export const latestPartnerAgreement = () => PARTNER_AGREEMENT_VERSIONS[PARTNER_AGREEMENT_VERSIONS.length - 1];

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * The details as the agreement prints them (092's _partner_agreement_fill does the same): the company number, when
 * there is one, as ", company number 05183014"; the signer's role in lower case inside the sentence ("its director");
 * the signer's first name for "acting through Adie".
 */
export function fillPartnerAgreement(body, details = {}) {
  const number = oneLine(details.company_number);
  const role = oneLine(details.signer_role).toLowerCase();
  const signer = oneLine(details.signer_name);
  const values = {
    party_name: oneLine(details.party_name),
    company_number: number ? `, company number ${number}` : '',
    registered_address: oneLine(details.registered_address),
    signer_role: role,
    signer_name: signer,
    signer_first_name: signer.split(' ')[0] || '',
  };
  return String(body).replace(/\{\{([a-z_]+)\}\}/g, (all, key) => (key in values ? values[key] : all));
}

/** Whether every detail section 1 needs is there (the company number is optional). */
export const detailsReady = (d) => Boolean(d && ['party_name', 'registered_address', 'signer_name', 'signer_role'].every((k) => oneLine(d[k])));

/**
 * The text as blocks for the page and the PDF: '#' the title, '##' a section, a line starting "- " a list item (runs of
 * them one list), anything else a paragraph. "**words**" is bold in the source; the page and the PDF show it plain.
 */
export function agreementBlocks(text) {
  const blocks = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1');
    if (line.startsWith('## ')) blocks.push({ type: 'heading', text: plain(line.slice(3)) });
    else if (line.startsWith('# ')) blocks.push({ type: 'title', text: plain(line.slice(2)) });
    else if (line.startsWith('- ')) {
      const last = blocks[blocks.length - 1];
      if (last?.type === 'list') last.items.push(plain(line.slice(2)));
      else blocks.push({ type: 'list', items: [plain(line.slice(2))] });
    } else blocks.push({ type: 'paragraph', text: plain(line) });
  }
  return blocks;
}
