import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import {
  ChartTips, Choice, Dropdown, InlineChoice, MoreLink, TextBox, TodoWhere, ToolFrame, useToolTodo,
} from '../../components/design';
import { clockText } from '../../components/design/clockTimes';
import CommitDay from '../toolFocus/CommitDay';
import { WHEN_LABELS, whenWords } from '../../lib/getUnstuck/model';
import { ONE_TAP_MS } from '../../components/design/GuidedTool';
import { LIFE_BALANCE_TOOL } from '../../content/pageLines/client';
import DiscardDialog from '../../components/ui/DiscardDialog';
import WheelSectional from '../../components/wheelOfLife/WheelSectional';
import { getAppDay } from '../../lib/time/appDay.js';
import { activeAreas, areaName, lastScoreFor, newestCheckin, reconcileInProgress } from '../../lib/wheelOfLife';
import { clearInProgress, createCheckin, readInProgress, writeInProgress } from '../../lib/wheelOfLifeApi';
import {
  LB_QUESTIONS, LB_RATINGS, LB_TEXT_MAX, areasLowestFirst, lastTimeLine, liftQuestion, lifeBalanceAnswers,
  lifeBalanceStep, notLowerQuestion, rateQuestion, ratingValue, ratingWord,
} from '../../lib/lifeBalance/words';
import { moveLifeBalanceAnswers, saveLifeBalanceAnswers } from '../../lib/lifeBalance/answers';
import { TODO_WHERE } from '../../lib/performance/sprintPage';
import { COMMIT_STRATEGY, NONE_OF_THESE, STRATEGY_NEEDED, stepStrategy, strategyChoices } from '../../lib/performance/commitQuestions';
import StrategyInPlace from '../../components/design/StrategyInPlace';
import useWheelData from './useWheelData';
import WheelLoadState from './WheelLoadState';
import useIsPhone from './useIsPhone';
import '../../styles/wheelOfLife.css';
import '../performance/stepFrame.css';
import '../toolFocus/draft6.css';

const SAVE_FAILED = 'Your check-in hasn’t saved yet. Check your connection and try again.';
const FIRST_NEEDED = 'Type what you’ll do to carry on.';
const RATE_NEEDED = 'Choose one to carry on.';

// /life-balance-review/check-in: the Life balance review, Draft 6's screens
// (docs/rules/tool-questions.md; Tim's Stage E brief, migration 3), in focus
// mode on ToolFrame, one thing per screen:
//   1. "How's [area] right now?" one area a screen, Very poor to Very good as
//      answer boxes (one tap moves on), saved on the wheel as 2, 4, 6, 8 and
//      10, last time's answer shown faintly under them; no note box (Stage E)
//   2. "Which area's going best for you?" (one tap)
//   3. "Which area matters most to you this month?" the lowest first, no
//      suggestion on a tie (one tap; the wheel's focus_area_key)
//   4. "What makes [area] “[word]”, not “[one lower]”?" (none after Very poor)
//   5. "What would lift [area] one step?" (the wheel's focus_note)
//   6. "What gives you energy, and what drains it?" two boxes, Skip this step
//   7. "What will you do first, and when?" box and day, and where the to-do
//      goes (This week, Backlog or Don't add it); can't be skipped
//   8. Your review: the wheel beside last time's, the area to lift and the
//      first step; Save my review.
// Nothing reaches the database until Save my review; until then every tap and
// keystroke is kept in this browser (wheelOfLifeApi's in-progress copy), so a
// refresh resumes on the same screen. 2 to 7 can be skipped but 7; the ratings
// can't, since the wheel needs every area.
export default function WheelCheckIn() {
  const { user } = useContext(AuthContext);
  const data = useWheelData({ withChartStyle: true });

  if (data.loading || data.error) {
    return <WheelLoadState loading={data.loading} error={data.error} onRetry={data.reload} />;
  }
  return <CheckIn userId={user?.id} areas={activeAreas(data.areas.all)} checkins={data.checkins} />;
}

function startState(userId, areas) {
  const saved = readInProgress(userId);
  if (!saved) {
    // Nothing is stored until the first tap; this is the start time it will carry.
    return { startedAt: Date.now(), screenIndex: 0, scores: {}, focusAreaKey: null, focusNote: '', extra: {} };
  }
  const r = reconcileInProgress(saved, areas);
  // Every area scored: the saved place past the ratings stands (reconcileInProgress stops at the ratings' end).
  const allScored = areas.every((a) => r.scores[a.key] != null);
  return {
    startedAt: saved.startedAt,
    screenIndex: allScored ? Math.max(r.screenIndex, saved.screenIndex) : r.screenIndex,
    scores: r.scores,
    focusAreaKey: r.focusAreaKey,
    focusNote: r.focusNote,
    extra: saved.extra || {},
  };
}

