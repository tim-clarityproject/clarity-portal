import { Button } from './Button';
import TextBox from './TextBox';
import './design.css';

// Next steps (M9 "Next steps", and M10's; Tim, 13 Nov): every row alike.
// The step in its own box, one line saying where it is ("It’s in this
// week’s sprint.", mint when it is; "It isn’t in this week’s sprint
// yet."; "It’s in your backlog."), and the button "Add to this week" (the
// quiet link "Edit" once added). A guest has no sprint, so a row with no `line`
// shows the box alone.
//
//   <NextSteps>
//     <NextStepRow
//       label="Next step 1"            the box's name for screen readers
//       value={text} onChange={setText}
//       line="It isn’t in this week’s sprint yet." good={false}
//       link="Add to this week" linkLabel="Add next step 1 to this week"
//       onLink={open}
//     />
//   </NextSteps>
export function NextSteps({ children }) {
  return <div className="ds-nextsteps">{children}</div>;
}

// `children` sits under the box (Get unstuck's Which day? and Time, B234).
// from: the chosen option's words, one small grey line above the box, which starts empty so the step is the person's
// own (Get unstuck; NEXT.md 10 Dec 00:22 answer 7). Screen readers hear it as the box's description.
export function NextStepRow({ label, value, onChange, maxLength, line, good = false, link, linkLabel, onLink, linkRef, from = '', fromId, children = null }) {
  return (
    <div className="ds-nextstep">
      {from && <p className="ds-nextstep-from" id={fromId}>{from}</p>}
      <TextBox ariaLabel={label} lines="one" value={value} onChange={onChange} maxLength={maxLength} aria-describedby={from ? fromId : undefined} />
      {children}
      {line && (
        <div className="ds-nextstep-meta">
          <span className={good ? 'ds-nextstep-good' : undefined}>{line}</span>
          {/* "Add to this week" sends the step to the sprint, so it is a button (Tim, 18 Nov); "Edit" stays a quiet link. */}
          {link && <Button ref={linkRef} variant={/^Add\b/.test(link) ? 'outline' : 'text'} aria-label={linkLabel} onClick={onLink}>{link}</Button>}
        </div>
      )}
    </div>
  );
}
