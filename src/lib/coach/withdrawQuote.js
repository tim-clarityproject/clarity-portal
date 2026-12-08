/**
 * Withdraw the quote (C5-13, cycle 6). A sent quote's row may only change by an update: 065's agreement_quotes_guard
 * refuses any insert that isn't a draft, and an upsert (insert ... on conflict) meets that insert check first, so the
 * old upsert was refused ("That didn't save") while the device already showed the quote withdrawn. The save is based
 * on the row's version (`basedOn`), which the coach store sends as an update matched by its id and updated_at.
 * A withdrawn quote can't be sent again by a write (the guard refuses withdrawn to sent), so there is no Undo.
 * Resolves the store's answer ('saved', 'queued', 'device' or 'superseded').
 */
export function withdrawQuote(save, userId, quote) {
  return save(userId, 'agreement_quotes', { ...quote, status: 'withdrawn' }, { basedOn: quote.updated_at || null });
}
