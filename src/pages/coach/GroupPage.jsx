import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { idFromAddress } from '../../lib/coach/address';
import { Button, InlineChoice, MultiChoice, PageHeader, SlidePanel, Stat, StatGroup, TextField, useToast } from '../../components/design';
import { memberChoices, membersToAdd, MEMBER_WORDS, NEW_MEMBER } from '../../lib/coach/groupMembers';
import { AddLink, Card, Empty, PageOpening } from '../../components/design/Blocks';
import { PEOPLE } from '../../content/pageLines/coach';
import './people.css';
import { newId, removeRow, rowsOf, saveRow, saveRows } from '../../lib/coach/store';
import { firstName, possessive, sessionsLeft } from '../../lib/coach/model';
import { lengthPlace, nextSession, whenWords, withSessions } from '../../lib/coach/day';
import { Back, Line, TextLink, useCoachPortal } from './parts';
import { AddSessionPanel, SessionRows } from './sessionParts';
import { currentEngagement } from './clientData';
import { draftFrom, EngagementPanel } from './ClientPage';
import { countWords } from '../../lib/coach/numbers';

// A group (M11): its members, each with what they count against (their own
// engagement or the group's), the next group session, sessions left, and
// its sessions, each written up once with one recap to everyone.
const COUNTS = [{ value: 'group', label: 'The group’s engagement' }, { value: 'own', label: 'Their own engagement' }];

