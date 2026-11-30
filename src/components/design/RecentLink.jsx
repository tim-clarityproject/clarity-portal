import { useId, useState } from 'react';

/**
 * "Use a recent one" (Polish 1, Stage E, decision 10): a person's own recent
 * answers sit behind one quiet link under the question, never shown by
 * default (question rule 9: nothing under the question). Tapping it opens
 * them in place (rule 29aq: `aria-expanded` and `aria-controls`, so the page
 * keeps its place); tapping again hides them. The Daily plan's ways of being
 * and Peak moments' chips use it. Shows nothing when there is nothing recent.
 *
 *   <RecentLink count={recent.length}>{the recent answers}</RecentLink>
 */
export default function RecentLink({ count = 1, children, label = 'Use a recent one', hideLabel = 'Hide the recent ones', defaultOpen = false, className = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  if (!count) return null;
  return (
    <div className={`ds-recent ${className}`.trim()}>
      <button
        type="button"
        className="ds-recent-link"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? hideLabel : label}
      </button>
      {open && <div id={id} className="ds-recent-list">{children}</div>}
    </div>
  );
}
