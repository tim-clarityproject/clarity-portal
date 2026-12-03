import { useId, useRef, useState } from 'react';
import { useCoachName, whoSeesText } from './coachContext';
import { EyeIcon } from './IconText';
import InfoPop from './InfoPop';
import useInfoToggle from './useInfoToggle';
import { Sheet, SlidePanel } from './Dialogs';
import { Choice } from './Choice';
import { useToast, ERROR_MESSAGE } from './toastContext';
import './design.css';

// Who can see this (experience rule 44, Tim 23 Oct; M6): a small eye and
// who can see what's typed here, right beside where people type, so they
// feel safe to write anything. It changes the moment something is
// shared, and back if sharing is undone (the page passes the current
// audience). Screen readers hear "Who can see this: Only you".
// It follows the icon-with-words standard (Tim, 26 Oct): 14px words,
// a 16px eye with 1.5px lines.
//
// audience:  'me' (Only you), 'coach' (You and [coach's first name]) or
//            'team' (Your team).
// coachName: the client's own coach's first name; from CoachContext when
//            not given. Never typed into the code.
//
// The eye can be tapped to change who sees it, there and then (Tim,
// 26 Oct; M4 dashboard v46). Pass `onChange` and the thing's `name`
// ("Your sleep"): it opens "Who can see this?" with the thing's name,
// then "Only you" and "You and [coach]". Choosing one saves at once
// (onChange may return a promise), shows "Saved" and updates the eye.
// It uses the same settings as My Account's "What your coach sees".
//
// plain: the panel as M9 draws it for one saved item (Tim, 13 Nov): the
//        two choices only, with no name line and no My Account line (a
//        tool's own item isn't on that page).
// line:  with `plain`, one quiet line under the two choices (M10: "The
//        people you rate never see it.").
// note:  one line in place of the choices, for someone who can't change
//        it: a guest's "Your answers go to Tim, who sent you the link."
//        The eye still opens the panel, and reads the same way. Several
//        lines (an array): the first as the note, the rest quieter under
//        it (M10's Emotional wash: "Only you can see this.", then "Your
//        Emotional wash can’t be shared, like your Journal.").
export const MY_ACCOUNT_LINE = 'You can also change this in My Account, under What your coach sees.';

/** "Only you can see this.", "You and Tim can see this.", "Your team can see this." */
export function whoSeesSentence(audience, coach) {
  return `${whoSeesText(audience, coach)} can see this.`;
}

// The eye alone (Tim, 5 Nov, 11:08): no "Only you" words on screen. Pointing
// at it or tapping it opens the standard pop-up ("Only you can see this."),
// and screen readers hear the same words. When a coach or team can see it,
// the eye carries a small dot, so the change shows without words (Claude's
// call). A changeable eye (onChange) opens "Who can see this?" on a click
// or tap, and previews its sentence when pointed at.
export default function WhoSees({ audience = 'me', coachName, name, onChange, plain = false, note = null, line = null, say = null }) {
  const coach = useCoachName(coachName);
  const [open, setOpen] = useState(false);
  // `say`: the pop-up's own one sentence in place of the usual one (a partner's guest, GuestEye's `partner`).
  const sentence = say || whoSeesSentence(audience, coach);
  const popId = useId();
  const { open: tipOpen, buttonRef, panelRef, buttonProps } = useInfoToggle();
  const [hover, setHover] = useState(false);
  const shared = audience !== 'me';
  const icon = (
    <span className={`ds-who-eye${shared ? ' ds-who-eye--shared' : ''}`} aria-hidden="true">
      <EyeIcon />
    </span>
  );
  if (!onChange && !note) {
    return (
      <>
        <button
          type="button"
          ref={buttonRef}
          className="ds-who ds-who--eye"
          aria-label={sentence}
          aria-expanded={tipOpen}
          aria-controls={popId}
          aria-live="polite"
          {...buttonProps}
        >
          {icon}
        </button>
        <InfoPop id={popId} open={tipOpen} anchorRef={buttonRef} panelRef={panelRef} lines={[sentence]} />
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        ref={buttonRef}
        className="ds-who ds-who--eye"
        aria-label={`${sentence} Edit who can see this.`}
        aria-haspopup="dialog"
        onClick={() => { setHover(false); setOpen(true); }}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }}
        onPointerLeave={() => setHover(false)}
      >
        {icon}
      </button>
      <InfoPop id={popId} open={hover && !open} anchorRef={buttonRef} panelRef={panelRef} lines={[sentence]} />
      <WhoSeesSheet
        open={open}
        onClose={() => setOpen(false)}
        name={name}
        audience={audience}
        coach={coach}
        onChange={onChange}
        plain={plain}
        note={note}
        line={line}
      />
    </>
  );
}

