-- The scenarios' stand-in, on top of tests/scale's parts 5 and 6 (the standing accounts and Alex Morgan's practice):
-- what the live database has every day that the snapshot doesn't.
--   node tests/scale/db.mjs --from <scen-base.tar> --dump <scen.tar> tests/scenarios/seed-scenarios.sql
--
-- Today's reference rates, as the nightly round writes them (065: units of each currency to £1, the ECB's list and the
-- dirham from its dollar peg). Made-up round figures near December 2026's, so an agreement in another currency can be
-- built; nothing reads them but the builder's "What should they see?".
insert into public.fx_reference_rates (day, currency, units_per_gbp, source)
select current_date, c, r, s from (values
  ('USD', 1.27, 'ECB'), ('EUR', 1.17, 'ECB'), ('CAD', 1.73, 'ECB'), ('AUD', 1.93, 'ECB'), ('NZD', 2.13, 'ECB'),
  ('CHF', 1.12, 'ECB'), ('SGD', 1.70, 'ECB'), ('HKD', 9.88, 'ECB'), ('SEK', 13.6, 'ECB'), ('NOK', 13.9, 'ECB'),
  ('DKK', 8.73, 'ECB'), ('ZAR', 23.1, 'ECB'), ('JPY', 191.0, 'ECB'), ('AED', 4.664, 'peg')
) as v(c, r, s)
on conflict (day, currency) do nothing;

-- Cycle 24: Alex Morgan has signed agreements before (as Tim has), so his typed signature is adopted, DocuSign's Adopt
-- your signature: a one-time account set-up the best tool doesn't count per envelope (benchmarks.md). Each scenario then
-- signs from the agreement's check in one press, as the portal does after a coach's first agreement (useSend.js).
insert into public.signatures (id, user_id, kind, typed_name, created_at)
select md5('scenario-alex-typed-signature')::uuid, md5('standing-coach-owner')::uuid, 'typed', 'Alex Morgan', now() - interval '30 days'
on conflict (id) do nothing;
