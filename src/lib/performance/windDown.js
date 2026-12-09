// Sleep wind down (mock-up M19, approved by Tim on 29 Oct; Phase 4 step 6):
// the thoughts written down at night, and the next morning's one
// "Carried over" list in Daily plan.
//
// The thoughts are kept per night (the person's own local date, with a
// wind-down before 04:00 counting for the night before, as Daily review
// does), read and written in one place: windDownStore.js (the device
// first, and the wind_down_nights table once migration 039 has run).
//
// This file is pure (no database, no React, no device clock: the day and
// hour are passed in), tested in tests/performance/windDown.test.mjs.

import { weekday } from '../scores/dates.js';

export const WIND_DOWN_THOUGHT_MAX = 300;     // each thought, as the "for tomorrow" items (wind_down_nights holds the same, 039)
export const WIND_DOWN_THOUGHTS_KEPT = 100;   // no limit on how many (M19), only the table's ceiling no one reaches
export const WIND_DOWN_EARLY_HOURS = 4;       // before 04:00 it is still the night before: the app's day does it (APP_DAY_ROLLOVER_HOUR)
export const WIND_DOWN_BREATHE_SECONDS = 300; // 5 minutes at 4 in and 6 out (Tim, 29 Oct, 08:32): 30 breaths
export const WIND_DOWN_NIGHTS_KEPT = 14;      // the device keeps two weeks of nights, no more

// The sound under the breathing (M19's "Change the sound"). The sounds need
// real audio files, which don't exist yet (brief, step 6), so there are
// none to choose: the button only shows once this list has some. The
// choice is off until chosen and never plays by itself.
export const WIND_DOWN_SOUNDS = Object.freeze([]);
export const WIND_DOWN_SOUND_DEFAULT = 'off';

const DAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function addDay(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); // a pure date sum, never "today"
}

/**
 * The night a wind-down belongs to: the app's day it is done on (`today` from localToday, 04:00 to 03:59 on the person's
 * own clock, src/lib/time/appDay.js), so one just after midnight is still the night before (an `hour` passed is not needed).
 */
export function windDownNight({ today }) {
  return today;
}

/** The night before a morning's Daily plan ("last night"). */
export function nightBefore(date) {
  return addDay(date, -1);
}

/** The thoughts as kept: trimmed, the empty ones left out, each 300 characters at most. */
export function cleanThoughts(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter(Boolean)
    .map((t) => t.slice(0, WIND_DOWN_THOUGHT_MAX))
    .slice(0, WIND_DOWN_THOUGHTS_KEPT);
}

/**
 * Two lines are the same thing when they match once case and punctuation
 * are ignored (M19: "so nothing the person wrote is hidden"). Letters and
 * numbers in any language count; a line with neither is compared as typed.
 */
export function sameThing(a, b) {
  return thingKey(a) === thingKey(b);
}

export function thingKey(text) {
  const t = (text || '').trim().toLowerCase();
  const words = t.replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
  return words || t;
}

/**
 * The one Carried over list (M19): Daily review's things for tomorrow
 * first, then last night's wind-down thoughts, a line in both kept once
 * (where it first appears, as the review wrote it) and marked as from both.
 * @returns {{ text: string, review: boolean, windDown: boolean, reviewIndex: number|null, windIndex: number|null }[]}
 */
export function carriedOver({ review = [], windDown = [] }) {
  const out = [];
  const at = new Map();
  review.forEach((raw, i) => {
    const text = (raw || '').trim();
    if (!text) return;
    const k = thingKey(text);
    if (at.has(k)) return;
    at.set(k, out.length);
    out.push({ text, review: true, windDown: false, reviewIndex: i, windIndex: null });
  });
  windDown.forEach((raw, i) => {
    const text = (raw || '').trim();
    if (!text) return;
    const k = thingKey(text);
    if (at.has(k)) {
      const item = out[at.get(k)];
      item.windDown = true;
      if (item.windIndex == null) item.windIndex = i;
      return;
    }
    at.set(k, out.length);
    out.push({ text, review: false, windDown: true, reviewIndex: null, windIndex: i });
  });
  return out;
}

/**
 * Where a carried-over thing came from, the small line under it (M19).
 * The review is "last night's" when it was the day before; an older one
 * (Daily plan looks back three days) is named by its day. Lower case inside
 * the line (the capitals rule, Stage D item 6): "From your daily review".
 */
export function carriedSource({ review, windDown }, reviewDate, date) {
  const fromReview = review
    ? (reviewDate && reviewDate !== addDay(date, -1) ? `your daily review on ${DAY_FULL[weekday(reviewDate)]}` : 'your daily review')
    : null;
  if (fromReview && windDown) return `From ${fromReview} and last night’s sleep wind down`;
  if (fromReview) return `From ${fromReview}`;
  return 'From last night’s sleep wind down';
}
