# Scale and speed check (local stand-in)

Times The Clarity Portal's main pages at Tim's scale (1,000 clients, 15 coaches) against a local stand-in for Supabase. Nothing hosted is touched and nothing is sent. The older `run.mjs`, `seed.sql` and `measure.sql` here are Phase 1's database-only timing on the test project. They are separate from this check.

## The parts

- `db.mjs`: the local database (PGlite: Postgres in WASM, in memory). `--base out.tar` builds it from the scaffolding and migrations 024 onwards. `--from in.tar [--dump out.tar] FILE.sql` runs SQL on a copy.
- `seed/01-04-*.sql`, `seed.mjs`: the invented data (names from two lists, example.com addresses, +44 7700 900xxx numbers). `seed-counts.json` holds the counts from the last run.
- `stack.mjs`: the stand-in API on one port. It runs PGlite on a local socket (`@electric-sql/pglite-socket`) and the official PostgREST binary (v16.5, macOS arm64, sha256 `d8095cb4…846a`, from github.com/PostgREST/postgrest/releases) with one connection, so every request runs under the real row rules as `anon` or `authenticated`. It also has a small GoTrue stand-in. Coaches with an authenticator get `aal2`, and everyone else gets `aal1`. Every request is counted at `/__stats`. `/__session?email=` gives a signed-in session, and `/__plan?path=` replays a GET with EXPLAIN ANALYZE. `/functions/v1` and `/storage/v1` are answered locally and never forwarded.
- `serve.mjs`: serves a production build like Vercel, with the same rewrites and cache headers, plus brotli or gzip.
- `timing.mjs`: Playwright, muted, blocks every request that isn't to this machine. It measures each page cold and warm, at 1440 wide and on a throttled phone.
- `explain.mjs`: EXPLAIN ANALYZE of the main reads, as the person who makes them.
- `offline-reload.mjs`: traces the coach portal reloading offline, step by step.
- `report.mjs`: turns the results into the table in `BASELINE.md`.

## The browser suites' stand-in (25 Nov 2026)

Every browser suite runs here by default (tests/target.mjs; HOSTED=1 for the hosted test project, end-of-run smoke check only). Make a snapshot with the five standing accounts once, start it, and build the app against it:

```bash
node seed.mjs --from $P/base-0NN.tar --to $P/base-suites.tar --only 5     # seed/05-standing-accounts.sql
POSTGREST_BIN=<path>/postgrest node stack.mjs --snapshot $P/base-suites.tar --port 54400 &
cd ../.. && VERCEL_ENV=production VITE_SUPABASE_URL=http://127.0.0.1:54400 VITE_SUPABASE_ANON_KEY=<SCALE_PRINT_ANON=1 key> \
  npx vite build --outDir <scratch>/dist-local --emptyOutDir && node tests/phase4/serve-build.mjs <scratch>/dist-local 4317 &
```

**One runner for the suites (SR, 8 Dec 2026): `npm run test:suites`.** `tests/suites/run-suites.mjs` holds the table of browser suites (each one's file, its runs split by PARTS, SIZES or ONLY so each stays under 10 minutes, whether it needs Vite's dev server, a STANDIN_SENT file, or SQL of its own) and runs every run on a FRESH stand-in, never one another suite has written to: the snapshot is migrations 024 on plus seed parts 5 and 6 (dated to the day), cached by a key of the migrations, the seed files and the day, as tests/scenarios/stand-in.mjs does; one production build against the stand-in's address (VERCEL_ENV unset, so the Google, Zoom and email stand-ins are on; `--keep-build` reuses it). The stand-in is on 54440 (54440 to 54442), the app on 4357. Each run's output goes to a log of its own and is never printed (a log may hold a token); the summary is `summary-<stamp>.json` and `.md` under `SUITES_DIR` (default `<tmp>/clarity-suites`). `--list` names the suites and runs; `--only fu16,plan-offer` or `--runs coach-auth-breakit:offline..stale` picks some. The whole table takes about 20 minutes, so in the foreground run it in groups with `--only`. A new browser suite joins the table. The stand-in answers `POST /__sql` (one statement, its rows) and `/__exec` (several, `{ ok: true }`), which plan-offer, bugs7dec/lane1 and the partner, search and guest suites use for their own set-up.

