/* Colour mode: Light, Dark or Match my device (portal-overhaul-decisions.md,
   "Light mode rules come next"; design-reference-v3.html "Choosing a mode").

   This file is plain script with no imports or exports, so it can run in
   two ways and stay one source:
   - inlined into <head> by vite.config.js, so the mode is set before the
     first paint and the page never flashes the wrong colours;
   - imported by useColourMode.js, which only uses what it defines.

   It sets html[data-theme] to "light" or "dark" (tokens.css switches the
   colour tokens on that), the browser's colour scheme, the page
   background behind the app, and the browser's theme colour, and keeps
   following the phone or laptop when the choice is Match my device,
   including when it switches at night.

   The choice is remembered on this device for now; from Phase 1 the
   account saves it.

   Every page follows the choice (Tim, 10 Nov: My Account and the old Time
   audit showed dark while the rest showed light). Until 10 Nov only the
   pages rebuilt for both modes did; every colour comes from the tokens,
   which have a dark and a light value, so the older pages follow too.

   The outside Health Check (/health-check), which people open without an
   account, has no Appearance setting, so it follows the person's device,
   light or dark (Tim, 10 Nov, 23:22), whatever was chosen for the portal on
   this device. Its own page (health-check.html) does the same in its own
   page, built from the portal's shared parts. */
(function () {
  if (typeof window === 'undefined' || window.ClarityColourMode) return;

  var KEY = 'clarity-colour-mode';
  var CHOICES = ['light', 'dark', 'device'];
  var EVENT = 'clarity-colour-mode';
  // The page background in each mode, for the browser's theme colour and
  // the area behind the app before the styles load. Mirrors --bg in
  // src/styles/tokens.css (JavaScript can't read the tokens before the
  // first paint).
  var BACKGROUND = { dark: '#000000', light: '#F9F8F5' };

  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

  function read() {
    try {
      var saved = window.localStorage.getItem(KEY);
      if (CHOICES.indexOf(saved) !== -1) return saved;
    } catch {
      // Storage blocked: Match my device, the starting choice.
    }
    return 'device';
  }

  var choice = read();

  function outsideHealthCheck() {
    // In lower case: the app opens the page whatever capitals the address is typed with.
    var path = String(window.location.pathname || '').toLowerCase();
    // A guest's pages (/guest/<token>, M9) are outside the portal too: no
    // Appearance setting, so they follow the device.
    return path === '/health-check' || path === '/health-check.html' || path.indexOf('/health-check/') === 0
      || path.indexOf('/guest/') === 0
      // A workshop's registration page and survey (Phase 6a) are outside the portal as well.
      || path.indexOf('/workshop/') === 0
      // The booking pages and a poll's page (Phase 6a run 3) too.
      || path.indexOf('/book/') === 0 || path.indexOf('/poll/') === 0
      // A quote's and a sponsor's signing pages (Phase 6b run 3).
      || path.indexOf('/quote/') === 0 || path.indexOf('/sign/') === 0
      // A one-click link's page (073, M29).
      || path.indexOf('/l/') === 0
      // The public How it works page (Stage D item 8).
      || path === '/how-it-works' || path === '/how-it-works/';
  }

  function resolve(c) {
    if (!outsideHealthCheck() && (c === 'light' || c === 'dark')) return c;
    return media && media.matches ? 'light' : 'dark';
  }

  function apply() {
    var mode = resolve(choice);
    var html = document.documentElement;
    html.setAttribute('data-theme', mode);
    html.style.colorScheme = mode;
    html.style.background = BACKGROUND[mode];
    if (document.body) document.body.style.background = BACKGROUND[mode];
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length === 0) {
      var meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
      metas = [meta];
    }
    for (var i = 0; i < metas.length; i += 1) metas[i].setAttribute('content', BACKGROUND[mode]);
    return mode;
  }

  function announce() {
    var detail = { choice: choice, mode: resolve(choice) };
    try {
      window.dispatchEvent(new CustomEvent(EVENT, { detail: detail }));
    } catch {
      // Very old browsers: nothing listens there anyway.
    }
  }

  function set(next) {
    if (CHOICES.indexOf(next) === -1) return;
    choice = next;
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage blocked: the choice lasts until the page is closed.
    }
    apply();
    announce();
  }

  // The device switching between light and dark (for example at night).
  function onDeviceChange() {
    if (choice !== 'device' && !outsideHealthCheck()) return;
    apply();
    announce();
  }
  if (media) {
    if (media.addEventListener) media.addEventListener('change', onDeviceChange);
    else if (media.addListener) media.addListener(onDeviceChange);
  }

  // Another tab changed the choice.
  window.addEventListener('storage', function (e) {
    // (No key at all: another tab cleared everything on this device.)
    if (e.key !== KEY && e.key !== null) return;
    choice = read();
    apply();
    announce();
  });

  apply();
  // The body doesn't exist yet when this runs in <head>; give it the
  // same background as soon as it does.
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', apply, { once: true });
  }

  // The app moved to another page: it may show both modes or only dark.
  function refresh() {
    var before = document.documentElement.getAttribute('data-theme');
    if (apply() !== before) announce();
  }

  window.ClarityColourMode = {
    EVENT: EVENT,
    get: function () { return choice; },
    mode: function () { return resolve(choice); },
    set: set,
    refresh: refresh,
  };
})();
