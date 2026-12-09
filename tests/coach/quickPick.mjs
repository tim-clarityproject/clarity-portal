// Cycle 24: a count is picked in one tap where the form shows it as an answer box (QuickCount in engagementParts.jsx:
// How many sessions?, How many hours?; the answer boxes of How many sessions a month? and How many instalments?), and
// from the whole list after "Other" otherwise. `option`: the list's words ("10 sessions", "4 instalments").
export async function pickCount(page, scope, label, option) {
  const n = String(option).match(/^\d+/)?.[0];
  const group = scope.getByRole('radiogroup', { name: label }).first();
  if (n && (await group.count())) {
    const box = group.getByRole('radio', { name: n, exact: true });
    if (await box.count()) { await box.click(); return 'quick'; }
    const other = group.getByRole('radio', { name: 'Other', exact: true });
    if (await other.count()) await other.click();
  }
  const list = (await scope.getByRole('combobox', { name: 'Another number' }).count()) ? scope.getByRole('combobox', { name: 'Another number' }).first() : scope.getByRole('combobox', { name: label }).first();
  await list.click();
  await page.getByRole('option', { name: option, exact: true }).click();
  return 'list';
}
