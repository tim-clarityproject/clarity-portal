// What one scenario's run records, part by part (working rule 11: a scenario fails if it needs a workaround, if anything
// sent is wrong, or if it takes more steps than the best tool).
//
//   rec.part('add')                     starts a part (Add client, engagement, agreement, booking, invoice, to-do)
//   rec.step('typed the name')          one step: a click or tap, one box typed into, one pick, one press of Enter
//   rec.workaround(cause, detail)       couldn't be entered cleanly: a wrong field, something true left unrecorded, a note
//   rec.wrong(cause, detail)            something sent or saved is wrong for this client (a time, an amount, a recipient)
//   rec.blocked(cause, detail)          the part couldn't be driven at all here (a screen missing, or only on the live site)
//   rec.sent(kind, body)                a request the page sent to the server (captured, never forwarded anywhere real)
//
// A cause is a short fixed key ("no-mobile-field"), so failures group by cause across a thousand profiles; the detail
// says what happened for this one.

export function recorder(scenario) {
  const parts = {};
  let current = null;
  const out = {
    part(name, best = null) {
      current = name;
      parts[name] = parts[name] || { steps: 0, best, stepLog: [], notes: {}, workarounds: [], wrongs: [], blocked: [], sent: [], ms: 0, started: Date.now() };
      if (best != null) parts[name].best = best;
      return out;
    },
    setBest(n) { parts[current].best = n; },
    step(what) { parts[current].steps += 1; parts[current].stepLog.push(what); },
    note(key, value) { parts[current].notes[key] = value; },
    steps(n, what) { for (let i = 0; i < n; i += 1) out.step(what); },
    workaround(cause, detail = '') { parts[current].workarounds.push({ cause, detail }); },
    wrong(cause, detail = '') { parts[current].wrongs.push({ cause, detail }); },
    blocked(cause, detail = '') { parts[current].blocked.push({ cause, detail }); },
    sent(kind, body) { parts[current]?.sent.push({ kind, body }); },
    end() { if (current && parts[current]) parts[current].ms = Date.now() - parts[current].started; },
    get current() { return current; },
    result(extra = {}) {
      out.end();
      const causes = [];
      for (const [name, p] of Object.entries(parts)) {
        for (const w of p.workarounds) causes.push({ part: name, type: 'workaround', key: `${name}:${w.cause}`, detail: w.detail });
        for (const w of p.wrongs) causes.push({ part: name, type: 'wrong', key: `${name}:${w.cause}`, detail: w.detail });
        if (p.best != null && p.steps > p.best) causes.push({ part: name, type: 'steps', key: `${name}:more-steps-than-best-tool`, detail: `${p.steps} steps, the best tool takes ${p.best}` });
        for (const w of p.blocked) causes.push({ part: name, type: 'blocked', key: `${name}:${w.cause}`, detail: w.detail });
      }
      const failing = causes.filter((c) => c.type !== 'blocked');
      const status = failing.length ? 'fail' : causes.length ? 'unverified' : 'pass';
      const slim = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, { steps: p.steps, best: p.best, ms: p.ms, stepLog: p.stepLog, notes: p.notes, sent: p.sent.map((s) => ({ kind: s.kind, body: s.body })) }]));
      return { id: scenario.id, job: scenario.job, values: scenario.values, status, causes, parts: slim, ...extra };
    },
  };
  return out;
}
