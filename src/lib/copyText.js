// The one way the Portal puts words on the clipboard (follow-up 10, item 4; Tim, 4 Dec). Every Copy button uses it:
// recovery codes and the authenticator key, one-click links, guest links, invoices, booking links, the copy-in address,
// an organisation's code, the partner's link and the old tools' scripts.
//
// 1. The clipboard, given a short time to answer: a browser that never answers (an embedded one asking for a
//    permission nobody sees) is treated as a refusal, never left hanging with nothing said.
// 2. The older way: the words in a hidden box, selected, and the browser's own copy command. The box goes inside the
//    open dialog when there is one, so its focus trap can't take the selection away; focus returns where it was.
// 3. When both fail, `selectOnFail` (an element on the page, such as the list of codes) is left selected, so the
//    person can copy it themselves, as the failure line asks.
// It answers true or false; each button says "Copied" or its own "Couldn't copy" line.

export const CLIPBOARD_WAIT_MS = 1500;

function olderCopy(text) {
  const doc = globalThis.document;
  if (!doc?.body) return false;
  const was = doc.activeElement;
  const host = (was && was.closest?.('[role="dialog"], dialog')) || doc.body;
  const area = doc.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.tabIndex = -1;
  // Off screen without a class: a box under <body> sits outside .ui-root, so the design classes don't reach it.
  Object.assign(area.style, { position: 'fixed', top: '0', left: '-9999px', width: '1px', height: '1px', opacity: '0' });
  host.appendChild(area);
  let ok = false;
  try {
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    ok = Boolean(doc.execCommand?.('copy'));
  } catch {
    ok = false;
  } finally {
    area.remove();
    try { was?.focus?.({ preventScroll: true }); } catch { /* it may have gone */ }
  }
  return ok;
}

function selectForThem(el) {
  try {
    const sel = globalThis.getSelection?.();
    if (!el || !sel) return;
    const range = globalThis.document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch { /* nothing more to do */ }
}

/**
 * Puts `text` on the clipboard. Resolves true when it worked, false when it didn't (and then leaves `selectOnFail`
 * selected on the page, when given).
 * @param {string} text
 * @param {{ selectOnFail?: Element|null, waitMs?: number }} [options]
 */
export async function copyText(text, { selectOnFail = null, waitMs = CLIPBOARD_WAIT_MS } = {}) {
  const words = String(text ?? '');
  const clip = globalThis.navigator?.clipboard;
  if (clip?.writeText) {
    let timer;
    const answered = await Promise.race([
      clip.writeText(words).then(() => true, () => false),
      new Promise((resolve) => { timer = setTimeout(() => resolve(false), waitMs); }),
    ]);
    clearTimeout(timer);
    if (answered) return true;
  }
  if (olderCopy(words)) return true;
  selectForThem(selectOnFail);
  return false;
}
