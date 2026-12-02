import { Checkbox } from '../design';
import { CHOICES_LABEL, NO_RECORDING_TICK, choicesNote, healthConsentTick } from '../../lib/agreements/signingChoices';
import './agreements.css';

// The two signing choices (migration 086; the legal audit's M4 and M5): a group of their own, apart from the agreement's
// tick, each unticked to start with, and neither needed to sign. Used by the portal's Sign step and the one-click link
// page alike, so the words are the same either way.
export default function SigningChoices({ coachFirst, health, onHealth, noRecording, onNoRecording }) {
  return (
    <fieldset className="ag-choices">
      <legend className="ag-choices-label">{CHOICES_LABEL}</legend>
      <Checkbox checked={Boolean(health)} onChange={onHealth}>{healthConsentTick(coachFirst)}</Checkbox>
      <Checkbox checked={Boolean(noRecording)} onChange={onNoRecording}>{NO_RECORDING_TICK}</Checkbox>
      <p className="ag-choices-note">{choicesNote(coachFirst)}</p>
    </fieldset>
  );
}
