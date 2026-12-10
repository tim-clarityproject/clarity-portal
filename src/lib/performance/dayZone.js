import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ownSettingsQuery } from '../sharedReads';
import { readCache, writeCache } from '../pageCache';
import { isOnline } from '../connection';
import { appDayZone, deviceZone, isZone, savedAppDayZone, setAppDayZone, subscribeAppDayZone } from '../time/index.js';
import { zoneInUse } from '../time/travelZone.js';
import { localToday } from './rows.js';

// B429 (cycle 33; NEXT.md 10 Dec 06:22 answer 3, time-zones.md rule 13): the saved zone wins over the device's. A
// Chicago phone on a London account at 23:41 Chicago opened the Daily plan before the person's settings row had been
// read, so "today" came from the device's zone (Wednesday) while the account's own day was already Thursday, and the
// plan was filed on the wrong day. Now the daily tools (the Daily plan and review, Home's day, the sleep wind down and
// the weekly debrief) wait for the saved zone before they fix today:
//   - its device copy (`clarity-cache:<person>:day-zone`, kept whenever the saved zone is read, cleared at Sign out as
//     every page copy is) is set at once, so a later visit shows nothing new;
//   - online, the settings row is read (one shared read with the page's own, sharedReads.js) before today is fixed, for
//     at most DAY_ZONE_WAIT_MS; offline, or when the read fails or is slow, the copy (else the device's zone) stands;
//   - when the saved zone changes afterwards (the read lands late, the zone question's answer, another device), the
//     page hears it (subscribeAppDayZone) and re-keys its day.
// No migration: the zone is the one 163 already saves (person_settings.time_zone, or the travel zone in use, 171).

/** The longest a daily tool waits for the saved zone before it fixes today on what it has. */
export const DAY_ZONE_WAIT_MS = 3000;
const COPY = 'day-zone';
const settled = new Set(); // the people whose saved zone has been read on this page's visit
const reading = new Map(); // a person's read on its way

/** The zone a person's settings row says their day reads: the travel zone in use, the saved zone, else none saved yet. */
export function zoneFromSettingsRow(row) {
  const prefs = row?.page_preferences && typeof row.page_preferences === 'object' ? row.page_preferences : {};
  return zoneInUse(row?.time_zone, prefs.travel_zone);
}

/**
 * Notes the person's saved zone (the one their day reads): set on the device's day at once, and kept as its device
 * copy for the next visit, offline included. Called by every reader of the settings row (readSettings, the zone question).
 */
export function noteDayZone(userId, zone) {
  if (!isZone(zone)) return;
  setAppDayZone(zone);
  if (userId) {
    settled.add(userId);
    try { if (readCache(userId, COPY)?.v !== zone) writeCache(userId, COPY, zone); } catch { /* storage blocked */ }
  }
}

/** The device's copy of the person's saved zone, or null. */
export function dayZoneCopy(userId) {
  const v = userId ? readCache(userId, COPY)?.v : null;
  return isZone(v) ? v : null;
}

/**
 * Before a daily tool fixes today: the copy set at once, and whether the saved zone still has to be read (online, not
 * read yet this visit). True when today can be fixed now.
 */
export function dayZoneKnown(userId) {
  if (!userId) return true;
  if (settled.has(userId) && savedAppDayZone()) return true;
  const copy = dayZoneCopy(userId);
  if (copy && savedAppDayZone() !== copy) setAppDayZone(copy);
  return !isOnline();
}

/** Reads the person's settings row once and notes its zone; resolves when that's done, failed or too slow. */
export function settleDayZone(userId, waitMs = DAY_ZONE_WAIT_MS) {
  if (!userId) return Promise.resolve();
  let run = reading.get(userId);
  if (!run) {
    run = ownSettingsQuery(userId).then(({ data, error }) => {
      if (error) return;
      const row = data?.[0] || null;
      // No zone saved yet (the first visit): readSettings saves the device's, so the day reads it too.
      const zone = zoneFromSettingsRow(row) || (isZone(row?.time_zone) ? row.time_zone : deviceZone());
      noteDayZone(userId, zone);
    }, () => {}).finally(() => { reading.delete(userId); });
    reading.set(userId, run);
  }
  return Promise.race([run, new Promise((r) => { setTimeout(r, waitMs); })]);
}

/**
 * The person's "today" (the app's day on their saved zone) for a daily tool, or null while the saved zone is still
 * being read. Fixed once known, so a tool carried past 04:00 stays on its day; re-keyed only when the zone the day
 * reads changes.
 */
export function useAppToday(userId) {
  const [ready, setReady] = useState(() => dayZoneKnown(userId));
  const zone = useSyncExternalStore(subscribeAppDayZone, appDayZone, appDayZone);
  useEffect(() => {
    if (ready) return undefined;
    let live = true;
    settleDayZone(userId).then(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [userId, ready]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fixed once ready; again only when the zone changes
  return useMemo(() => (ready ? localToday() : null), [ready, zone]);
}

/** Whether the saved zone is known yet (Home, which works out its day on each tick of its own clock). */
export function useDayZoneReady(userId) {
  const [ready, setReady] = useState(() => dayZoneKnown(userId));
  useSyncExternalStore(subscribeAppDayZone, appDayZone, appDayZone);
  useEffect(() => {
    if (ready) return undefined;
    let live = true;
    settleDayZone(userId).then(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [userId, ready]);
  return ready;
}