/** The screens, in order, for where the answers stand now. */
function screensFor(areas, st) {
  const focus = areas.find((a) => a.key === st.focusAreaKey) || null;
  return [
    ...areas.map((area) => ({ kind: 'rate', area })),
    { kind: 'best' },
    { kind: 'matters' },
    ...(focus && notLowerQuestion(focus, st.scores[focus.key]) ? [{ kind: 'notLower', area: focus }] : []),
    ...(focus ? [{ kind: 'lift', area: focus }] : []),
    { kind: 'energy' },
    { kind: 'first' },
    { kind: 'summary' },
  ];
}

function CheckIn({ userId, areas, checkins }) {
  const navigate = useNavigate();
  const todo = useToolTodo();
  const [st, setSt] = useState(() => startState(userId, areas));
  const [discardOpen, setDiscardOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [need, setNeed] = useState('');
  const moving = useRef(null);
  const phone = useIsPhone();

  const screens = screensFor(areas, st);
  const i = Math.min(st.screenIndex, screens.length - 1);
  const screen = screens[i];
  const last = screen.kind === 'summary';
  const extra = st.extra || {};
  const focus = areas.find((a) => a.key === st.focusAreaKey) || null;

  // A new screen opens at the top (the route does not change, so the portal's ScrollToTop does not fire).
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [i]);
  // Answers kept on this device from an earlier review go across once 071 is there (quietly).
  useLayoutEffect(() => { if (userId) moveLifeBalanceAnswers(userId).catch(() => {}); }, [userId]);

  // Every change is kept in this browser straight away.
  const update = (patch) => {
    setSt((now) => {
      const next = { ...now, ...(typeof patch === 'function' ? patch(now) : patch) };
      writeInProgress(userId, next);
      return next;
    });
  };
  const setExtra = (patch) => update((now) => ({ extra: { ...(now.extra || {}), ...patch } }));
  const go = (to) => { setNeed(''); update({ screenIndex: to }); };
  // One tap moves on after the answer has shown as chosen (rule 21).
  const tapOn = () => {
    clearTimeout(moving.current);
    moving.current = setTimeout(() => go(i + 1), ONE_TAP_MS);
  };

  const discard = () => {
    setDiscardOpen(false);
    clearInProgress(userId);
    navigate('/life-balance-review');
  };

  // The first step's Strategy is never pre-filled (B162): the person picks one of theirs, adds one in place, or None of
  // these, which files the step on its day outside the sprint; with no plan it is always filed on its day (B161).
  const stepTo = stepStrategy(extra.strategyId, todo.strategies);
  const strategyId = stepTo?.strategyId || null;
  const where = stepTo && !stepTo.own ? (todo.whereOptions.some((o) => o.value === extra.where) ? extra.where : todo.startWhere) : TODO_WHERE.none;

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    const res = await createCheckin({
      scores: st.scores,
      areas,
      notes: {},
      focusAreaKey: st.focusAreaKey,
      focusNote: (st.focusNote || '').slice(0, LB_TEXT_MAX),
      checkinDate: getAppDay(),
    });
    if (res.error) {
      setBusy(false);
      setError(res.error.code === 'network' ? SAVE_FAILED : res.error.message);
      return;
    }
    // Draft 6's other answers (071's tool_answers row; on this device until it's there).
    await saveLifeBalanceAnswers(userId, res.data.id, lifeBalanceAnswers(extra, res.data.id));
    // The first step as a to-do, where they chose (Action first, rule 2), with its time when one was picked (B298).
    const first = (extra.first || '').trim();
    const firstTime = extra.firstOn && extra.firstTime ? extra.firstTime : null;
    if (first && stepTo?.own) {
      await todo.add({ own: true, text: first.slice(0, 300), source: 'other_tool', sourceId: res.data.id, when: extra.firstOn || null, time: firstTime });
    } else if (first && where !== TODO_WHERE.none && strategyId) {
      await todo.add({ text: first.slice(0, 300), strategyId, where, source: 'other_tool', sourceId: res.data.id, when: extra.firstOn || null, time: firstTime });
    }
    clearInProgress(userId);
    // savedId: the one-pager tags this check-in "New" in its list.
    navigate('/life-balance-review/results', { state: { toast: 'Check-in saved. Here’s your wheel.', savedId: res.data.id } });
  };

  const close = () => {
    // Every tap is already kept on this device: × only goes back (rule 21).
    navigate('/life-balance-review', { state: { toast: LIFE_BALANCE_TOOL.closed } });
  };

  const next = () => {
    if (last) { finish(); return; }
    if (screen.kind === 'rate' && st.scores[screen.area.key] == null) { setNeed(RATE_NEEDED); return; }
    if (screen.kind === 'first' && !(extra.first || '').trim()) { setNeed(FIRST_NEEDED); return; }
    if (screen.kind === 'first' && todo.ready && todo.canAdd && !stepTo) { setNeed(STRATEGY_NEEDED); return; }
    go(i + 1);
  };
  const oneTap = screen.kind === 'rate' || screen.kind === 'best' || screen.kind === 'matters';
  const skippable = ['best', 'matters', 'notLower', 'lift', 'energy'].includes(screen.kind);
  const discardLink = (
    <div className="wol-discard">
      <MoreLink small bare onClick={() => setDiscardOpen(true)}>Discard this check-in</MoreLink>
    </div>
  );
  const needLine = need ? <p className="ds-error wol-need" role="alert">{need}</p> : null;
  const box = (label, value, onChange) => (
    <TextBox ariaLabel={label} maxLength={LB_TEXT_MAX} value={value || ''} onChange={(v) => { setNeed(''); onChange(v); }} />
  );

  let question;
  let body;
  if (screen.kind === 'rate') {
    const { area } = screen;
    const lastTime = lastScoreFor(checkins, area.key);
    question = rateQuestion(area);
    body = (
      <div className="wol-tool-step">
        <InlineChoice
          ariaLabel={question}
          form="boxes"
          options={LB_RATINGS}
          value={ratingValue(st.scores[area.key])}
          onChange={(v) => { setNeed(''); update((now) => ({ scores: { ...now.scores, [area.key]: v } })); }}
          onChoose={tapOn}
        />
        {/* Draft 6: last time's answer shown faintly, as its word (an older figure reads as its word too). */}
        {lastTime ? <p className="wol-note-line wol-last">{lastTimeLine(lastTime.score)}</p> : null}
        {needLine}
        {discardLink}
      </div>
    );
  } else if (screen.kind === 'best' || screen.kind === 'matters') {
    const best = screen.kind === 'best';
    question = best ? LB_QUESTIONS.best : LB_QUESTIONS.matters;
    const list = best ? areas : areasLowestFirst(areas, st.scores);
    body = (
      <div className="wol-tool-step">
        <Choice
          ariaLabel={question}
          form="rows"
          options={list.map((a) => ({ value: a.key, label: areaName(a), note: ratingWord(st.scores[a.key]) }))}
          value={best ? extra.best || null : st.focusAreaKey}
          onChange={(key) => (best ? setExtra({ best: key }) : update({ focusAreaKey: key }))}
          onChoose={tapOn}
        />
        {discardLink}
      </div>
    );
  } else if (screen.kind === 'notLower') {
    question = notLowerQuestion(screen.area, st.scores[screen.area.key]);
    body = <div className="wol-tool-step">{box(question, extra.whyNotLower, (whyNotLower) => setExtra({ whyNotLower }))}{discardLink}</div>;
  } else if (screen.kind === 'lift') {
    question = liftQuestion(screen.area);
    body = <div className="wol-tool-step">{box(question, st.focusNote, (focusNote) => update({ focusNote }))}{discardLink}</div>;
  } else if (screen.kind === 'energy') {
    question = LB_QUESTIONS.energy;
    body = (
      <div className="wol-tool-step day-stack">
        <TextBox label="What gives you energy?" maxLength={LB_TEXT_MAX} value={extra.gives || ''} onChange={(gives) => setExtra({ gives })} />
        <TextBox label="What drains it?" maxLength={LB_TEXT_MAX} value={extra.drains || ''} onChange={(drains) => setExtra({ drains })} />
        {discardLink}
      </div>
    );
  } else if (screen.kind === 'first') {
    question = LB_QUESTIONS.first;
    body = (
      <div className="wol-tool-step day-stack">
        {box(question, extra.first, (first) => setExtra({ first }))}
        {need === FIRST_NEEDED && needLine}
        {/* The one commit-day control (cycle 30, item 7; C28-COMMIT-DAY): Today, Tomorrow, Next Monday, Another day, then
            the optional Time in 15-minute picks (B298), as every other tool's commit. */}
        <div className="d6-when-row wol-when">
          <CommitDay label={WHEN_LABELS.day} today={getAppDay()} date={extra.firstOn || ''} onDate={(firstOn) => setExtra({ firstOn })} time={extra.firstTime || ''} onTime={(firstTime) => setExtra({ firstTime })} timeLabel={WHEN_LABELS.time} />
        </div>
        {todo.canAdd && (
          <>
            <Dropdown
              label={COMMIT_STRATEGY}
              options={strategyChoices(todo.strategies)}
              value={stepTo ? (stepTo.own ? NONE_OF_THESE : strategyId) : null}
              onChange={(v) => { setNeed(''); setExtra({ strategyId: v }); }}
            />
            {need === STRATEGY_NEEDED && needLine}
            <StrategyInPlace line={null} onAdd={todo.addStrategy} onAdded={(made) => { setNeed(''); setExtra({ strategyId: made.value }); }} />
            {stepTo && !stepTo.own && <TodoWhere options={todo.whereOptions} value={where} onChange={(to) => setExtra({ where: to })} />}
          </>
        )}
        {discardLink}
      </div>
    );
  } else {
    question = 'Your review';
    const before = newestCheckin(checkins);
    body = (
      <div className="wol-tool-step wol-summary">
        {/* The results keep the wheel (Stage E: a special picture under the graphs rule): this review beside last time's. */}
        <div className="wol-wheel wol-summary-wheel">
          <ChartTips>
          <WheelSectional
            areas={areas}
            series={[...(before ? [{ cls: 'start', scores: before.scores }] : []), { cls: 'now', scores: st.scores }]}
            size={phone ? 'phone' : 'desktop'}
            labels
            aria={before ? 'Your wheel, with last time’s as a fine line' : 'Your wheel'}
          />
          </ChartTips>
        </div>
        {before ? <p className="wol-note-line">The fine line in each slice is last time’s answer.</p> : null}
        <dl className="wol-summary-rows">
          <div>
            <dt>The area to lift</dt>
            <dd>{focus ? areaName(focus) : 'Not chosen'}</dd>
            {focus && st.focusNote?.trim() ? <dd className="wol-summary-sub">{st.focusNote.trim()}</dd> : null}
          </div>
          <div>
            <dt>Your first step</dt>
            <dd>{(extra.first || '').trim() || 'Not answered yet'}</dd>
            {/* Its day and time in a grey line under it (B297): "Fri 11 Dec, 15:00". */}
            {(extra.first || '').trim() && extra.firstOn ? (
              <dd className="wol-summary-when">{whenWords({ on: extra.firstOn, time: extra.firstTime || '' }, { clock: clockText })}</dd>
            ) : null}
          </div>
        </dl>
        {error ? <p className="ds-error wol-need" role="alert">{error}</p> : null}
        {discardLink}
      </div>
    );
  }

  // Focus mode (Polish 1, rule 21; NEXT.md 8 Dec 00:00, item 3): Back and the name at the top left, × at the top right,
  // the progress line, the question at 20px; a one-tap screen has no Next (Skip this step in the foot where it can be skipped).
  return (
    <div className="ui-root plan-builder-wait sf-page">
      <ToolFrame
        // Counted from the start (cycle 3, B18): the total never changes once the area to lift is chosen.
        step={lifeBalanceStep(screen, areas).step}
        steps={lifeBalanceStep(screen, areas).steps}
        name={LIFE_BALANCE_TOOL.name}
        toolName={LIFE_BALANCE_TOOL.name}
        question={question}
        onClose={close}
        onNext={oneTap ? undefined : next}
        nextLabel={last ? (busy ? 'Saving' : 'Save my review') : undefined}
        onBack={i > 0 ? () => go(i - 1) : undefined}
        // Skip only on a one-tap screen (no Next); a typed answer that can be left empty has Next alone, which moves on
        // (NEXT.md 8 Dec 00:00, item 3).
        onSkip={skippable && oneTap ? () => go(i + 1) : undefined}
        last={last}
        className="sf-tool wol-tool"
      >
        {body}
      </ToolFrame>
      <DiscardDialog
        isOpen={discardOpen}
        title="Discard this check-in?"
        message="Your answers so far will be lost."
        onKeep={() => setDiscardOpen(false)}
        onDiscard={discard}
      />
    </div>
  );
}
