import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Chevron, Loading, PageOpening, PdfDownload } from '../../components/design';
import { Card, Empty, Row, Rows } from '../../components/design/Blocks';
import { supabase } from '../../lib/supabase';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { dayKeyWords, dayOfInstant, deviceZone, todayIn } from '../../lib/time/index.js';
import { coachZoneOf } from '../../lib/coach/calendar';
import { loadWithReload } from '../../lib/loadWithReload';
import { draftFromData } from '../alignment/alignmentFlow';
import { Back, useCoachPortal } from './parts';
import { NEXT_STEP_LABEL, cleanNextStep, nextStepWhen } from '../../lib/guest/hcNextStep';
import { clockText } from '../../components/design/clockTimes';

// Saved results from the coach's standing tool links (NEXT.md 9 Dec 17:55, point 5; migrations 175 and 186): the rows on
// the Tools page and on a client's page (saved through a link made for them, or with their email), each opening the
// saved work at /coach/tools/saved/<id>. A Health Check opens as its results (the outside page's cards, read only) with
// its PDF; the other tools as their PDF. Work the person chose to keep to themselves (Only you, health-check.md rule 12)
// shows only that it was saved, never the answers.

/** "Tue 9 Dec" on the coach's own clock (time-zones rule 12). */
function useWhen() {
  const { settings } = useCoachPortal() || {};
  const zone = coachZoneOf(settings, deviceZone());
  const today = todayIn(zone);
  return (iso) => {
    const d = iso ? parseDbTimestamp(iso) : null;
    const key = d && !Number.isNaN(d.getTime()) ? dayOfInstant(d, zone) : null;
    return key ? dayKeyWords(key, { year: true, today }) : '';
  };
}

/** The saves, newest first: all of the coach's (null) or one client's. Answers null while loading. */
export function useToolSaves(clientId = null) {
  const [saves, setSaves] = useState(null);
  useEffect(() => {
    let live = true;
    const args = clientId ? { p_email: null, p_limit: 50, p_client: clientId } : { p_email: null, p_limit: 50 };
    supabase.rpc('coach_tool_saves', args).then(({ data, error }) => { if (live) setSaves(error || !Array.isArray(data) ? [] : data); });
    return () => { live = false; };
  }, [clientId]);
  return saves;
}

/**
 * One save's row words (NEXT.md 10 Dec 00:22 answer 6): the tool's name ("Strategic Alignment Health Check") as the name,
 * then the visitor's objective in plain words, who and the day under it. `objective` is the visitor's own words alone.
 */
export function savedRowWords(s, when = () => '') {
  const name = s.tool_label || 'Saved work';
  const objective = String(s.title || '').replace(/\s+/g, ' ').trim();
  const who = [s.client_name ? `For ${s.client_name}` : null, s.email, when(s.updated_at || s.created_at)].filter(Boolean).join(' · ');
  const sub = [objective, who].filter(Boolean).join(' · ');
  return { name, sub, objective, who };
}

export function ToolSavedRows({ saves }) {
  const navigate = useNavigate();
  const when = useWhen();
  return (
    <Rows>
      {saves.map((s) => {
        const w = savedRowWords(s, when);
        return (
          <Row
            key={s.id}
            name={w.name}
            sub={w.sub}
            value={<Chevron direction="right" />}
            label={`Open ${w.name}${w.objective ? `, ${w.objective}` : ''}`}
            data-save={s.tool}
            onClick={() => navigate(`/coach/tools/saved/${s.id}`)}
          />
        );
      })}
    </Rows>
  );
}

/** On a client's page: what they saved from the coach's links, only when there is something. */
export function ClientToolSaves({ clientId }) {
  const saves = useToolSaves(clientId);
  if (!saves || saves.length === 0) return null;
  return (
    <Card label="Saved from your links" className="cc-part cc-tools-saved" data-part="client-tool-saves">
      <ToolSavedRows saves={saves} />
    </Card>
  );
}

