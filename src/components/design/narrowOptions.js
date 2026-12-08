/**
 * The options a drop-down's search box leaves (B114, cycle 7; Google Calendar's guest box): those whose words, and
 * grey line, hold every typed word wherever it starts, accents and case forgiven; an option marked `keep`
 * ("Someone else") always stays, at the end.
 * @param {{ value: string, label: string, hint?: string, keep?: boolean }[]} options
 */
export function narrowOptions(options, typed) {
  const fold = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = fold(typed).split(/\s+/).filter(Boolean);
  const list = options || [];
  const kept = list.filter((o) => o.keep);
  const rest = list.filter((o) => !o.keep);
  if (!words.length) return [...rest, ...kept];
  const textOf = (o) => (typeof o.label === 'string' ? o.label : String(o.value));
  return [...rest.filter((o) => words.every((w) => fold(`${textOf(o)} ${o.hint || ''}`).includes(w))), ...kept];
}