**The coach suites' set week (cycle 33; NEXT.md 10 Dec 09:22, answer 4k).** The runner runs the coach suites (`tests/coach/*`, or `setWeek: true`) with every clock at Wednesday 9 Dec 2026, 09:30 London, in the week of Monday 7 Dec (`tests/clock-shift.mjs`): it sets `CLARITY_CLOCK_OFFSET_MS` for the stand-in, the seed and the suite, which moves Node's `Date` (so PGlite's `now()` moves too) and, through `tests/mute-audio.mjs`, every page's `Date`; the stand-in's tokens keep the real clock for `iat` and `exp`, as PostgREST checks them. Their snapshot is seeded at that moment (part 6's BASE moved by exactly two weeks), so "the 6th call" and "the newest session" fall on the same days in every run. A suite that sets its own clock (`clock.install`, `setSystemTime`, `setFixedTime`) or says `setWeek: false` keeps the real date; `--list` marks the set-week suites; `--real-date` runs the rest as before; `SUITES_SET_AT=2026-12-12T07:00` replays another moment (London) to chase a flake seen on that day.

**Alex's practice (part 6, Polish 1).** `seed/06-polish-practice.sql` gives the owner test coach, Alex Morgan, an invented practice to judge the coach portal by: 28 clients (active, pay-as-you-go, paused, archived, two still deciding and Robin Ashcroft, a brand-new client with no plan, `local-new-client@example.com`), 3 organisations (Draft 10's: Tessaline Partners needs a purchase order, Harbour Rowing has the team programme, Calder Wolfe Racing a billing profile), a year of invoices and payments, 065's agreement kinds, 12 leads, 40 Network people, a month of calendar with three sessions today, and to-dos. It is written by `seed/06-polish-practice.mjs` (edit that, then run it); its dates move to the day it runs, so rebuild the snapshot on the day. It needs Alex as the owner, so use a base without parts 1 to 4: `node seed.mjs --from $P/base.tar --to $P/polish-seeded.tar --only 5,6`. Every row's id starts `5eed0600-`; `node db.mjs --from in.tar --dump out.tar seed/remove-06-polish.sql` takes it all out (named so seed.mjs never runs it).

The stand-in's GoTrue takes the one password for every seeded person, and any six-digit code from a coach with an authenticator (challenge and verify), so coaches reach aal2 as on Supabase. `seed.mjs` rewrites `seed-counts.json`; keep the scale run's copy. Every tool here refuses a hosted target (tests/hosted-guard.mjs); `run.mjs` (the old hosted scale test) is retired.

## Run it

```bash
cd tests/scale && npm install            # its own packages only, never the app's
P=<scratch>/pglite                       # where the snapshots live (not in git: ~100 to 500 MB)
node db.mjs --base $P/base-055.tar       # once: migrations 024 to 055
node seed.mjs --from $P/base-055.tar --to $P/base-scale.tar   # about 40 s
POSTGREST_BIN=<path>/postgrest node stack.mjs --snapshot $P/base-scale.tar --port 54400 &
cd ../.. && VERCEL_ENV=production VITE_SUPABASE_URL=http://localhost:54400 \
  VITE_SUPABASE_ANON_KEY=<the key printed when stack.mjs runs with SCALE_PRINT_ANON=1> npx vite build --outDir <scratch>/dist --emptyOutDir
node tests/scale/serve.mjs <scratch>/dist 4319 &
node --import ./tests/scores/register.mjs tests/scale/timing.mjs --out <scratch>/results.jsonl \
  --roles client --sizes laptop,phone          # split by --roles/--sizes/--pages to keep each run under 10 minutes
node --import ./tests/scores/register.mjs tests/scale/timing.mjs --out <scratch>/results.jsonl --roles associate,owner --sizes laptop --offline
node tests/scale/report.mjs <scratch>/results.jsonl
node tests/scale/explain.mjs --from $P/base-scale.tar
```

Stop the stand-in and the server with `kill` when you're done. PGlite runs single-threaded in WASM on one connection, so its absolute times differ from hosted Supabase: parallel requests wait in a queue. Read the request counts, rows, bytes and plans alongside the times, because those carry over to the real database.

## Proving a TEST-MIGRATIONS bundle (cycle 26)

`prove-bundle.mjs` runs a bundle made by `scripts/make-test-migrations-bundle.mjs` on PGlite from the state the hosted test project is in, the way Tim runs it in the SQL Editor: `--upto N` (024 to N, cached), `--seed 5,6`, `--seed-sql` (e.g. one that takes every coach's settings row away, as the test project's coaches have none), `--before` (the exact files Tim already ran, such as `TEST-MIGRATIONS-094-to-097.sql`), `--bundle` (one or more), `--twice` (a rerun), `--keep-going` (part by part, listing every part that would stop the SQL Editor). It prints one line a file and each test's PASSED or FAILED, never a row of data. Example: `node prove-bundle.mjs --upto 92 --seed 5,6 --before <094-to-097> --before ../../supabase/migrations/098_….sql --before ../../supabase/migrations/099_….sql --bundle <099-to-155> --twice`. `scripts/test-project-usage.sql` is the test project's usage report and clean-up, for Tim to run (its part B refuses any project but the test one).
