import { useContext, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { formatSavedDate } from '../lib/dateFormatter';
import { getAppDay } from '../lib/time/appDay.js';
import { sortTime } from '../lib/savedItems';
import { loadAllJournals, wordCount } from '../lib/dailyJournal';
import { useCachedLoad } from '../lib/pageCache';
import { useOnline } from '../lib/connection';
import { FIRST_OPEN_OFFLINE } from '../lib/friendlyError';
import DesignHeader from '../components/DesignHeader';
import HistoryList from '../components/ui/HistoryList';
import { B1_LINES } from '../content/pageLines/client';
import './hubs/clientPage.css';
import { Loading, useToast } from '../components/design';

const FILTERS = [
  { id: 'final', label: 'Saved', match: (r) => !r.isDraft },
  { id: 'draft', label: 'Drafts', match: (r) => r.isDraft },
];

export default function DailyJournals() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const toast = useToast();

  // Instant page (Tim, 26 Oct): the journals shown last time appear at
  // once from the device, then refresh quietly in the background.
  const loaded = useCachedLoad({ userId: user?.id, name: 'daily-journals', load: () => loadAllJournals(user.id) });
  const online = useOnline();
  const journals = loaded.data || [];
  const isLoading = loaded.loading;
  const error = loaded.error
    ? { message: online ? 'Your journals didn’t load. Check your connection and try again.' : FIRST_OPEN_OFFLINE, onRetry: loaded.reload }
    : null;

  useEffect(() => {
    if (location.state?.toast) {
      toast.show(location.state.toast, { keepUndo: true });
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const todayKey = getAppDay();
  const hasTodayRow = journals.some((j) => j.journal_date === todayKey);

  const rows = journals.map((j) => ({
    id: j.id,
    // Named in words, never a date or the entry's first words (writing
    // rule 60): the day is on the right.
    title: 'Journal entry',
    typeLabel: 'Journal',
    date: j.created_at,
    dateLabel: formatSavedDate(j.journal_date, todayKey),
    sortAt: sortTime(j.journal_date),
    isDraft: j.status === 'draft',
    meta: `${wordCount(j.body)} word${wordCount(j.body) === 1 ? '' : 's'}`,
    journalDate: j.journal_date,
  }));

  const openRow = (row) => {
    if (row.isDraft) {
      navigate('/daily-journal', { state: { date: row.journalDate } });
    } else {
      navigate(`/daily-journals/${row.journalDate}`);
    }
  };

  const editRow = (row) => navigate('/daily-journal', { state: { date: row.journalDate } });


  if (isLoading) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <Loading label="Loading your journals" className="ds-loading--page" />
      </div>
    );
  }

  return (
    <div className="ui-root">
      <DesignHeader />

      <div className="plan-page cp-page">
        <HistoryList
          title="My journals"
          line={B1_LINES.myJournals}
          pageKey="dailyJournals"
          rows={rows}
          filters={FILTERS}
          newButton={{ label: hasTodayRow ? 'Continue today' : 'New journal', icon: hasTodayRow ? null : 'plus', onClick: () => navigate('/daily-journal') }}
          emptyText="Nothing here. Your first journal is one tap away."
          error={error}
          onOpen={openRow}
          onEdit={editRow}
        />
      </div>

    </div>
  );
}
