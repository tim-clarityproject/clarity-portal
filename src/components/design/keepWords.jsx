import { Children, isValidElement } from 'react';

// Never break a word at its hyphen, and never leave a number alone on a
// line (Tim, 3 Nov 2026: "high-" at the end of
// one line and "performance" on the next). Neither DM Sans nor Nekst has
// the non-breaking hyphen (U+2011), so a browser would draw it from
// another font; instead each word with a hyphen inside it ("high-performance",
// "to-do", "world-class") is kept whole in a span that never wraps
// (.ds-keep). The words around it still wrap as usual, and copying or
// reading aloud gives the same text.
//
// keepWords('Be a world-class coach')  -> text with the hyphenated word kept whole
// keepWords(children)                  -> the same for every string inside
//                                         (elements are left as they are,
//                                         their own strings included)

// A word with a hyphen inside it, or a word and the number after it
// ("Sprint 1", "week 4"), so a number is never alone on a line (UI tester,
// 3 Nov: "PERFORMANCE SPRINT" then "1" on its own).
const KEPT = /((?:[^\s-]+(?:-[^\s-]+)+|[^\s\d][^\s]*) \d+(?=[\s.,;:!?]|$)|[^\s-]+(?:-[^\s-]+)+)/;

function keepString(text, keyBase = '') {
  if (!text || !/-|\s\d/.test(text)) return text;
  const parts = text.split(KEPT);
  if (parts.length === 1) return text;
  // One run for the whole string, so in a flex part (a button, IconText)
  // the words stay one item: without it the flex gap opened between "Start
  // my" and "check-in" and dropped the space (UI tester, 5 Nov).
  return (
    <span key={`${keyBase}run`} className="ds-keep-run">
      {parts.map((part, i) => (i % 2
        ? <span key={`${keyBase}k${i}`} className="ds-keep">{part}</span>
        : part))}
    </span>
  );
}

export default function keepWords(children) {
  if (typeof children === 'string') return keepString(children);
  if (children == null || typeof children === 'boolean' || typeof children === 'number') return children;
  if (isValidElement(children)) return children;
  return Children.map(children, (child, i) => (typeof child === 'string' ? keepString(child, `${i}-`) : child));
}

/**
 * A title with a small icon after it (the eye, the play icon): the icon
 * sits inside the heading, wrapped with the title's last word so it never
 * drops to a line of its own (design reference: Small icons; rule 29d).
 * `aside` is the icon; with none, the title alone.
 */
export function titleWithAside(title, aside) {
  if (!aside) return keepWords(title);
  const icon = <span className="ds-page-aside">{aside}</span>;
  // A title made of parts (a question with a term's ⓘ, CheckIn's questionWithTerm) wraps as any sentence does: only the
  // icon is held to what comes before it, by a word joiner (cycle 7, h9: the whole of "On average, what do you drink in
  // a week?" was held on one line and ran off a 390px phone).
  if (title != null && typeof title !== 'string' && typeof title !== 'number') return <>{keepWords(title)}<span className="ds-title-end">{'\u2060'}{icon}</span></>;
  if (typeof title !== 'string' || !title.trim().includes(' ')) return <span className="ds-title-end">{keepWords(title)}{icon}</span>;
  const text = title.trim();
  const at = text.lastIndexOf(' ');
  return (
    <>
      {keepWords(`${text.slice(0, at)} `)}
      <span className="ds-title-end">{text.slice(at + 1)}{icon}</span>
    </>
  );
}

/**
 * A sentence with an icon at its end (a nudge's ⓘ, rule 25): the icon is
 * wrapped with the sentence's last word, so it never drops to a line of its
 * own at a large text size or on a narrow phone (tidy pass item 1). With no
 * icon, or words that aren't a plain string, the words as they are with the
 * icon after them, still joined.
 */
export function endWithIcon(words, icon) {
  if (!icon) return words;
  if (typeof words !== 'string') return <>{words}<span className="ds-title-end">{'\u2060'}{icon}</span></>;
  const text = words.trim();
  const at = text.lastIndexOf(' ');
  return (
    <>
      {at >= 0 && keepWords(`${text.slice(0, at)} `)}
      <span className="ds-title-end">{keepWords(text.slice(at + 1))}{icon}</span>
    </>
  );
}
