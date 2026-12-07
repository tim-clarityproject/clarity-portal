// The scenarios run on this machine only: the local stand-in and a local build (CLAUDE.md, 25 Nov; working rule 11's
// brief: test project and local stand-in only). Anything that isn't localhost or 127.0.0.1 is refused before a browser starts.
export function refuseHosted(url) {
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    console.log(`Refused: ${host} isn't this machine. The scenarios run on the local stand-in only.`);
    process.exit(2);
  }
}
