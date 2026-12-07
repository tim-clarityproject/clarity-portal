// A client's own Stripe customer (097: client_profiles.stripe_customer_id), set by the Stripe history import
// (scripts/import-stripe-history.mjs) so the server's next invoice for them goes to the same Stripe customer as
// before the portal. The server asks for it only after the agreement's own earlier customer (a Bacs Direct Debit
// belongs to one customer, so an agreement keeps its own), and only for an invoice the client settles themselves.

export const CUSTOMER_ID = /^cus_[A-Za-z0-9]{1,200}$/;

/** The client's Stripe customer, or null: none kept, before 097, or the read refused. Never throws. */
export async function clientCustomerOf(server, profileId) {
  if (!profileId || !server?.from) return null;
  try {
    const { data, error } = await server.from('client_profiles').select('stripe_customer_id').eq('id', profileId).maybeSingle();
    if (error) return null;
    const id = String(data?.stripe_customer_id || '');
    return CUSTOMER_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
