import { useContext, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import { EmptyState, Loading, ObjectiveNumbers, Section, LoadError, PageOpening } from '../../components/design';
import { usePlanVersions } from '../../lib/performance/hooks';
import { useCachedLoad } from '../../lib/pageCache';
import { loadEarlierVersion } from '../../lib/performance/api';
import { VERSION_KIND_LABEL, parseVersion, versionLabel, versionView } from '../../lib/performance';
import { dayAndTime } from './planDates';
import { earlierRows, earlierView } from '../../lib/performance/earlierPlan';
import { getLocalDateKey, parseDbTimestamp } from '../../lib/dateFormatter';
import { dayKeyWords } from '../../lib/time/index.js';
import './performance.css';
import { B1_LINES } from '../../content/pageLines/client';
import '../../pages/hubs/clientPage.css';

// One version of the Individual Performance Plan, read only (not mocked):
// what the plan said then, in the plan page's order and words. A version
// keeps the plan only, never figures or scores.
export default function PlanVersion({ earlier = false }) {
  const navigate = useNavigate();
  const { version: param, id } = useParams();
  const { user } = useContext(AuthContext);
  const plan = usePlanVersions(user?.id);
  // An earlier plan's version (fix list 5, ii; 084) is read on its own, whole, by its id (the person's own only).
  const one = useCachedLoad({ userId: earlier ? user?.id : null, name: `earlier-version:${id || ''}`, load: () => loadEarlierVersion(user?.id, id), deps: [id] });
  const { data, loading, error } = earlier ? { data: null, loading: one.loading, error: one.error } : plan;
  const wanted = earlier ? null : parseVersion(param);
  const row = earlier
    ? one.data || null
    : wanted && (data?.versions || []).find((v) => v.major === wanted.major && v.minor === wanted.minor);
  const view = useMemo(() => (row && !earlier ? versionView(row.snapshot) : null), [row, earlier]);
  const old = useMemo(() => (row && earlier ? earlierView(row.snapshot) : null), [row, earlier]);
  const back = () => navigate(earlier ? '/performance-plan/history#earlier' : '/performance-plan/history');
  if (earlier) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page cp-page ipp-page">
          <div className="plan-back-row cp-back"><BackLink onClick={back} label="Version history" /></div>
          <PageOpening
            label={row ? (earlierRows(plan.data?.earlier).find((v) => v.id === row.id)?.label || versionLabel(row)) : undefined}
            title="Earlier version"
            line={row ? `This earlier version was saved ${dayAndTime(row.created_at)}.` : B1_LINES.planVersion}
          />
          {loading && !row ? (
            <Loading label="Loading this version" className="ds-loading--page" />
          ) : error && !row ? (
            <div className="ipp-gap"><LoadError>This version didn’t load. Check your connection and try again.</LoadError></div>
          ) : !old ? (
            <div className="ipp-gap">
              <EmptyState question="That version isn’t in your plan’s history." action={{ label: 'See version history', onClick: back, variant: 'outline' }} />
            </div>
          ) : (
            <>
              {/* The old version's own note, kept by the conversion (the functionality tester). */}
              {/* The conversion's own note is the portal's words, a plain sentence; a note the person wrote keeps its quotes. */}
              {row.change_note && <p className="ipp-muted ipp-gap">{/^The plan as it stood when it moved to the Individual Performance Plan\.?$/.test(row.change_note) ? 'This is the plan as it stood when it moved to the Individual Performance Plan.' : `“${row.change_note}”`}</p>}
              <EarlierVersion view={old} />
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page cp-page ipp-page">
        <div className="plan-back-row cp-back"><BackLink onClick={back} label="Version history" /></div>
        <PageOpening
          title={row ? versionLabel(row) : 'Plan version'}
          line={row ? `This ${String(VERSION_KIND_LABEL[row.kind] || 'version').toLowerCase()} was saved ${dayAndTime(row.created_at)}.` : B1_LINES.planVersion}
        />
        {loading ? (
          <Loading label="Loading this version" className="ds-loading--page" />
        ) : error ? (
          <div className="ipp-gap"><LoadError>This version didn’t load. Check your connection and try again.</LoadError></div>
        ) : !view ? (
          <div className="ipp-gap">
            <EmptyState question="That version isn’t in your plan’s history." action={{ label: 'See version history', onClick: back, variant: 'outline' }} />
          </div>
        ) : (
          <>
            <section className="ds-mission-card" aria-labelledby="ipp-v-mission">
              <div className="ds-mission-card-head"><h2 id="ipp-v-mission" className="ds-mission-card-label">My Mission</h2></div>
              <p className="ds-mission-card-text">{view.mission || 'No Mission was written in this version.'}</p>
            </section>

            <Section title="Outcome Objectives" className="ipp-version-block">
              {view.objectives.length ? (
                <ul className="ipp-version-rows">
                  {view.objectives.map((o) => (
                    <li key={o.id}>
                      <span className="ipp-version-line">{[`Outcome Objective ${o.number}`, o.kindLabel, o.dateText].filter(Boolean).join(', ')}</span>
                      {o.name}
                      {o.target && <span className="ipp-version-line">{o.target}</span>}
                    </li>
                  ))}
                </ul>
              ) : <p className="ipp-muted">This version had no Outcome Objectives.</p>}
            </Section>

            <Section title="Strategies" className="ipp-version-block">
              {view.strategies.length ? (
                <ul className="ipp-version-rows">
                  {view.strategies.map((s) => (
                    <li key={s.id}>
                      {s.serves.length
                        ? <ObjectiveNumbers items={s.serves.map((n) => ({ number: n, name: view.objectives[n - 1]?.name }))} />
                        : <span className="ipp-version-line">{s.servesLine}</span>}
                      {s.name}
                      {s.habits.length > 0 && (
                        <ul className="ipp-version-habits" aria-label={`Habits for ${s.name}`}>
                          {s.habits.map((h) => (
                            <li key={h.id}>{h.name}<span className="ipp-version-line">{h.line}</span></li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <p className="ipp-muted">This version had no Strategies.</p>}
            </Section>
          </>
        )}
      </div>
    </div>
  );
}

// One earlier plan's version (fix list 5, ii): its Mission, its Strategies with their actions as they stood, and the
// reviews of this version, read only, in the version page's own parts.
export function EarlierVersion({ view }) {
  const strategies = (list, reviewed) => (
    <ul className="ipp-version-rows">
      {list.map((s) => (
        <li key={s.key}>
          {s.name}
          {s.description && <span className="ipp-version-line">{s.description}</span>}
          {s.actions.length > 0 && (
            <ul className="ipp-version-habits" aria-label={`${reviewed ? 'Reviewed actions' : 'Actions'} for ${s.name}`}>
              {s.actions.map((a, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <li key={i}>{a.name}{a.line && <span className="ipp-version-line">{a.line}</span>}{a.note && <span className="ipp-version-line ipp-version-note">{`“${a.note}”`}</span>}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <Section title="My Mission" className="ipp-version-block">
        <p className="ipp-version-mission">{view.mission || 'No Mission was written in this version.'}</p>
      </Section>
      <Section title="Strategies" className="ipp-version-block">
        {view.strategies.length ? strategies(view.strategies, false) : <p className="ipp-muted">This version had no Strategies.</p>}
      </Section>
      {view.reviews.map((r) => (
        <Section key={r.key} title={r.at ? `Reviewed ${dayKeyWords(getLocalDateKey(parseDbTimestamp(r.at)), { year: true, today: getLocalDateKey(new Date()) })}` : 'Review'} className="ipp-version-block">
          {r.draft && <p className="ipp-muted">This review was saved as a draft and not finished.</p>}
          {r.strategies.length ? strategies(r.strategies, true) : <p className="ipp-muted">This review has no answers.</p>}
        </Section>
      ))}
    </>
  );
}
