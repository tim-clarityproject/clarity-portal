-- =============================================================================
-- 112: a draft invoice's note (cycle 5, DE; NEXT.md 7 Dec 21:25 item 5; Stripe Invoicing's Edit on a draft, where the
-- footer is the note on the invoice). Edit on every draft can change its lines' words, what it's for, when it's due
-- and this note; an agreement's or engagement's agreed prices stay as drafted (the server's editDraft checks them).
--
--   invoices.note: up to 500 characters, given to Stripe as the invoice's footer and shown on the draft's own page.
--   Written only by the server (invoices are the server's to write, 061), like every other column of the row.
-- Nothing changes who reads what. Safe to run twice. Needs 061.
-- Tests: supabase/112_draft_invoice_note_test.sql.
-- =============================================================================

do $$
begin
  if to_regclass('public.invoices') is null then
    raise exception '112 needs 061 first.';
  end if;
end
$$;

alter table public.invoices add column if not exists note text;
alter table public.invoices drop constraint if exists invoices_note_check;
alter table public.invoices add constraint invoices_note_check check (note is null or (char_length(note) <= 500 and note !~ '[<>{}]'));
comment on column public.invoices.note is
  'A note on the invoice (112, cycle 5): set on a draft by Edit, given to Stripe as its footer. The server''s to write.';

select public.record_migration(112, '112_draft_invoice_note');
