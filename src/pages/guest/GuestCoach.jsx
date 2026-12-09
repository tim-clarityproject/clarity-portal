import { useState } from 'react';
import { Button, useToast } from '../../components/design';
import { copyText } from '../../lib/copyText';
import { guestTalk } from '../../lib/guest/rules';

// The coach, for a guest (C7-T11) and one Copy (C7-T6), on a guest's tool and end pages.

/**
 * "Want to talk this through with Alex?" with Reply by email and the coach's booking page (guestTalk). Nothing at all
 * when the link has neither, so the line never leads nowhere.
 */
export function TalkItThrough({ coach, subject = '' }) {
  const talk = guestTalk({ ...(coach || {}), subject });
  if (!talk) return null;
  return (
    <section className="ds-guest-talk" aria-label={talk.line}>
      <p className="ds-guest-talk-line">{talk.line}</p>
      <div className="ds-guest-talk-links">
        {talk.mail && <a className="ds-link-words ds-guest-talk-link" href={talk.mail}>Reply by email</a>}
        {talk.book && <a className="ds-link-words ds-guest-talk-link" href={talk.book} target="_blank" rel="noopener noreferrer">Book a call</a>}
      </div>
    </section>
  );
}

/** One "Copy script" that copies the whole thing (7 Dec 20:18): "Copied" only when it worked. */
export function CopyAll({ text, label = 'Copy script' }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!(await copyText(text))) { toast.error('Couldn’t copy. Select the script and copy it.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="ds-guest-go ds-guest-copy">
      <Button variant="primary" onClick={copy}>{copied ? 'Copied' : label}</Button>
    </div>
  );
}
