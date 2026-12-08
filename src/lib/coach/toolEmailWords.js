// What the "Email it" email says about each tool (CM; api/_routes/coach-send.js, kind 'tool_link'). Kept apart from
// guestLinkWords.js so the server reads it without the app's page modules; tests/performance/cm-send-tool.test.mjs
// checks each name and time against TOOLS (src/lib/navigation.js), so the two never disagree.
export const TOOL_EMAIL_WORDS = Object.freeze({
  grow: { label: 'Get unstuck', inSentence: 'get unstuck', time: '~15 minutes' },
  'give-feedback': { label: 'Give difficult feedback', inSentence: 'give difficult feedback', time: '~8 minutes' },
  'prepare-conversation': { label: 'Prepare for a difficult conversation', inSentence: 'prepare for a difficult conversation', time: '~12 minutes' },
  'performance-plan': { label: 'Individual Performance Plan', inSentence: 'build your Individual Performance Plan', time: '~20 minutes' },
});

/** The email's words for a tool, or null for one it doesn't know (the email then names the tool by the database's label). */
export const toolEmailWords = (tool) => (Object.hasOwn(TOOL_EMAIL_WORDS, tool) ? TOOL_EMAIL_WORDS[tool] : null);
