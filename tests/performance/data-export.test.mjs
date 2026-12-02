// Download my data (the Friday pack 2, part 3): the ZIP, the CSVs, what's never written out, that every read is the
// person's own, the coach's export with no money for a funded client, the email and the server route's refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, makeZip, safeName } from '../../src/lib/dataExport/zip.js';
import { MY_TABLES, isSecretColumn, openRow, readme, toCsv, zipName } from '../../src/lib/dataExport/tables.js';
import { collectMine, zipOf } from '../../src/lib/dataExport/collect.js';
import { collectClient } from '../../src/lib/dataExport/coach.js';
import { dataReadyEmail } from '../../src/lib/email/linkEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import handler from '../../api/_routes/data-export.js';

test('the ZIP opens with the system unzip, names and bytes as given', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  try {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 255, 10]);
    const file = join(dir, 'a.zip');
    writeFileSync(file, makeZip([{ name: 'Writing/Journal.csv', body: 'a,b\r\n1,é\r\n' }, { name: 'Coaching/x.pdf', body: pdf }, { name: 'Writing/Journal.csv', body: 'second' }]));
    execFileSync('unzip', ['-tq', file]);
    const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
    assert.deepEqual(names, ['Writing/Journal.csv', 'Coaching/x.pdf', 'Writing/Journal (2).csv']);
    assert.equal(execFileSync('unzip', ['-p', file, 'Writing/Journal.csv'], { encoding: 'utf8' }), 'a,b\r\n1,é\r\n');
    assert.deepEqual(new Uint8Array(execFileSync('unzip', ['-p', file, 'Coaching/x.pdf'])), pdf);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the ZIP never holds a path that leaves its folder', () => {
  assert.equal(safeName('../../etc/passwd'), 'etc/passwd');
  assert.equal(safeName('/abs/x'), 'abs/x');
  assert.equal(safeName('a\u0000b<>c'), 'a b c');
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('CSV: every column, nested values as JSON, a formula never runs, quotes doubled', () => {
  const csv = toCsv([{ id: 1, note: '=HYPERLINK("x")', tags: ['a', 'b'] }, { id: 2, extra: 'line\nbreak, "quoted"' }], { raw: true });
  assert.ok(toCsv([{ phone: '+447700900111', minus: '-cmd' }], { raw: true }).includes("+447700900111,'-cmd"), 'a phone number keeps its +');
  assert.ok(csv.startsWith('﻿id,note,tags,extra\r\n'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"[""a"",""b""]"'));
  assert.ok(csv.includes('"line\nbreak, ""quoted"""'));
  assert.equal(toCsv([]), '');
});

test('the readable view: words for headings, no ids, pounds, the person\'s own clock', () => {
  const csv = toCsv([{ id: 'x', user_id: 'u', way_of_being_rating: 8, total_minor: 145666, created_at: '2026-11-19T09:00:00+00:00' }], { clock: () => 'CLOCK' });
  assert.equal(csv, '\uFEFFWay of being rating,Total,Created at\r\n8,1456.66,CLOCK\r\n');
});

test('a secret is never written out', () => {
  for (const c of ['token', 'link_token', 'token_hash', 'code_hash', 'access_code', 'link_code', 'secret', 'password']) assert.ok(isSecretColumn(c), c);
  for (const c of ['id', 'body', 'status', 'currency', 'fingerprint', 'kind']) assert.ok(!isSecretColumn(c), c);
  assert.deepEqual(openRow({ id: 1, link_token: 'x', body: 'y' }), { id: 1, body: 'y' });
});

test('every table read is filtered to the person themselves', async () => {
  const asked = [];
  const table = (name) => {
    const q = { filters: [], select() { return q; }, eq(col, v) { q.filters.push([col, v]); return q; }, limit() { return q; },
      range() { asked.push({ name, filters: q.filters }); return Promise.resolve({ data: name === 'daily_journals' ? [{ id: 'j', user_id: 'me', body: 'mine' }] : [], error: null }); },
      then(fn) { asked.push({ name, filters: q.filters }); return Promise.resolve({ data: [{ id: 'me', first_name: 'Sam', last_name: 'Carter' }], error: null }).then(fn); } };
    return q;
  };
  const client = { from: table, rpc: async () => ({ data: [], error: null }) };
  const got = await collectMine({ client, userId: 'me' });
  for (const a of asked) {
    if (a.name === 'profiles') assert.deepEqual(a.filters, [['id', 'me']]);
    else assert.deepEqual(a.filters, [['user_id', 'me']], a.name);
  }
  assert.equal(asked.filter((a) => a.name !== 'profiles').length, MY_TABLES.length);
  assert.equal(got.who, 'Sam Carter');
  const zip = zipOf(got, { day: '2026-12-02' });
  assert.equal(zip.fileName, 'Sam Carter, The Clarity Portal data, 2026-12-02.zip');
  assert.equal(zipName('', '2026-12-02'), 'The Clarity Portal data, 2026-12-02.zip');
});

test('a table that can\'t be read is named in the read me, never quietly missing', async () => {
  const client = {
    from: (name) => { const q = { select: () => q, eq: () => q, limit: () => Promise.resolve({ data: [], error: null }), range: () => Promise.resolve(name === 'checkins' ? { data: null, error: { code: '42501', message: 'denied' } } : { data: [], error: null }) }; return q; },
    rpc: async () => ({ data: [], error: null }),
  };
  const got = await collectMine({ client, userId: 'me' });
  assert.deepEqual(got.skipped, ['Check-ins, Monthly reviews']);
  assert.ok(readme({ who: 'Sam', day: '2026-12-02', skipped: got.skipped }).includes('- Check-ins, Monthly reviews'));
});

test('the coach\'s export: only that client, and no money when an organisation pays', async () => {
  const profile = { id: 'p1', name: 'Ellis Grant' };
  const base = {
    profile,
    sessions: [{ id: 's1', profile_id: 'p1', starts_at: '2026-11-01T10:00:00Z', recap: 'We talked.' }, { id: 's2', profile_id: 'p2', starts_at: '2026-11-02T10:00:00Z', recap: 'Someone else.' }],
    actions: [{ id: 'a1', session_id: 's1', title: 'Send the pack' }, { id: 'a2', session_id: 's2', title: 'Not theirs' }],
    notes: [{ id: 'n1', profile_id: 'p1', body: 'Mine' }, { id: 'n2', profile_id: 'p2', body: 'Other client' }],
    invoices: [{ id: 'i1', number: 1201, profile_id: 'p1', settles_to: 'client', status: 'paid', total_minor: 5000 }, { id: 'i2', number: 1202, profile_id: 'p1', settles_to: 'organisation', total_minor: 9000 }],
    agreements: [{ id: 'ag1', profile_id: 'p1', organisation_id: 'org1', reference: 'AGR-1' }],
    versions: [{ id: 'v1', agreement_id: 'ag1', version: 1, total_minor: 900000, terms: { totalMinor: 900000 }, client_signed_at: '2026-10-01' }],
  };
  const funded = await collectClient(base);
  const text = JSON.stringify(funded.all) + funded.files.map((f) => (typeof f.body === 'string' ? f.body : '')).join('');
  assert.ok(funded.funded);
  assert.ok(!text.includes('Someone else.') && !text.includes('Other client') && !text.includes('Not theirs'));
  assert.ok(!funded.files.some((f) => /Invoice/.test(f.name)));
  assert.ok(!/900000|totalMinor|total_minor/.test(text));
  const self = await collectClient({ ...base, agreements: [{ id: 'ag1', profile_id: 'p1', reference: 'AGR-1' }], versions: [{ id: 'v1', agreement_id: 'ag1', version: 1, terms: {} }] });
  assert.ok(!self.funded);
  const inv = self.files.find((f) => f.name === 'Coaching/Invoices.csv');
  assert.ok(inv && inv.body.includes('CLARITY-1201') && !inv.body.includes('CLARITY-1202'), 'only what the client settles themselves');
  assert.ok(inv.body.includes('Settled') && inv.body.includes('50.00') && !/\bi1\b/.test(inv.body), 'in the portal’s words, in pounds, no ids');
});

test('the ready email: the button, once and 7 days, its own address only', () => {
  const doc = dataReadyEmail({ firstName: 'Sam Carter', link: 'https://portal.theclarityproject.co.uk/download/' + 'a'.repeat(64) });
  const { subject, text } = renderEmail(doc);
  assert.equal(subject, 'Your data is ready to download');
  assert.ok(text.includes('The link works once, for 7 days.'));
  assert.ok(text.includes('Download my data'));
  assert.throws(() => dataReadyEmail({ link: 'http://example.com' }));
  assert.equal(renderEmail(dataReadyEmail({ link: 'https://portal.theclarityproject.co.uk/download/x', client: 'Dana Whitfield' })).subject, 'Dana Whitfield’s data is ready to download');
  assert.equal(renderEmail(dataReadyEmail({ link: 'https://portal.theclarityproject.co.uk/download/x', client: 'Tessaline Partners' })).subject, 'Tessaline Partners’ data is ready to download');
});

test('the server route: never sends off the live site, and refuses what isn\'t right', async () => {
  const call = async (req, env = {}) => {
    const out = {};
    const res = { setHeader() {}, status(s) { out.status = s; return { json(b) { out.body = b; } }; } };
    await handler({ method: 'POST', headers: {}, ...req }, res, env);
    return out;
  };
  assert.equal((await call({ method: 'GET' })).status, 405);
  assert.equal((await call({ body: { id: 'x' } })).status, 401);
  const auth = { authorization: `Bearer ${'a'.repeat(40)}` };
  assert.equal((await call({ headers: auth, body: { id: 'nope' } })).status, 400);
  const preview = await call({ headers: auth, body: { id: '11111111-1111-4111-8111-111111111111' } }, { VERCEL_ENV: 'preview', RESEND_API_KEY: 'x', COACH_EMAIL_FROM: 'x' });
  assert.deepEqual(preview, { status: 200, body: { ok: true, sent: false } });
});

test('the wiring: the router, its address and the page', () => {
  assert.match(readFileSync('api/guest.js', 'utf8'), /'data-export': dataExport/);
  assert.match(readFileSync('vercel.json', 'utf8'), /"\/api\/guest\?__route=data-export"/);
  assert.match(readFileSync('src/App.jsx', 'utf8'), /path="\/download\/:token"/);
  assert.match(readFileSync('supabase/migrations/083_data_exports.sql', 'utf8'), /record_migration\(83, '083_data_exports'\)/);
});

test('the functionality tester\'s fixes: one clock, the shown number, columns of ids, a read me true to the ZIP', async () => {
  const { readableInvoice, invoiceNumberOf } = await import('../../src/lib/dataExport/tables.js');
  const inv = readableInvoice({ number: 'CLARITY-1202', status: 'paid', paid_at: '2026-10-19T09:12:00+00:00', total_minor: 145666 }, { number: invoiceNumberOf(() => 'never'), line: (t) => t });
  assert.equal(inv.invoice, 'CLARITY-1202');
  let turned = 0;
  const csv = toCsv([inv], { clock: () => { turned += 1; return 'ONCE'; } });
  assert.equal(turned, 1);
  assert.ok(csv.includes('ONCE') && csv.includes('1456.66') && csv.includes('Settled'));
  assert.equal(invoiceNumberOf(() => 'CLARITY-0103')({ number: 103 }), 'CLARITY-0103');
  assert.ok(!toCsv([{ name: 'x', created_by: '11111111-1111-4111-8111-111111111111' }]).includes('Created by'));
  assert.ok(toCsv([{ name: 'x', ending_by: 'coach' }]).includes('Ending by'));
  assert.ok(!readme({ who: 'Robin', day: '2026-12-02', coaching: [] }).includes('Coaching holds'));
  assert.ok(readme({ who: 'Sam', day: '2026-12-02', coaching: ['session summaries', 'agreements'] }).includes('Coaching holds your session summaries and agreements.'));
});

test('the break-it tester\'s fixes: names never turn right to left or split an emoji', async () => {
  const { fileWord } = await import('../../src/lib/dataExport/tables.js');
  assert.equal(fileWord('Zoë \u202Egnp.exe'), 'Zoë gnp.exe');
  const long = fileWord('😀'.repeat(100));
  assert.equal(Array.from(long).length, 80);
  assert.ok(!/[\uD800-\uDBFF]$/.test(long));
  assert.equal(safeName('a\u202Eb/c'), 'a b/c');
});
