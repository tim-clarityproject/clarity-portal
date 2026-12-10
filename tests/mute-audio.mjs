// Every browser a test starts is silent (Tim, 16 Nov: nothing plays out loud
// on his laptop). Loaded by tests/scores/register.mjs, which every browser
// suite is run with (node --import ./tests/scores/register.mjs ...), so no
// suite has to remember it:
//   Chromium: --mute-audio.
//   Firefox: the media volume scale set to 0.
//   WebKit (no such option): every page's media plays at volume 0. Only the
//   sound itself: `muted` is left as the page set it, and reading `volume`
//   gives what the page asked for (1 unless it set one), so the page and a
//   test of its own sound setting see the page's choice, never the silence.
const QUIET_ZONES = () => { try { if (!sessionStorage.getItem('clarity-zone-ask-closed')) sessionStorage.setItem('clarity-zone-ask-closed', '*'); } catch { /* no storage */ } };
const SILENT_PAGES = () => {
  const vol = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  if (!vol?.set || !vol?.get) return;
  const asked = new WeakMap();
  const quiet = (el) => { try { vol.set.call(el, 0); } catch { /* not media */ } };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function playSilently(...args) { quiet(this); return play.apply(this, args); };
  // Media that starts by itself (autoplay) never calls play().
  document.addEventListener('play', (e) => quiet(e.target), true);
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    ...vol,
    get() { return asked.has(this) ? asked.get(this) : 1; },
    set(v) { vol.set.call(this, v); asked.set(this, vol.get.call(this)); vol.set.call(this, 0); },
  });
};

import { browserClock, clockOffset } from './clock-shift.mjs';

// The set week (tests/clock-shift.mjs): when the runner moved this process's clock, every page reads the same moment.
const CLOCK = clockOffset();

function silence(type, patch) {
  // The zone question (ZoneQuestion.jsx; NEXT.md 9 Dec 17:22, item 12) asks a browser on another clock than the
  // person's saved zone once a visit. Suites that put the browser in another zone are about other jobs, so it is
  // closed for the visit there ("*"), as a person's × closes it; the zone question's own walk (tests/zone-ask/walk.mjs)
  // and anything else that wants it set ZONE_ASK=1. Every browser, not WebKit alone (cycle 28 lead: Chromium suites
  // on a Chicago device were blocked by it).
  for (const name of ['launch', 'launchPersistentContext']) {
    const real = type[name];
    if (typeof real !== 'function' || real.__silent) continue;
    const wrapped = async function launchSilently(...args) {
      const i = name === 'launch' ? 0 : 1;
      args[i] = patch({ ...(args[i] || {}) });
      const out = await real.apply(this, args);
      const webkit = type.name() === 'webkit';
      const quietZones = process.env.ZONE_ASK !== '1';
      if (name === 'launch') {
        const newContext = out.newContext.bind(out);
        out.newContext = async (...a) => { const ctx = await newContext(...a); if (CLOCK) await ctx.addInitScript(browserClock, CLOCK); if (webkit) await ctx.addInitScript(SILENT_PAGES); if (quietZones) await ctx.addInitScript(QUIET_ZONES); return ctx; };
        const newPage = out.newPage.bind(out);
        out.newPage = async (...a) => { const page = await newPage(...a); if (CLOCK) await page.addInitScript(browserClock, CLOCK); if (webkit) await page.addInitScript(SILENT_PAGES); if (quietZones) await page.addInitScript(QUIET_ZONES); return page; };
      } else {
        if (CLOCK) await out.addInitScript(browserClock, CLOCK);
        if (webkit) await out.addInitScript(SILENT_PAGES);
        if (quietZones) await out.addInitScript(QUIET_ZONES);
      }
      return out;
    };
    wrapped.__silent = true;
    type[name] = wrapped;
  }
}

try {
  const pw = await import('playwright');
  silence(pw.chromium, (o) => ({ ...o, args: [...(o.args || []).filter((a) => a !== '--mute-audio'), '--mute-audio'] }));
  silence(pw.firefox, (o) => ({ ...o, firefoxUserPrefs: { ...(o.firefoxUserPrefs || {}), 'media.volume_scale': '0.0' } }));
  silence(pw.webkit, (o) => o);
} catch {
  // No Playwright here: nothing to silence.
}
