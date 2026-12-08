/** Moves one item of a list from one place to another (pure): ListRows' onMove (src/components/design/ListRows.jsx). */
export function moved(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
