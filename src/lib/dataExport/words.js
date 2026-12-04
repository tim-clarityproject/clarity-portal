// The words of Download my data and its emailed link's page (the Friday pack 2, part 3), one sentence a line.

/** What the person is told at each point of Download my data. */
export const EXPORT_WORDS = Object.freeze({
  row: 'Download my data',
  sub: 'Everything you’ve written and saved, as one ZIP file.',
  making: 'We’re preparing your data. It’s usually ready in under a minute.',
  slow: 'It’s taking more than a minute, so we’ll email you a link when it’s ready. Keep this page open until it’s ready.',
  saved: 'Your data has downloaded.',
  savedPartly: 'Your data has downloaded, but some parts couldn’t be read just now. The read me in it lists them, so try again to add them.',
  emailed: 'We’ve emailed you a link. It works once, for 7 days.',
  ready: 'Your data is ready, but the email didn’t go. Save it now to download it.',
  unkept: 'Your data is ready, but it can’t be kept for a link just now. Save it now to download it.',
  problem: 'Your data didn’t download. Check your connection and try again.',
});

/** The emailed link's page (/download/<link>). */
export const DOWNLOAD_WORDS = Object.freeze({
  // The page's title isn't the button's words (follow-up 12: an action's name appears once on a screen).
  title: 'Your data',
  line: 'Your data is ready as one ZIP file.',
  button: 'Download my data',
  saved: 'Your data has downloaded.',
  used: 'This link has already been used.',
  ended: 'This link has ended.',
  unknown: 'This link doesn’t open anything.',
  again: 'Make a new download for a fresh link.',
  portal: 'Open my portal',
  problem: 'That didn’t download. Check your connection and try again.',
});
