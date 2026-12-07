// Where an organisation's invoices go (follow-up 16, item 3), with no imports so the server reads the same rule.

/**
 * Where an organisation's invoices go (follow-up 16): its billing profile's invoices email, else the record's own
 * billing email, else a contact marked for invoices, else its first contact; the name is the profile's legal name,
 * else the record's name. One rule for the page and the server (api/_routes/coach-billing.js's _orgPayer).
 */
export function orgBillTo({ organisation = null, profile = null, contacts = [] } = {}) {
  const roles = (c) => (Array.isArray(c.roles) ? c.roles : String(c.roles || '').split(/[,{}"\s]+/)).map((r) => String(r).toLowerCase());
  const forInvoices = contacts.find((c) => c.email && roles(c).some((r) => /finance|invoice/.test(r)));
  const email = profile?.invoices_email || organisation?.billing_email || forInvoices?.email || contacts.find((c) => c.email)?.email || null;
  const name = profile?.legal_name || organisation?.name || null;
  const contact = organisation?.billing_contact || forInvoices?.name || null;
  return { name, email, contact };
}
