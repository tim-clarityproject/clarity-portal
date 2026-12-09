import { Dropdown } from '../../components/design';
import { COMMIT_STRATEGY } from '../../lib/performance/commitQuestions';
import { CHOOSE_STRATEGY } from '../../lib/draft6Tools/commitTodo';

// The one Strategy picker of every tool's commit (B272 everywhere, cycle 28; NEXT.md 9 Dec 17:22 answer 10): it starts on
// "Choose a Strategy" and never on the first Strategy, and shows only when there is more than one to choose from (one
// Strategy is the one). Every commit step reaches it through useCommitTodo, so the later redesign that asks which
// Objective a step helps (NEXT.md 9 Dec 17:53, held) swaps this one part.
export default function CommitStrategyPick({ strategies = [], value = null, onChange }) {
  if (strategies.length < 2) return null;
  return <Dropdown label={COMMIT_STRATEGY} placeholder={CHOOSE_STRATEGY} options={strategies} value={value} onChange={onChange} />;
}
