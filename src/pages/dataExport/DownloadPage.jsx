import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, ErrorMessage, MoreLink, PageOpening } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { saveFile } from '../../lib/dataExport/save.js';
import { bytesFrom64 } from '../../lib/dataExport/collect.js';
import { Frame } from '../coach/BookingPublic';
import { DOWNLOAD_WORDS } from '../../lib/dataExport/words';
import '../coach/coach.css';
import '../coach/booking.css';
import '../../components/dataExport.css';

// The emailed link of Download my data (the Friday pack 2, part 3; migration 083): /download/<link>, no sign-in, as
// every one-click link. Nothing is taken until the person presses the button, so an email scanner opening the link
// never uses it up. The link works once, for 7 days (083's data_export_take decides; it never says whose it was).


const LINK = /^[0-9a-f]{64}$/;

export default function DownloadPage() {
  // The tab names the page, as the other link pages do (the Part 5 UI tester).
  useEffect(() => { document.title = `${DOWNLOAD_WORDS.title}, The Clarity Project`; }, []);
  const { token } = useParams();
  const [state, setState] = useState(LINK.test(String(token || '')) ? 'idle' : 'unknown');
  const busy = state === 'taking';

  const take = async () => {
    if (busy) return;
    setState('taking');
    try {
      const { data, error } = await supabase.rpc('data_export_take', { p_link: token });
      if (error) throw error;
      if (!data?.ok) { setState(['used', 'ended'].includes(data?.reason) ? data.reason : 'unknown'); return; }
      saveFile(bytesFrom64(data.zip), data.file_name || 'The Clarity Portal data.zip', 'application/zip');
      setState('saved');
    } catch {
      setState('problem');
    }
  };

  if (['used', 'ended', 'unknown'].includes(state)) {
    return (
      <Frame message>
        <PageOpening title={DOWNLOAD_WORDS.title} />
        <p className="cc-quiet" role="status">{DOWNLOAD_WORDS[state]}</p>
        <p className="cc-quiet">{DOWNLOAD_WORDS.again}</p>
        <div className="ds-export-portal"><MoreLink href="/welcome">{DOWNLOAD_WORDS.portal}</MoreLink></div>
      </Frame>
    );
  }
  return (
    <Frame message>
      <PageOpening
        title={DOWNLOAD_WORDS.title}
        line={state === 'saved' ? DOWNLOAD_WORDS.saved : DOWNLOAD_WORDS.line}
        action={state === 'saved' ? undefined : <Button variant="primary" onClick={take} disabled={busy} aria-busy={busy || undefined}>{DOWNLOAD_WORDS.button}</Button>}
      />
      {state === 'problem' && <ErrorMessage>{DOWNLOAD_WORDS.problem}</ErrorMessage>}
      {state === 'saved' && <div className="ds-export-portal"><MoreLink href="/welcome">{DOWNLOAD_WORDS.portal}</MoreLink></div>}
    </Frame>
  );
}
