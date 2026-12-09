// The Health Check partner agreement (Tim, 3 Dec: partner-agreement-signing.md; migration 092): the text, the gate, the
// evidence, a new version and the PDF.
//   node --import ./tests/scores/register.mjs --test tests/partner/partner-agreement.test.mjs
// The database's own checks are supabase/092_partner_agreement_test.sql and _breakit_test.sql (run on the stand-in),
// and the browser's tests/partner/partner-signing.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { PARTNER_AGREEMENT_VERSIONS, SIGNED_FOR, agreementBlocks, detailsReady, fillPartnerAgreement, latestPartnerAgreement } from '../../src/content/partnerAgreement.js';
import { AGREEMENT_WORDS, partnerSignNeeds, partnerSignedLine, publishedDay, signRefusal, signedWhen } from '../../src/lib/partners/agreement.js';
import { partnerAgreementPdf, partnerSections } from '../../src/lib/pdf/docs/partnerAgreement.js';
import { finishSigning } from '../../api/_routes/partner-agreement.js';

const MIGRATION = readFileSync(new URL('../../supabase/migrations/092_partner_agreement.sql', import.meta.url), 'utf8');
const TIMS_FILE = `${homedir()}/Downloads/clarity-phase-6a/partner-agreement-v1.md`;
const EXAMPLE = { party_name: 'Example Partners Limited', company_number: '01234567', registered_address: '1 Example Street, Leeds, LS1 1AA', signer_name: 'Rowan Pell', signer_role: 'Director' };
const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
// Tim's change before anyone signed (3 Dec, after 15:00): the Partner is "they" and "their", each sentence as changed.
const THEY = [
  ["\"he\" and \"his\" mean the Partner", "\"they\" and \"their\" mean the Partner"],
  ["to send Health Checks to his own contacts", "to send Health Checks to their own contacts"],
  ["With it he can create and send Health Check links, and see the list and results of the links he sent. He cannot see anything else in the Portal.", "With it they can create and send Health Check links, and see the list and results of the links they sent. They cannot see anything else in the Portal."],
  ["The Partner keeps his login details private, uses the login himself and nobody else, and tells us straight away if he thinks someone else has used it.", "The Partner keeps their login details private, uses the login themselves and nobody else, and tells us straight away if they think someone else has used it."],
  ["only to people he has a real working reason to contact", "only to people they have a real working reason to contact"],
  ["responsible for any copy he takes out of it.", "responsible for any copy they take out of it."],
  ["any guest answers he downloads, copies, notes down or uses in his own work with a guest. He is responsible for meeting data protection law for that use, and for paying any data protection fee he owes to the ICO.", "any guest answers they download, copy, note down or use in their own work with a guest. They are responsible for meeting data protection law for that use, and for paying any data protection fee they owe to the ICO."],
  ["the guest has asked him to do for them;", "the guest has asked them to do for them;"],
  ["deletes them within 2 years of his last contact with the guest", "deletes them within 2 years of their last contact with the guest"],
  ["kept up to date, and used only by him.", "kept up to date, and used only by them."],
  ["The Partner deletes his own copies within 2 years of his last contact with that guest", "The Partner deletes their own copies within 2 years of their last contact with that guest"],
  ["to delete their answers, he deletes his copies within 1 month and tells us", "to delete their answers, they delete their copies within 1 month and tell us"],
  ["who shouldn't have, he tells us within 24 hours", "who shouldn't have, they tell us within 24 hours"],
  ["or make his own version of it", "or make their own version of it"],
  ["The Partner may say he is a partner of The Clarity Project. He doesn't say he works for us, or speak for us", "The Partner may say they are a partner of The Clarity Project. They don't say they work for us, or speak for us"],
  ["He never says the Health Check or The Clarity Project caused", "They never say the Health Check or The Clarity Project caused"],
  ["may keep his copies of guest answers only to finish work he is doing for those guests", "may keep their copies of guest answers only to finish work they are doing for those guests"],
  ["Nothing here makes him an employee", "Nothing here makes them an employee"],
];