function WhoSeesSheet({ open, onClose, name, audience, coach, onChange, plain, note, line }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const choose = async (next) => {
    if (busy) return;
    if (next === audience) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      // onChange may say what to show: "Will sync" when the choice is kept
      // on the device until the connection is back (the break-it tester, 15 Nov).
      // `quiet`: nothing to say, the page has moved on (the Health Check's link ended while choosing, 076).
      const said = await onChange(next);
      onClose();
      if (!said?.quiet) toast.show(typeof said?.say === 'string' ? said.say : 'Saved');
    } catch {
      toast.error(ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  };
  // The side panel from the right, as M9, M10 and M7 draw "Who can see
  // this?" (Phase 8a follow-up, step 1): full screen on a phone. One shared
  // part for every eye that opens it, a guest's included.
  if (note) {
    return (
      <SlidePanel open={open} onClose={onClose} title="Who can see this?" className="ds-who-panel">
        {(Array.isArray(note) ? note : [note]).map((words, n) => (
          <p key={words} className={n ? 'ds-sheet-note ds-sheet-note--sub' : 'ds-sheet-note'}>{words}</p>
        ))}
      </SlidePanel>
    );
  }
  return (
    <SlidePanel open={open} onClose={onClose} title="Who can see this?" className="ds-who-panel">
      {name && !plain && <p className="ds-sheet-name">{name}</p>}
      <Choice
        className="ds-who-options"
        ariaLabel="Who can see this?"
        form="rows"
        tick
        options={['me', 'coach'].map((value) => ({ value, label: whoSeesText(value, coach) }))}
        value={audience}
        onChange={() => {}}
        onChoose={choose}
      />
      {plain ? (line && <p className="ds-who-line">{line}</p>) : <p className="ds-who-line">{MY_ACCOUNT_LINE}</p>}
    </SlidePanel>
  );
}

// The eye at the top of a page: what the coach sees of the whole page
// (Tim, 26 Oct; M4 dashboard v46). It reads "Only you", or "[Coach] sees
// 2 parts". Tapped, it opens "What [coach] sees" with one switch per
// part; each switch saves at once and shows "Saved".
//
// parts:    [{ key, label, shared }] in the order they appear on the page.
// onToggle: (key, shared) => promise or nothing.
export function CoachSees({ parts, onToggle, coachName }) {
  const coach = useCoachName(coachName);
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const popId = useId();
  const shared = parts.filter((p) => p.shared).length;
  const who = coach || 'Your coach';
  // The eye alone (Tim, 5 Nov), with its sentence on pointing and for screen readers.
  const sentence = shared
    ? `${who} can see ${shared} ${shared === 1 ? 'part' : 'parts'} of this page.`
    : 'Only you can see this.';
  return (
    <>
      <button
        type="button"
        ref={buttonRef}
        className="ds-who ds-who--eye"
        aria-label={`${sentence} Edit what ${who === 'Your coach' ? 'your coach sees' : `${who} sees`}.`}
        aria-haspopup="dialog"
        onClick={() => { setHover(false); setOpen(true); }}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }}
        onPointerLeave={() => setHover(false)}
      >
        <span className={`ds-who-eye${shared ? ' ds-who-eye--shared' : ''}`} aria-hidden="true"><EyeIcon /></span>
      </button>
      <InfoPop id={popId} open={hover && !open} anchorRef={buttonRef} panelRef={panelRef} lines={[sentence]} />
      <CoachSeesSheet open={open} onClose={() => setOpen(false)} parts={parts} onToggle={onToggle} coach={coach} />
    </>
  );
}

function CoachSeesSheet({ open, onClose, parts, onToggle, coach }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const who = coach || 'Your coach';
  const flip = async (part) => {
    if (busy) return;
    setBusy(part.key);
    try {
      await onToggle(part.key, !part.shared);
      toast.show('Saved');
    } catch {
      toast.error(ERROR_MESSAGE);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={coach ? `What ${coach} sees` : 'What your coach sees'} footer={<p className="ds-sheet-foot">{MY_ACCOUNT_LINE}</p>}>
      <p className="ds-sheet-name">{who} only sees what you switch on here.</p>
      <div className="ds-sheet-rows">
        {parts.map((part) => (
          <div className="ds-sheet-row ds-switch-tap" key={part.key} onClick={(e) => { if (!e.target.closest('button')) flip(part); }}>
            <span>{part.label}</span>
            <button
              type="button"
              role="switch"
              className="ds-switch"
              aria-checked={part.shared}
              aria-label={`${who} can see ${part.label.charAt(0).toLowerCase()}${part.label.slice(1)}`}
              aria-busy={busy === part.key}
              onClick={() => flip(part)}
            />
          </div>
        ))}
      </div>
    </Sheet>
  );
}