export default function ToolSaved() {
  const { id } = useParams();
  const { settings } = useCoachPortal() || {};
  const navigate = useNavigate();
  const when = useWhen();
  const [save, setSave] = useState(null); // row | 'gone'
  useEffect(() => {
    let live = true;
    supabase.rpc('coach_tool_save', { p_id: id }).then(({ data, error }) => { if (live) setSave(error || !data?.ok ? 'gone' : data); });
    return () => { live = false; };
  }, [id]);
  const draft = useMemo(() => (save && save !== 'gone' && save.tool === 'health-check' && save.form_data ? draftFromData(save.form_data) : null), [save]);
  const back = <Back to="Tools" onClick={() => navigate('/coach/tools')} />;

  if (!save) return <div className="cc-page"><div className="cc-col">{back}<Loading label="Loading saved work" /></div></div>;
  if (save === 'gone') {
    return (
      <div className="cc-page"><div className="cc-col">{back}
        <PageOpening title="Saved work" line="This has been deleted, or it isn’t one of yours." />
      </div></div>
    );
  }
  const w = savedRowWords(save, when);
  const step = cleanNextStep(save.form_data?.nextStep);
  const privateLine = save.shared === false ? 'They chose Only you, so their answers stay with them.' : null;
  const pdf = save.shared === false || !save.form_data ? null : (
    <PdfDownload
      variant="primary"
      label="Download the PDF"
      getDocument={async () => {
        const f = save.form_data;
        if (save.tool === 'health-check') {
          const { healthCheckPdf } = await loadWithReload(() => import('../../lib/pdf/docs/healthCheck'));
          return healthCheckPdf({ draft, completedAt: f.completedAt || save.updated_at, updatedAt: null, organisation: save.client_name || null });
        }
        if (save.tool === 'grow') {
          const [{ getUnstuckPdf }, { planFrom }, { newId }] = await Promise.all([import('../../lib/pdf/docs/getUnstuck'), import('../../lib/getUnstuck/model'), import('../../lib/syncQueue')]);
          return getUnstuckPdf({ plan: planFrom(f, newId), guest: true });
        }
        if (save.tool === 'give-feedback') {
          const [{ feedbackPdf }, { feedbackFrom }] = await Promise.all([import('../../lib/pdf/docs/feedback'), import('../../lib/feedback/model')]);
          return feedbackPdf({ feedback: feedbackFrom(f), guest: true });
        }
        const [{ prepareConversationPdf }, { prepFrom }, { newId }] = await Promise.all([import('../../lib/pdf/docs/prepareConversation'), import('../../lib/prepareConversation/model'), import('../../lib/syncQueue')]);
        return prepareConversationPdf({ plan: prepFrom(f, newId) });
      }}
    />
  );
  return (
    <div className="cc-page cc-tool-saved">
      <div className="cc-col">
        {back}
        {/* The tool's name as the title, the visitor's objective under it in plain text, never in Nekst capitals (NEXT.md 10
            Dec 00:22 answer 6); who and when in the small label above. */}
        <PageOpening label={w.who || undefined} title={w.name} line={privateLine || w.objective || undefined} action={pdf} />
        {draft && <HealthCheckSaved draft={draft} asOf={save.form_data?.completedAt || save.updated_at} />}
        {/* The Health Check's one small next step, kept with the results (NEXT.md 10 Dec 00:22 answer 6). */}
        {draft && step.text && (
          <Card label={NEXT_STEP_LABEL} data-part="saved-next-step">
            <Row name={step.text} sub={nextStepWhen(step, { dayWords: (k) => dayKeyWords(k, { year: true, today: todayIn(coachZoneOf(settings, deviceZone())) }), clock: clockText }) || undefined} />
          </Card>
        )}
        {!draft && !privateLine && save.tool !== 'health-check' && (
          <Card label="Saved">
            <Empty>Their answers are in the PDF.</Empty>
          </Card>
        )}
        {save.client_id && <div className="cc-acts"><Button variant="text" onClick={() => navigate(`/coach/clients/${save.client_id}`)}>Open their page</Button></div>}
      </div>
    </div>
  );
}

// The Health Check's results, read only (the outside page's cards; `theirs` takes the Edits away and speaks of "their").
function HealthCheckSaved({ draft, asOf }) {
  const [Results, setResults] = useState(null);
  const [sort, setSort] = useState('att');
  useEffect(() => {
    let live = true;
    Promise.all([loadWithReload(() => import('../healthCheck')), import('../../health-check/outside.css')]).then(([m]) => { if (live) setResults(() => m.HealthCheckResults); });
    return () => { live = false; };
  }, []);
  const day = (() => { const d = parseDbTimestamp(asOf); return d && !Number.isNaN(d.getTime()) ? d : new Date(); })();
  if (!Results) return <Loading label="Loading the results" />;
  return (
    <div className="hc-in hc-in--cards cc-tool-saved-hc">
      <Results draft={draft} asOf={day} theirs sort={sort} onSort={setSort} onLine={() => {}} onEdit={() => {}} onEditProject={() => {}} onExampleEdit={() => {}} />
    </div>
  );
}