// ---------------------------------------------------------------- the text
test('version 1 filled with the details in Tim’s own file is that file, word for word, with "they" and "their"', { skip: !existsSync(TIMS_FILE) && 'Tim’s file isn’t on this machine' }, () => {
  const file = THEY.reduce((t, [from, to]) => { assert.equal(t.split(from).length, 2, `once in Tim’s file: ${from}`); return t.replace(from, to); }, readFileSync(TIMS_FILE, 'utf8'));
  // The details come from the file itself, so they are never written into the repository.
  const bullet = /- \*\*(.+?)\*\*, company number (\d+), (.+?) \("the Partner"\)\. The Partner acts through its (\w+), (.+?), who/.exec(file);
  assert.ok(bullet, 'the Partner bullet is in Tim’s file');
  const [, party, number, address, role, signer] = bullet;
  assert.equal(fillPartnerAgreement(PARTNER_AGREEMENT_VERSIONS[0].body, { party_name: party, company_number: number, registered_address: address, signer_name: signer, signer_role: role }), file);
});

test('092 publishes the same version 1 the content file holds', () => {
  const m = /values \(1, \$agreement\$([\s\S]*?)\$agreement\$/.exec(MIGRATION);
  assert.ok(m, 'version 1 is inserted by 092');
  assert.equal(m[1], PARTNER_AGREEMENT_VERSIONS[0].body);
  assert.equal(latestPartnerAgreement().version, PARTNER_AGREEMENT_VERSIONS.length);
  assert.match(MIGRATION, new RegExp(SIGNED_FOR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('the details fill section 1 and section 10, the company number only when there is one', () => {
  const t = fillPartnerAgreement(latestPartnerAgreement().body, EXAMPLE);
  assert.match(t, /\*\*Example Partners Limited\*\*, company number 01234567, 1 Example Street, Leeds, LS1 1AA \("the Partner"\)\. The Partner acts through its director, Rowan Pell,/);
  assert.match(t, /acting through Rowan\./);
  assert.match(t, /The Partner signs through its director, Rowan Pell, by signing it in the Portal\./);
  assert.doesNotMatch(t, /\{\{/);
  const none = fillPartnerAgreement(latestPartnerAgreement().body, { ...EXAMPLE, company_number: '' });
  assert.match(none, /\*\*Example Partners Limited\*\*, 1 Example Street/);
  assert.equal(detailsReady(EXAMPLE), true);
  assert.equal(detailsReady({ ...EXAMPLE, company_number: '' }), true);
  assert.equal(detailsReady({ ...EXAMPLE, signer_role: ' ' }), false);
});

test('version 1 speaks of the Partner as they and their, never he, his or him', () => {
  const t = fillPartnerAgreement(latestPartnerAgreement().body, EXAMPLE);
  assert.doesNotMatch(t, /\b(he|his|him|himself)\b/i);
  assert.match(t, /In this agreement, "they" and "their" mean the Partner acting through Rowan\./);
});

test('the text reads as sections, paragraphs and lists, with no bold marks shown', () => {
  const blocks = agreementBlocks(fillPartnerAgreement(latestPartnerAgreement().body, EXAMPLE));
  assert.equal(blocks[0].type, 'title');
  assert.equal(blocks.filter((b) => b.type === 'heading').length, 10);
  assert.ok(blocks.some((b) => b.type === 'list' && b.items.length === 2 && b.items[1].startsWith('Example Partners Limited, company number')));
  assert.ok(blocks.every((b) => !JSON.stringify(b).includes('**')));
});

// ---------------------------------------------------------------- the gate (the database's own rules)
test('the gate: every partner function asks partner_code_ok, which now asks that the current version is signed', () => {
  const ok = /create or replace function public\.partner_code_ok\(\)[\s\S]*?\$\$;\n/.exec(MIGRATION)[0];
  assert.match(ok, /_partner_session_ok\(\)/);
  assert.match(ok, /s\.version = public\._partner_agreement_current\(\)/);
  const m075 = readFileSync(new URL('../../supabase/migrations/075_health_check_partners.sql', import.meta.url), 'utf8');
  for (const fn of ['partner_hc_create', 'partner_hc_list', 'partner_hc_answers']) {
    const body = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\$\\$;\\n`).exec(m075)[0];
    assert.match(body, /not public\.partner_code_ok\(\)/, `${fn} asks partner_code_ok`);
  }
  // No later migration redefines partner_code_ok, and one that redefines a partner function keeps the gate (132's
  // partner_hc_list does: it asks partner_code_ok, as 075's).
  const later = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter((f) => /^\d{3}_/.test(f) && f.slice(0, 3) > '092');
  for (const f of later) {
    const s = readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /create or replace function public\.partner_code_ok\(/, `${f} redefines partner_code_ok`);
    for (const fn of ['partner_hc_create', 'partner_hc_list', 'partner_hc_answers']) {
      const body = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\$\\$;\\n`).exec(s);
      if (body) assert.match(body[0], /not public\.partner_code_ok\(\)/, `${f} redefines ${fn} without the agreement's gate`);
    }
  }
  // The agreement's own functions ask the session alone, never the signature (or nobody could sign).
  for (const fn of ['partner_agreement_mine', 'partner_agreement_sign']) {
    const body = new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?\\$\\$;\\n`).exec(MIGRATION)[0];
    assert.match(body, /_partner_session_ok\(\)/);
    assert.doesNotMatch(body, /partner_code_ok\(\)/);
  }
});

test('the evidence: the IP address and browser come from the request, never an argument; the text by its SHA-256', () => {
  const sign = /create or replace function public\.partner_agreement_sign\(([^)]*)\)[\s\S]*?\$\$;\n/.exec(MIGRATION);
  assert.equal(sign[1], 'p_version integer, p_sha256 text, p_name text, p_agreed boolean');
  assert.match(sign[0], /current_setting\('request\.headers', true\)/);
  assert.match(sign[0], /x-forwarded-for/);
  assert.match(sign[0], /user-agent/);
  assert.match(sign[0], /_partner_sha256\(v_text\) is distinct from lower/);
  assert.match(sign[0], /pg_advisory_xact_lock/);
  assert.match(MIGRATION, /unique \(coach_id, version\)/);
});

test('a new version: partners sign again, earlier records are kept, published versions never change', () => {
  assert.match(MIGRATION, /select max\(v\.version\) from public\.partner_agreement_versions v where v\.published_at <= now\(\)/);
  assert.match(MIGRATION, /A published partner agreement is kept as it was published\./);
  assert.match(MIGRATION, /A signed partner agreement is kept for 6 years after it ends\./);
  assert.match(MIGRATION, /interval '6 years'/);
  // Only the SQL editor publishes.
  assert.match(MIGRATION, /revoke all on function public\.partner_agreement_publish\(integer, text\) from public, anon, authenticated, service_role;/);
});

// ---------------------------------------------------------------- the words
test('Sign says what is missing, in order, as the coaching agreement’s Sign step does', () => {
  assert.equal(partnerSignNeeds({ agreed: false, name: '' }), AGREEMENT_WORDS.needs.tick);
  assert.equal(partnerSignNeeds({ agreed: true, name: ' ' }), AGREEMENT_WORDS.needs.name);
  assert.equal(partnerSignNeeds({ agreed: true, name: 'Rowan Pell' }), null);
  assert.equal(AGREEMENT_WORDS.tick('Example Partners Limited'), 'I have read this agreement and agree to it on behalf of Example Partners Limited');
  assert.equal(signRefusal({ code: '22023', message: 'Tick the box to carry on.' }), AGREEMENT_WORDS.needs.tick);
  assert.equal(signRefusal({ code: 'CC409', message: 'There’s a newer version of this agreement. Read it again, then sign.' }), 'There’s a newer version of this agreement. Read it again, then sign.');
  assert.equal(signRefusal({ code: 'XX000', message: 'raw' }), AGREEMENT_WORDS.failed);
});

test('Tim’s partner list: "Signed 4 Dec 2026, 10:12" or "Not signed yet"', () => {
  assert.equal(signedWhen('2026-12-04 10:12:00', 'Europe/London'), '4 Dec 2026, 10:12');
  assert.equal(partnerSignedLine({ signed_current: true, signatures: [{ version: 1, signed_at: '2026-12-04 10:12:00' }] }, 'Europe/London'), 'Signed 4 Dec 2026, 10:12');
  assert.equal(partnerSignedLine({ signed_current: false, signatures: [{ version: 1, signed_at: '2026-12-04 10:12:00' }] }, 'Europe/London'), 'Not signed yet');
  assert.equal(partnerSignedLine(undefined, 'Europe/London'), 'Not signed yet');
  assert.equal(publishedDay('2026-12-03 12:00:00', 'Europe/London'), '3 Dec 2026');
});

// ---------------------------------------------------------------- the PDF
const RECORD = (() => {
  const text = fillPartnerAgreement(latestPartnerAgreement().body, EXAMPLE);
  return { ...EXAMPLE, id: '00000000-0000-4000-8000-000000000001', version: 1, signed_name: 'Rowan Pell', signed_at: '2026-12-04 10:12:00', ip_address: '203.0.113.9',
    user_agent: 'Test browser', text, sha256: sha(text), published_at: '2026-12-03 12:00:00', signed_for: SIGNED_FOR };
})();

test('the PDF: both sides, the signing record and the SHA-256, the text as signed', () => {
  const spec = partnerAgreementPdf(RECORD, { business: { company_name: 'The Clarity Project LTD', company_number: '12817337' } });
  const all = JSON.stringify(spec);
  assert.equal(spec.title, 'Health Check partner agreement');
  const signed = spec.sections.find((s) => s.title === 'Signed');
  const parties = signed.blocks.find((b) => b.type === 'signature').parties;
  assert.equal(parties[0].typed, 'Rowan Pell');
  assert.deepEqual(parties[0].rows.map(([k]) => k), ['Name', 'Role', 'For', 'Date', 'IP address', 'Browser']);
  assert.ok(parties[0].rows.some(([k, v]) => k === 'Date' && v === '4 Dec 2026, 10:12 UK time'));
  assert.ok(parties[1].rows.some(([, v]) => v === SIGNED_FOR));
  assert.ok(parties[1].rows.some(([k, v]) => k === 'Date' && v === '3 Dec 2026'));
  assert.ok(all.includes(RECORD.sha256.slice(0, 8)));
  assert.ok(all.includes('10. Signing') && all.includes('The Partner signs through its director, Rowan Pell'));
  assert.equal(partnerSections(RECORD.text).sections.length, 10);
});

test('the PDF is made on the server as a real PDF', async () => {
  const { makeServerPdf } = await import('../../api/_pdfAssets.js');
  const { bytes, fileName } = await makeServerPdf(partnerAgreementPdf(RECORD));
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString('latin1'), '%PDF-');
  assert.match(fileName, /^Health Check partner agreement, Example Partners Limited/);
});

// ---------------------------------------------------------------- the server: kept once, emailed once
function fakes({ pdfMade = false, emailed = false } = {}) {
  const calls = [];
  const state = { pdf: pdfMade ? Buffer.from('%PDF-1 kept').toString('base64') : null, emailed };
  const caller = { rpc: async (fn) => { calls.push(`caller:${fn}`); return { data: { ok: true, ...RECORD, pdf_made: Boolean(state.pdf), pdf: state.pdf, pdf_file_name: 'kept.pdf' } }; } };
  const server = { rpc: async (fn, a) => {
    calls.push(`server:${fn}`);
    if (fn === 'partner_agreement_pdf_source') return { data: { ok: true, ...RECORD, partner_email: 'partner@example.invalid', partner_first: 'Rowan', owner_email: 'owner@example.invalid', owner_first: 'Tim', emailed: state.emailed } };
    if (fn === 'partner_agreement_pdf_keep') { if (!state.pdf) state.pdf = a.p_pdf; return { data: { ok: true } }; }
    if (fn === 'partner_agreement_emailed') { if (a.p_sent === false) { state.emailed = false; return { data: false }; } const first = !state.emailed; state.emailed = true; return { data: first }; }
    return { data: null };
  } };
  return { calls, state, caller, server };
}
const LIVE = { VERCEL_ENV: 'production', RESEND_API_KEY: 'x', COACH_EMAIL_FROM: 'tim@example.invalid' };
const makePdf = async () => ({ bytes: Buffer.from('%PDF-1 made'), fileName: 'made.pdf' });

// B136 (NEXT.md 8 Dec 11:22): clause 10's "Each side gets a PDF copy by email" stands, as DocuSign emails the completed
// document to every party: the partner and the owner each get the signed PDF, once, and the owner's portal note stays.
test('the server keeps the PDF once and emails the partner and the owner once each, with it attached; the owner is noted in the portal too', async () => {
  const f = fakes();
  const sent = [];
  const send = async (env, m) => { sent.push(m); return 'sent'; };
  const out = await finishSigning({ env: LIVE, version: 1, caller: f.caller, server: f.server, send, makePdf });
  assert.deepEqual(out.body, { ok: true, pdf: true, emailed: true });
  assert.deepEqual(sent.map((m) => m.to), ['partner@example.invalid', 'owner@example.invalid']);
  assert.ok(sent.every((m) => m.attachments.some((a) => a.content_type === 'application/pdf')));
  assert.equal(sent[0].subject, 'Your signed partner agreement');
  assert.ok(f.calls.includes('server:coach_event_note'), 'the owner is noted in the portal as well');
  // A second tab finishing the same signing sends nothing more.
  const again = await finishSigning({ env: LIVE, version: 1, caller: f.caller, server: { rpc: async (fn, a) => (fn === 'partner_agreement_pdf_source' ? { data: { ok: true, ...RECORD, emailed: true } } : f.server.rpc(fn, a)) }, send, makePdf });
  assert.equal(again.body.emailed, false);
  assert.equal(sent.length, 2);
});

test('the server sends nothing from a preview, and signing stands without a server', async () => {
  const f = fakes();
  const sent = [];
  const out = await finishSigning({ env: { ...LIVE, VERCEL_ENV: 'preview' }, version: 1, caller: f.caller, server: f.server, send: async (e, m) => { sent.push(m); return 'sent'; }, makePdf });
  assert.deepEqual(out.body, { ok: true, pdf: true, emailed: false });
  assert.equal(sent.length, 0);
  const none = await finishSigning({ env: LIVE, version: 1, caller: f.caller, server: null, makePdf });
  assert.equal(none.body.ok, true);
});

test('the server refuses what isn’t the caller’s own signed record, and a wrong version', async () => {
  const notSigned = { rpc: async () => ({ data: { ok: false, error: 'not_signed' } }) };
  assert.equal((await finishSigning({ env: LIVE, version: 1, caller: notSigned, server: null })).status, 409);
  const notPartner = { rpc: async () => ({ error: { code: '42501' } }) };
  assert.equal((await finishSigning({ env: LIVE, version: 1, caller: notPartner, server: null })).status, 403);
  assert.equal((await finishSigning({ env: LIVE, version: 'x', caller: notSigned, server: null })).status, 400);
});
