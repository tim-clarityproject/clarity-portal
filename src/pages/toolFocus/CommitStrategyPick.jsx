import { Dropdown } from '../../components/design';
import { COMMIT_STRATEGY, COMMIT_STRATEGY_OPTIONAL, strategyChoices } from '../../lib/performance/commitQuestions';
import { CHOOSE_STRATEGY } from '../../lib/draft6Tools/commitTodo';

// The one Strategy picker of every tool's commit (B272 everywhere, cycle 28; NEXT.md 9 Dec 17:22 answer 10): it starts on
// "Choose a Strategy" and never on the first Strategy, and shows only when there is more than one to choose from (one
// Strategy is the one). Every commit step reaches it through useCommitTodo, so the later redesign that asks which
// Objective a step helps (NEXT.md 9 Dec 17:53, held) swaps this one part.
// none (B378, cycle 31; NEXT.md 9 Dec 22:22 rule 9 point 3): the Strategy is optional, so "None of these" is offered
// last (B162's words), and nothing picked is the same as none. The held plan screens (Build your plan, Start a sprint,
// the weekly debrief) keep their own pre-pick and pass no `none`.
// B378 follow-ons (NEXT.md 10 Dec 02:22 answer 6a and 6d): with `none` the label says "(optional)", as Time is, and the
// choice shows with one Strategy too (that Strategy and None of these, nothing picked): never pre-picked is the rule.
export default function CommitStrategyPick({ strategies = [], value = null, onChange, none = false }) {
  if (strategies.length < (none ? 1 : 2)) return null;
  return <Dropdown label={none ? COMMIT_STRATEGY_OPTIONAL : COMMIT_STRATEGY} placeholder={CHOOSE_STRATEGY} options={none ? strategyChoices(strategies) : strategies} value={value} onChange={onChange} />;
}