export default function GroupPage() {
  const id = idFromAddress(useParams().id); // any case in the address (tidy follow-up 4)
  const navigate = useNavigate();
  const toast = useToast();
  const { userId, state, groups, clients, pickClients, organisations, sessions: allSessions, sessionPeople, sessionsOlder, todayKey, now } = useCoachPortal();
  const group = groups.find((g) => g.id === id) || null;
  const [adding, setAdding] = useState(false);
  // B115 (cycle 7): Add member opens on the clients, searched as letters are typed, several ticked at once, with
  // "Someone new" as the last row (HubSpot adds several from a searchable list).
  const [f, setF] = useState({ picked: [], q: '', name: '', email: '', counts: 'group' });
  const [problem, setProblem] = useState(null);
  const [engDraft, setEngDraft] = useState(null);
  const [addingSession, setAddingSession] = useState(false);
  useEffect(() => { if (adding) { setF({ picked: [], q: '', name: '', email: '', counts: 'group' }); setProblem(null); } }, [adding]);
  // B261 (cycle 26): a group of the practice that isn't this coach's says whose it is ("This group is Alex's."), never
  // that it has gone (164's coach_group_owner_name; null for a group that truly isn't there).
  const [whose, setWhose] = useState(null);
  useEffect(() => {
    if (group || !id) { setWhose(null); return undefined; }
    let live = true;
    supabase.rpc('coach_group_owner_name', { p_group: id }).then(({ data, error }) => { if (live && !error && typeof data === 'string' && data.trim()) setWhose(data.trim()); }, () => {});
    return () => { live = false; };
  }, [group, id]);
  if (!group) {
    return <div className="cc-page"><div className="cc-col"><Back onClick={() => navigate('/coach/clients?tab=groups')} /><PageHeader title="Group" /><p className="cc-quiet">{whose ? `This group is ${possessive(whose)}.` : 'This group isn’t here any more.'}</p></div></div>;
  }
  const members = rowsOf(state, 'coach_group_members').filter((m) => m.group_id === group.id).sort((a, b) => a.name.localeCompare(b.name));
  const engagement = currentEngagement(rowsOf(state, 'engagements'), { groupId: group.id });
  // Sessions left follows each recorded session (day.js's withSessions).
  const sessions = sessionsLeft(withSessions(engagement, allSessions, sessionPeople, sessionsOlder), rowsOf(state, 'engagement_packs'));
  const mySessions = allSessions.filter((x) => x.group_id === group.id);
  const next = nextSession(mySessions, () => true, now);
  const org = organisations.find((o) => o.id === group.organisation_id);
  const done = async (work, message, onUndo) => {
    try { const status = await work(); toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true }); return true; } catch (error) { toast.error(error?.message || 'That didn’t save. Check your connection and try again.'); return false; }
  };
  const free = (pickClients || clients).filter((p) => p.status !== 'past' && !members.some((m) => m.profile_id === p.id));
  const add = async () => {
    // B374 (cycle 31): with no group engagement there is nothing to count against, so clients count against their own.
    const made = membersToAdd({ picked: f.picked, name: f.name, email: f.email, counts: engagement ? f.counts : 'own', clients, members, groupId: group.id, newId });
    if (made.problem) { setProblem(made.problem); return; }
    const pairs = made.rows.map((row) => ['coach_group_members', row]);
    const message = made.rows.length === 1 ? 'Member added' : `${made.rows.length} members added`;
    if (await done(() => saveRows(userId, pairs), message, async () => { for (const row of made.rows) await removeRow(userId, 'coach_group_members', row.id); })) setAdding(false);
  };
  const choices = memberChoices(free, f.q, f.picked);
  const someoneNew = f.picked.includes(NEW_MEMBER);
  const pickedClients = f.picked.filter((v) => v !== NEW_MEMBER).length;
  return (
    <div className="cc-page">
      <div className="cc-col cc-people">
        <Back onClick={() => navigate('/coach/clients?tab=groups')} />
        <PageOpening label={[org?.name, countWords(members.length, 'person', 'people')].filter(Boolean).join(', ')} title={group.name} line={PEOPLE.groupLine} />
        <Card label="Next group session">
          {next ? (
            <div className="cc-ses-next">
              <span><b>{whenWords(next.starts_at, todayKey)}</b><small>{lengthPlace(next)}</small></span>
              <TextLink aria-label="Open the next group session" onClick={() => navigate(`/coach/sessions/${next.id}`)}>Open</TextLink>
            </div>
          ) : (
            <p className="cc-quiet cc-ses-none"><span>No session is booked.</span><TextLink onClick={() => navigate('/coach/calendar/book', { state: { groupId: group.id } })}>Book a call</TextLink><TextLink onClick={() => setAddingSession(true)}>Add session</TextLink></p>
          )}
        </Card>
        {sessions && <StatGroup className="cc-stats"><Stat label="Group sessions left" value={`${sessions.left} of ${sessions.total}`} bar={sessions.total ? sessions.left / sessions.total : 0} /></StatGroup>}
        <div className="cc-acts">
          <TextLink onClick={() => setEngDraft(draftFrom(engagement))}>{engagement ? 'Edit the group’s engagement' : 'Add the group’s engagement'}</TextLink>
        </div>
        <Card label="Members" add={<AddLink label="Add a member" onClick={() => setAdding(true)} />}>
          {members.length === 0 && <Empty>The people in this group will appear here once you add them.</Empty>}
          <div className="ds-rows-list">
          {members.map((m) => {
            const own = m.counts_against === 'own';
            const first = firstName(m.name);
            return (
              <Line
                key={m.id}
                title={m.profile_id ? <a href={`/coach/clients/${m.profile_id}`} className="cc-past-name" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); navigate(`/coach/clients/${m.profile_id}`); }}>{m.name}</a> : m.name}
                // B260 (cycle 26), B374 (cycle 31): with no group engagement there is nothing to choose between, so no line
                // and no "Use their own": every member counts against their own (sessionPeopleRows).
                small={!engagement ? null : own ? `Counts against ${possessive(first)} own engagement` : 'Counts against the group’s engagement'}
              >
                <span className="cc-line-actions">
                  {m.profile_id && engagement && <TextLink aria-label={`Count ${m.name} against ${own ? 'the group’s engagement' : 'their own engagement'}`} onClick={() => done(() => saveRow(userId, 'coach_group_members', { ...m, counts_against: own ? 'group' : 'own' }), 'Saved', () => saveRow(userId, 'coach_group_members', m))}>{own ? 'Use the group’s' : 'Use their own'}</TextLink>}
                  <TextLink aria-label={`Remove ${m.name} from the group`} onClick={() => done(() => removeRow(userId, 'coach_group_members', m.id).then(() => 'saved'), 'Deleted', () => saveRow(userId, 'coach_group_members', m))}>Remove</TextLink>
                </span>
              </Line>
            );
          })}
          </div>
        </Card>
        <Card label="Sessions and summaries" add={<AddLink label="Add a session" onClick={() => setAddingSession(true)} />}>
          {mySessions.length === 0 && <Empty>The group’s coaching sessions and their summaries will appear here.</Empty>}
          <SessionRows sessions={mySessions} people={members.length} label="Group sessions" />
        </Card>
        <div className="cc-acts">
          <TextLink onClick={() => done(async () => { for (const m of members) await removeRow(userId, 'coach_group_members', m.id); await removeRow(userId, 'coach_groups', group.id); return 'saved'; }, 'Deleted', async () => { await saveRow(userId, 'coach_groups', group); for (const m of members) await saveRow(userId, 'coach_group_members', m); }).then((ok) => { if (ok) navigate('/coach/clients?tab=groups'); })}>Delete this group</TextLink>
        </div>
      </div>
      <SlidePanel draftKey={`group-member:${id}`} open={adding} onClose={() => setAdding(false)} title="Add members" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={add}>{MEMBER_WORDS.button(f.picked.length)}</Button></div>}>
        {free.length > 0 && <div className="cc-field"><TextField label={MEMBER_WORDS.search} value={f.q} autoComplete="off" placeholder={MEMBER_WORDS.searchHint} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>}
        <div className="cc-field" data-member-choices>
          <MultiChoice ariaLabel={MEMBER_WORDS.who} options={choices} values={f.picked} onChange={(v) => { setF({ ...f, picked: v }); setProblem(null); }} />
          {free.length > 0 && choices.length === 1 && <p className="cc-quiet" role="status">{MEMBER_WORDS.noMatch(f.q)}</p>}
        </div>
        {someoneNew && (
          <>
            <div className="cc-field"><TextField label="Their name" value={f.name} maxLength={120} autoComplete="off" onChange={(e) => { setF({ ...f, name: e.target.value }); setProblem(null); }} /></div>
            <div className="cc-field"><TextField label="Their email" type="email" value={f.email} autoComplete="off" onChange={(e) => { setF({ ...f, email: e.target.value }); setProblem(null); }} /></div>
          </>
        )}
        {pickedClients > 0 && engagement && <div className="cc-field"><InlineChoice label="A group session counts against" options={COUNTS} value={f.counts} onChange={(v) => setF({ ...f, counts: v })} /></div>}
        {problem && <p className="cc-problem" role="alert">{problem}</p>}
      </SlidePanel>
      <EngagementPanel draft={engDraft} setDraft={setEngDraft} group={group} />
      <AddSessionPanel open={addingSession} onClose={() => setAddingSession(false)} group={group} engagement={engagement} />
    </div>
  );
}
