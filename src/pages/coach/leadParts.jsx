import { wonFromQuoteToast } from '../../lib/coach/leadQuote';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { contactFromWho, splitPerson, withTitle } from '../../lib/coach/leadWho';
import { Sheet, useIsPhone, useToast } from '../../components/design';
import { coachState, forgetRows, keyOf, loadCoach, newId, noteRows, removeRow, rowsOf, saveRow, saveRows } from '../../lib/coach/store';
import { supabase } from '../../lib/supabase';
import { leadStagesStart, leadUnsettle } from '../../lib/coach/crmData';
import { fieldFromTyped, fieldValue } from '../../lib/coach/model';
import {
  alreadyRan, automationsSaid, claimed, stagesInOrder, coldPlan, crmProblem, discoveryPatch, firstStage, LEAD_ADDED, CONTACT_ADDED, leadDeletePlan, LEAD_GOES_WITH, LEAD_LINKED, leadDetailsPatch, leadEvent, leadNote, logCall, moneyFromTyped,
  checkInTodoOf, wonAgreementAction, isRefusal, NEEDS_AMOUNT, newLead, nextStepTodo, openLeads, referrerOf, runAutomations, stageEvent, stageMove, stageOf, startStages, warmPlan, withFirstStage, withNextStep, wonEvent, wonPlan,
} from '../../lib/coach/crm';
import { networkPageOf, removeNetworkPerson, saveNetworkPerson } from '../../lib/coach/networkData';
import { searchQuery } from '../../lib/coach/network';
import { useCoachPortal } from './parts';

// What the Leads pages share (Phase 6a run 4): the leads as the pages read
// them, the pipeline's starting stages, and every action on a lead, each
// saved device first with Undo for 10 seconds. The rules and the words are
// crm.js's; nothing here works one out. Automations run from here after
// something the coach does (a stage move, Won): each run is claimed first,
// so nothing runs twice, and an automation only ever adds a to-do or moves
// a stage.

export const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
/** The three dots of a row's More menu. */
export const MORE = <svg className="cc-lead-dots" viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1.1" /><circle cx="8" cy="8" r="1.1" /><circle cx="13" cy="8" r="1.1" /></svg>;

/** The leads as the pages read them: the stages, the open leads (each with a stage), and what sorting and filtering need. */
export function useLeadData() {
  const { state, leads, leadStages, leadEvents, leadFields, tags, todayKey } = useCoachPortal();
  return useMemo(() => {
    const all = leads.filter((l) => !l.merged_into);
    const values = rowsOf(state, 'coach_field_values');
    const tagLinks = rowsOf(state, 'coach_tag_links').filter((l) => l.item_kind === 'lead');
    const byId = new Map(leadFields.map((f) => [f.id, f]));
    const valueOf = (lead, fieldId) => (byId.has(fieldId) ? fieldValue(byId.get(fieldId), values, lead.id) : null);
    const tagIds = (lead) => tagLinks.filter((l) => l.item_id === lead.id).map((l) => l.tag_id);
    return {
      stages: leadStages, all, values, tagLinks,
      open: openLeads(all).map((l) => withFirstStage(l, leadStages)),
      ctx: { stages: leadStages, events: leadEvents, todayKey, fieldValue: valueOf, tagIds },
      tagNames: (lead) => tagIds(lead).map((id) => tags.find((t) => t.id === id)?.name).filter(Boolean),
    };
  }, [state, leads, leadStages, leadEvents, leadFields, tags, todayKey]);
}

/** The pipeline's five starting stages, made once: by the database when 052 is there, on the device before. */
export function useStartStages() {
  const { userId, coach, isOwner, leadStages } = useCoachPortal();
  const asked = useRef(false);
  const none = leadStages.length === 0;
  useEffect(() => {
    if (!isOwner || !none || asked.current) return;
    asked.current = true;
    (async () => {
      try {
        const made = await leadStagesStart(userId);
        // Before 052: the same five on the device, unless another tab made them a moment ago.
        if (made === null && rowsOf(coachState(userId), 'coach_lead_stages').filter((s) => s.coach_id === coach.id).length === 0) {
          await saveRows(userId, startStages(coach.id, newId).map((s) => ['coach_lead_stages', s]));
        }
      } catch { asked.current = false; /* it is asked again the next time Leads opens */ }
    })();
  }, [isOwner, none, userId, coach.id]);
}

