// B190 (cycle 23): the Send a tool panel's line when Email it sent nothing: the server's own words when it gave them
// (an ended link: "That link has ended, so make a new one to send."), else `fallback`. No imports, so it tests plainly.
export const notSentLine = (got, fallback) => (got && typeof got.message === 'string' && got.message.trim()) || fallback;