/** Every action on a lead. Each resolves true when it saved, false when it didn't (a calm line has then been shown), or `{ error }` to show in its panel. */
export function useLeadActions() {
  const { userId, coach, isOwner, leadStages: stages, automations, clients, organisations, todayKey } = useCoachPortal();
  const toast = useToast();
  const navigate = useNavigate();
  /** Who referred a lead, when that is someone in the owner's Network (the one person with that name), or null. Never stops a save. */
  const referrerIn = async (name) => {
    if (!isOwner || !String(name || '').trim()) return null;
    try { return referrerOf((await networkPageOf(userId, searchQuery(name, todayKey)))?.rows, name); } catch { return null; }
  };
  const busy = useRef(false);
  const stamp = () => ({ nowIso: new Date().toISOString(), todayKey });
  const leadsNow = () => rowsOf(coachState(userId), 'coach_leads').filter((l) => l.coach_id === coach.id);
  const problem = (error) => toast.error(crmProblem(error));

  /** Runs one event through the automations; resolves what ran and how to take it back. */
  const runFor = async (event) => {
    const made = { runs: [], todos: [], events: [], leads: [] };
    let done = { ran: 0, todos: 0, moves: 0 };
    try {
      done = await runAutomations(event, { automations, leads: leadsNow(), stages, coachId: coach.id, newId, ...stamp(), leadsNow }, {
        claim: async (run) => {
          if (alreadyRan(rowsOf(coachState(userId), 'coach_automation_runs'), run)) return false;
          try { await saveRow(userId, 'coach_automation_runs', run); made.runs.push(run.id); return true; } catch (e) {
            if (claimed(e)) throw e;
            forgetRows(userId, [['coach_automation_runs', run.id]]); // another tab or device ran it first
            return false;
          }
        },
        addTodo: async (todo) => { await saveRow(userId, 'coach_todos', todo); made.todos.push(todo.id); },
        move: async ({ lead, event: line }) => { await saveRows(userId, [['coach_leads', lead], ['coach_lead_events', line]]); made.events.push(line.id); },
      });
    } catch { /* what ran, ran: the coach's own change is already saved */ }
    return {
      done,
      undo: async () => {
        for (const id of made.todos) await removeRow(userId, 'coach_todos', id).catch(() => {});
        for (const id of made.events) await removeRow(userId, 'coach_lead_events', id).catch(() => {});
        for (const id of made.runs) await removeRow(userId, 'coach_automation_runs', id).catch(() => {});
      },
    };
  };

  /** Saves rows, runs what follows, and says so with Undo. One at a time. */
  // `first`: asked before anything is undone (Won and Cold: only while the lead is still as this tab set it); when it
  // refuses, nothing is undone and the page says why.
  const act = async ({ pairs, message, undo, event = null, first = null, action = null }) => {
    if (busy.current) return false;
    busy.current = true;
    try {
      const status = await saveRows(userId, pairs);
      const auto = event ? await runFor(event) : null;
      toast.saved({
        message: status === 'queued' ? 'Will sync' : [message, auto ? automationsSaid(auto.done) : ''].filter(Boolean).join(' '), long: true,
        onUndo: async () => { try { if (first) await first(); if (auto) await auto.undo(); await undo(); } catch (e) { problem(e); } },
        action,
      });
      return true;
    } catch (e) {
      problem(e);
      // Refused by the database (a stage removed in another tab, a lead merged away): the device lets go of what it kept
      // and reads the database's copy again, so the lead shows where it really is, never in a stage that has gone.
      if (isRefusal(e)) { forgetRows(userId, pairs.map(([table, row]) => [table, keyOf(table, row)])); loadCoach(userId).catch(() => {}); }
      return false;
    } finally { busy.current = false; }
  };
  const drop = (table, id) => removeRow(userId, table, id).catch(() => {});

  const won = (lead) => {
    const email = String(lead.email || '').toLowerCase();
    // B44: the record that carried the lead's quote becomes the client, with its agreement already there.
    const quoteRecord = lead.quote_profile_id ? clients.find((c) => c.id === lead.quote_profile_id) || null : null;
    const existing = quoteRecord || (email ? clients.find((c) => String(c.email || '').toLowerCase() === email) || null : null);
    const made = wonPlan(lead, { stages, profileId: newId(), eventId: newId(), dealId: newId(), ...stamp(), existingProfile: existing });
    if (made.error) { toast.show(made.error); return Promise.resolve(false); }
    const plan = quoteRecord ? { ...made, toast: wonFromQuoteToast(lead) } : made;
    // The agreement draft is a stub for Finances (6b): it rides on the Won line, and on the organisation's deals when there is one.
    const line = { ...plan.event, data: { ...plan.event.data, agreement_draft: plan.agreementDraft } };
    return act({
      pairs: [...(plan.profile ? [['client_profiles', { ...plan.profile, created_by: userId }]] : []), ['coach_leads', plan.lead], ['coach_lead_events', line], ...(plan.deal ? [['organisation_deals', plan.deal]] : [])],
      message: plan.toast, event: wonEvent(plan.lead), first: () => leadUnsettle(userId, plan.lead, 'won'),
      // B230: the next step after Won, beside Undo (none when the quote's agreement is there already, B44).
      action: quoteRecord ? null : { label: wonAgreementAction(plan.profile || existing || lead), onPress: () => navigate(`/coach/agreements/new?for=client:${made.clientId}`) },
      undo: async () => {
        await saveRow(userId, 'coach_leads', lead);
        await drop('coach_lead_events', line.id);
        if (plan.deal) await drop('organisation_deals', plan.deal.id);
        if (plan.profile) await drop('client_profiles', plan.profile.id);
      },
    });
  };

  const moveStage = (lead, toStage) => {
    if (!lead || !toStage || lead.stage_id === toStage.id) return Promise.resolve(false);
    if (toStage.is_won) return won(lead);
    const plan = stageMove(lead, toStage, { id: newId(), ...stamp(), stages });
    return act({
      pairs: [['coach_leads', plan.lead], ['coach_lead_events', plan.event]], message: plan.toast, event: stageEvent(plan.lead, toStage.id, plan.event.id),
      undo: async () => { await saveRow(userId, 'coach_leads', lead); await drop('coach_lead_events', plan.event.id); },
    });
  };

  /** A lead saved with something changed on it (a next step typed over, a value), with Undo. */
  const saveLead = (before, after, message = 'Saved') => act({ pairs: [['coach_leads', after]], message, undo: () => saveRow(userId, 'coach_leads', before) });

  /** A lead deleted from its page's More (12:40 item 4), with its timeline; Undo puts both back. */
  // Cycle 8 (19:24 §4, h3): Undo puts everything back, its to-dos' link, deals, bookings and automation runs included
  // (crm.js's leadDeletePlan).
  const remove = async (lead) => {
    if (busy.current) return false;
    busy.current = true;
    const here = coachState(userId);
    // The device may not hold everything yet (the timeline and older to-dos are read later): what the database has
    // pointing at the lead is read too, so Undo has every row to put back.
    const fromDb = new Map();
    await Promise.all([...LEAD_GOES_WITH, ...LEAD_LINKED, 'coach_bookings'].map((t) => Promise.resolve(supabase.from(t).select('*').eq('lead_id', lead.id))
      .then(({ data }) => { if (Array.isArray(data)) fromDb.set(t, data); }, () => {})));
    const rowsFor = (t) => {
      const mine = rowsOf(here, t);
      const extra = (fromDb.get(t) || []).filter((r) => !mine.some((m) => m.id === r.id));
      return [...mine, ...extra];
    };
    const plan = leadDeletePlan(lead, rowsFor);
    try {
      await removeRow(userId, 'coach_leads', lead.id);
      forgetRows(userId, plan.forget.map(([t, r]) => [t, keyOf(t, r)]));
      if (plan.unlinked.length) noteRows(userId, plan.unlinked);
      toast.saved({
        message: 'Deleted', long: true,
        onUndo: async () => {
          try {
            await saveRows(userId, plan.restore);
            for (const pair of plan.runs) await saveRows(userId, [pair]).catch(() => {});
            if (plan.bookings.length) await supabase.rpc('coach_lead_relink', { p_lead: lead.id, p_bookings: plan.bookings }).then(() => loadCoach(userId).catch(() => {}), () => {});
          } catch (e) { problem(e); }
        },
      });
      return true;
    } catch (e) { problem(e); return false; } finally { busy.current = false; }
  };

  return {
    won, moveStage, saveLead, remove,
    /** The title typed over in place (12:40 item 2): Enter or away saves, with Undo. Empty is refused, said calmly. */
    title: (lead, typed) => {
      const t = String(typed || '').replace(/\s+/g, ' ').trim();
      if (!t) { toast.show('Type a name to carry on.'); return false; }
      saveLead(lead, withTitle(lead, t));
      return true;
    },
    /** The lead's person typed over in place (138): "Jane Okafor" is first and last; blank takes the person away. */
    person: (lead, typed) => { saveLead(lead, { ...lead, ...splitPerson(typed) }); return true; },
    /** The lead's organisation picked in place: one of the owner's, a new one made now, or the words alone (an associate's). */
    organisation: async (lead, pick, organisations = []) => {
      if (pick?.id) { const o = organisations.find((x) => x.id === pick.id); return saveLead(lead, { ...lead, organisation_id: pick.id, organisation: o?.name || lead.organisation || null }); }
      const name = String(pick?.newName || pick?.ask || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (!name) return saveLead(lead, { ...lead, organisation_id: null, organisation: null });
      if (pick?.newName && isOwner) {
        const same = organisations.find((o) => o.name.toLowerCase() === name.toLowerCase());
        const row = same || { id: newId(), name, created_by: userId };
        if (!same) { try { await saveRow(userId, 'organisations', row); } catch (e) { problem(e); return false; } }
        return saveLead(lead, { ...lead, organisation_id: row.id, organisation: name });
      }
      return saveLead(lead, { ...lead, organisation_id: null, organisation: name });
    },
    /** The stage beside the lead's own in pipeline order, for the stage bar's arrow keys. */
    openStages: () => stagesInOrder(stages).filter((st) => !st.is_won),
    /** One calm line, said as the page's other messages are. */
    say: (line) => toast.show(line),
    /** A next step typed over in the table (blank clears it and its day). */
    nextStep: (lead, typed) => saveLead(lead, withNextStep(lead, typed)),
    /** The lead's own value typed over: "£13,500", "13.5k", or blank for none. */
    value: (lead, typed) => {
      const amount = moneyFromTyped(typed);
      if (amount === undefined) { toast.show(NEEDS_AMOUNT); return false; }
      saveLead(lead, { ...lead, value: amount });
      return true;
    },
    /** One of the coach's own fields typed over (049's coach_field_values, as on Clients). */
    field: (lead, f, typed, values) => {
      const row = fieldFromTyped(f, typed);
      if (row === undefined) { toast.show(f.kind === 'number' ? 'Type a number to carry on.' : f.kind === 'date' ? 'Choose a day to carry on.' : 'Choose one from the list to carry on.'); return false; }
      const key = { field_id: f.id, item_id: lead.id };
      const before = values.find((v) => v.field_id === f.id && v.item_id === lead.id) || null;
      const k = keyOf('coach_field_values', key);
      (row === null ? removeRow(userId, 'coach_field_values', k).then(() => 'saved') : saveRow(userId, 'coach_field_values', { ...key, coach_id: coach.id, value_text: null, value_number: null, value_date: null, ...row }))
        .then((status) => toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved', long: true, onUndo: () => (before ? saveRow(userId, 'coach_field_values', before) : removeRow(userId, 'coach_field_values', k)).catch(problem) }))
        .catch(problem);
      return true;
    },
    /** What you learned, edited from "Where Amy is". */
    discovery: (lead, typed) => saveLead(lead, { ...lead, ...discoveryPatch(typed) }),
    /** Add lead. Resolves the new lead's id, or `{ error, at }`. */
    add: async (typed) => {
      const id = newId();
      const made = newLead({ id, coachId: coach.id, stages, name: typed.name, email: typed.email, organisation: typed.organisation, source: typed.source, referredBy: typed.referredBy, extra: typed.extra || {} });
      if (made.error) return { error: made.error, at: made.error.includes('email') ? 'email' : 'name' };
      // 12:40 item 3: "Add “…” as an organisation" makes the owner's organisation now (an associate keeps the words).
      let madeOrg = null;
      if (typed.newOrganisation && isOwner && !organisations.some((o) => o.name.toLowerCase() === String(typed.newOrganisation).toLowerCase())) {
        madeOrg = { id: newId(), name: String(typed.newOrganisation).slice(0, 120), created_by: userId };
        try { await saveRow(userId, 'organisations', madeOrg); } catch (e) { problem(e); return false; }
      }
      const org = madeOrg || (made.lead.organisation_id ? organisations.find((o) => o.id === made.lead.organisation_id) || null : null)
        || (made.lead.organisation ? organisations.find((o) => o.name.toLowerCase() === made.lead.organisation.toLowerCase()) || null : null);
      // Cycle 8 (19:24 §4, h3; Pipedrive): a person added in "Who?" is added to Contacts too (one list), and the lead
      // points at them; Undo takes both away. The owner's alone (an associate has no Contacts).
      const contact = isOwner && typed.newPerson && !made.lead.network_person_id
        ? contactFromWho({ id: newId(), coachId: coach.id, ...typed.newPerson, email: made.lead.email || '', organisation: org?.name || made.lead.organisation || '', organisationId: org?.id || null, todayKey: stamp().todayKey })
        : null;
      if (contact) { try { await saveNetworkPerson(userId, contact); } catch (e) { problem(e); return false; } }
      const lead = { ...made.lead, organisation_id: org?.id ?? null, ...(contact ? { network_person_id: contact.id } : {}), referred_by_person: made.lead.referred_by ? await referrerIn(made.lead.referred_by) : null };
      const line = lead.referred_by ? leadEvent({ id: newId(), lead, kind: 'referred', ...stamp(), title: `Referred by ${lead.referred_by}`, data: { by: lead.referred_by } }) : null;
      const ok = await act({
        pairs: [['coach_leads', lead], ...(line ? [['coach_lead_events', line]] : [])], message: contact ? `${LEAD_ADDED(firstStage(stages))} ${CONTACT_ADDED(contact.name)}` : LEAD_ADDED(firstStage(stages)),
        undo: async () => { if (line) await drop('coach_lead_events', line.id); await drop('coach_leads', id); if (contact) await removeNetworkPerson(userId, contact.id).catch(() => {}); },
      });
      if (!ok && contact) await removeNetworkPerson(userId, contact.id).catch(() => {});
      return ok ? id : false;
    },
    /** Edit details. Resolves true, false, or `{ error, at }`. */
    details: async (lead, typed) => {
      const patch = leadDetailsPatch(lead, typed, { organisations });
      if (patch.error) return patch;
      // Cycle 8 (14:22 §3): an organisation picked (or added from the pick) is linked by its id, never by its words.
      if (typed.organisationId && patch.lead.organisation) patch.lead = { ...patch.lead, organisation_id: typed.organisationId };
      if (patch.lead.referred_by && !patch.lead.referred_by_person) patch.lead = { ...patch.lead, referred_by_person: await referrerIn(patch.lead.referred_by) };
      const to = patch.toStageId ? stageOf(stages, patch.toStageId) : null;
      if (to?.is_won) {
        // Won makes a client: the details are saved first, then Won runs as it does from anywhere else.
        try { await saveRow(userId, 'coach_leads', patch.lead); } catch (e) { problem(e); return false; }
        return won(patch.lead);
      }
      const move = to ? stageMove(patch.lead, to, { id: newId(), ...stamp(), stages }) : null;
      // B177 (cycle 25): the next step with a day is its to-do (To-dos, Today, and the Calendar with a time), kept in step.
      const todosNow = rowsOf(coachState(userId), 'coach_todos');
      const step = nextStepTodo(lead, patch.lead, todosNow, { id: newId() });
      const stepBefore = step.save ? todosNow.find((x) => x.id === step.save.id) || null : step.remove ? todosNow.find((x) => x.id === step.remove) || null : null;
      if (step.remove) { try { await removeRow(userId, 'coach_todos', step.remove); } catch (e) { problem(e); return false; } }
      return act({
        pairs: [...(move ? [['coach_leads', move.lead], ['coach_lead_events', move.event]] : [['coach_leads', patch.lead]]), ...(step.save ? [['coach_todos', step.save]] : [])],
        message: step.save && step.save.planned_on && !stepBefore ? 'Saved. The next step is on your to-dos.' : 'Saved', event: move ? stageEvent(move.lead, to.id, move.event.id) : null,
        undo: async () => {
          await saveRow(userId, 'coach_leads', lead);
          if (move) await drop('coach_lead_events', move.event.id);
          if (stepBefore) await saveRow(userId, 'coach_todos', stepBefore);
          else if (step.save) await drop('coach_todos', step.save.id);
        },
      });
    },
    /** Log a call, with what was learned, what happens next (a to-do) and the stage. */
    call: async (lead, typed) => {
      const to = typed.stageId && typed.stageId !== lead.stage_id ? stageOf(stages, typed.stageId) : null;
      const plan = logCall(lead, to?.is_won ? { ...typed, stageId: lead.stage_id } : typed, { id: newId(), todoId: newId(), moveId: newId(), ...stamp(), stages });
      if (plan.error) return plan;
      const moved = plan.movedTo ? plan.events.find((e) => e.kind === 'stage') : null;
      const ok = await act({
        pairs: [['coach_leads', plan.lead], ...plan.events.map((e) => ['coach_lead_events', e]), ...(plan.todo ? [['coach_todos', plan.todo]] : [])], message: plan.toast,
        event: moved ? stageEvent(plan.lead, plan.movedTo.id, moved.id) : null,
        undo: async () => { await saveRow(userId, 'coach_leads', lead); for (const e of plan.events) await drop('coach_lead_events', e.id); if (plan.todo) await drop('coach_todos', plan.todo.id); },
      });
      // Won was chosen as the stage: the call is logged, then Won runs as it does from anywhere else.
      if (ok && to?.is_won) await won(plan.lead);
      return ok;
    },
    /** Add note. */
    note: async (lead, typed) => {
      const plan = leadNote(lead, typed, { id: newId(), ...stamp() });
      if (plan.error) return plan;
      return act({ pairs: [['coach_lead_events', plan.event]], message: 'Note added', undo: () => drop('coach_lead_events', plan.event.id) });
    },
    /** Mark as cold: what happened, and when to check in again (a to-do on that day). */
    cold: async (lead, typed) => {
      const plan = coldPlan(lead, typed, { eventId: newId(), todoId: newId(), ...stamp() });
      if (plan.error) return plan;
      return act({
        pairs: [['coach_leads', plan.lead], ['coach_lead_events', plan.event], ...(plan.todo ? [['coach_todos', plan.todo]] : [])], message: plan.toast,
        first: () => leadUnsettle(userId, plan.lead, 'cold'),
        undo: async () => { await saveRow(userId, 'coach_leads', lead); await drop('coach_lead_events', plan.event.id); if (plan.todo) await drop('coach_todos', plan.todo.id); },
      });
    },
    /** A cold lead brought back into the pipeline, at the stage it left: only while still Cold as this tab sees it (054). */
    warm: async (lead) => {
      if (busy.current) return false;
      try { await leadUnsettle(userId, lead, 'cold'); } catch (e) { problem(e); return false; }
      const plan = warmPlan(lead, { eventId: newId(), ...stamp(), stages });
      // B233 (cycle 25): back in the pipeline, its check-in to-do goes (Undo brings it back).
      const checkIn = checkInTodoOf(lead, rowsOf(coachState(userId), 'coach_todos'));
      if (checkIn) { try { await removeRow(userId, 'coach_todos', checkIn.id); } catch (e) { problem(e); return false; } }
      return act({ pairs: [['coach_leads', plan.lead], ['coach_lead_events', plan.event]], message: plan.toast, undo: async () => { await saveRow(userId, 'coach_leads', lead); await drop('coach_lead_events', plan.event.id); if (checkIn) await saveRow(userId, 'coach_todos', checkIn); } });
    },
  };
}

/**
 * A lead's stage in one tap (B109; Pipedrive's deal stage bar): the open stages in pipeline order as one row of steps,
 * the ones reached filled in the text colour, the stage the lead is in named above. Pressing another step moves the
 * lead there at once (Saved, with Undo). Won isn't a step: Mark as won is in the page's More, as it makes a client.
 * On a narrow column the steps keep no words (the stage is named above them); each still says its name to a screen
 * reader and on hover. On a phone (B262, cycle 26; NEXT.md 9 Dec 11:22 answer 3, Pipedrive's app) the bar is one tap:
 * it opens the stages' names as a list rising from the bottom, the current one ticked, and one tap on another moves the
 * lead there (the same move, toast and Undo as a step's tap).
 */
export function StageBar({ lead, stages, first, onMove }) {
  const phone = useIsPhone();
  const [listing, setListing] = useState(false);
  const open = stagesInOrder(stages).filter((st) => !st.is_won);
  if (open.length < 2) return null;
  const at = Math.max(0, open.findIndex((st) => st.id === lead.stage_id));
  if (phone) {
    return (
      <div className="cc-stagebar cc-stagebar--phone">
        <p className="cc-stagebar-head"><span className="cc-stagebar-label">Stage</span><span className="cc-stagebar-now">{open[at].name}</span></p>
        <button type="button" className="cc-stagebar-steps cc-stagebar-open" aria-haspopup="listbox" aria-expanded={listing} aria-label={`Stage, ${open[at].name}. Choose a stage`} onClick={() => setListing(true)}>
          {open.map((st, i) => (
            <span key={st.id} className={`cc-stagebar-step${i <= at ? ' is-reached' : ''}${i === at ? ' is-now' : ''}`} aria-hidden="true">
              <span className="cc-stagebar-mark" />
            </span>
          ))}
        </button>
        <Sheet open={listing} onClose={() => setListing(false)} title="Stage" className="cc-stagebar-sheet">
          <div className="ds-listbox ds-sheet-options" role="listbox" aria-label="Stages">
            {open.map((st, i) => (
              <button
                key={st.id}
                type="button"
                role="option"
                aria-selected={i === at}
                className="ds-option"
                onClick={() => { setListing(false); if (i !== at) onMove(st); }}
              >
                <span className="ds-option-text">{st.name}</span>
              </button>
            ))}
          </div>
        </Sheet>
      </div>
    );
  }
  return (
    <div className="cc-stagebar">
      <p className="cc-stagebar-head"><span className="cc-stagebar-label">Stage</span><span className="cc-stagebar-now">{open[at].name}</span></p>
      <div className="cc-stagebar-steps" role="group" aria-label={`Stage, ${open[at].name}`}>
        {open.map((st, i) => (
          <button
            key={st.id}
            type="button"
            className={`cc-stagebar-step${i <= at ? ' is-reached' : ''}${i === at ? ' is-now' : ''}`}
            aria-pressed={i === at}
            aria-label={i === at ? `${st.name}, where ${first} is now` : `Move to ${st.name}`}
            title={st.name}
            onClick={() => { if (i !== at) onMove(st); }}
          >
            <span className="cc-stagebar-mark" aria-hidden="true" />
          </button>
        ))}
      </div>
      {/* The names under the marks, a row of their own (words never sit inside the steps, so none wraps in a control). */}
      <div className="cc-stagebar-names" aria-hidden="true">
        {open.map((st, i) => <span key={st.id} className={`cc-stagebar-name${i === at ? ' is-now' : ''}`}>{st.name}</span>)}
      </div>
    </div>
  );
}
