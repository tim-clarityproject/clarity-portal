import { useContext, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import { EmptyState, List, ListRow, Loading, LoadError, MoreLink, PageOpening, Section } from '../../components/design';
import { usePlanVersions } from '../../lib/performance/hooks';
import { VERSION_KIND_LABEL, versionLabel } from '../../lib/performance';
import { dayAndTime } from './planDates';
import { FROM_LAST_ADDRESS, START_BLANK, START_FROM_LAST, earlierRows } from '../../lib/performance/earlierPlan';
import './performance.css';
import { B1_LINES } from '../../content/pageLines/client';
import '../../pages/hubs/clientPage.css';

// Version history of the Individual Performance Plan (not mocked; M1 only
// has "See version history"). Built from the shared list row: the version,
// what kind of change it was, and when. A version is kept for every major
// or minor change (src/lib/performance/versions.js), never for logging,
// scores or figures. A row opens that version, read only.
export default function PlanHistory() {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const { data, loading, error } = usePlanVersions(user?.id);
  const versions = data?.versions || [];
  // The earlier plans (fix list 5, ii; 084): each old plan, kept as earlier versions, read only.
  const earlier = earlierRows(data?.earlier);
  // Opened at the earlier versions (My plans, My reviews, My Mission with only an older plan): brought into view once
  // they're drawn.
  const location = useLocation();
  const atEarlier = location.hash === '#earlier' && earlier.length > 0;
  useEffect(() => {
    if (atEarlier) document.getElementById('earlier')?.scrollIntoView({ block: 'start' });
  }, [atEarlier]);
  const earlierList = earlier.length > 0 && (
    <div id="earlier" className="ipp-gap">
    <Section title="Earlier versions" className="ipp-version-block">
      <List label="Earlier versions of your plan" className="ipp-version-list">
        {earlier.map((v) => (
          <ListRow
            key={v.id}
            title={v.mission || v.label}
            type={v.label}
            date={dayAndTime(v.at)}
            onClick={() => navigate(`/performance-plan/history/earlier/${v.id}`)}
          />
        ))}
      </List>
    </Section>
    </div>
  );

  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page cp-page ipp-page">
        <div className="plan-back-row cp-back"><BackLink onClick={() => navigate('/performance-plan')} label="Individual Performance Plan" /></div>
        <PageOpening title="Version history" line={B1_LINES.planHistory} />
        {loading ? (
          <Loading label="Loading your version history" className="ds-loading--page" />
        ) : error ? (
          <div className="ipp-gap"><LoadError>Your version history didn’t load. Check your connection and try again.</LoadError></div>
        ) : !data?.plan ? (
          <>
            <div className="ipp-gap">
              <EmptyState question="Ready to build your Individual Performance Plan?" action={earlier.length
                ? { label: START_FROM_LAST, onClick: () => navigate(FROM_LAST_ADDRESS) }
                : { label: 'Build my plan', onClick: () => navigate('/performance-plan/build') }} />
            </div>
            {/* Never the only way in (NEXT.md 8 Dec 00:07): a blank plan too. */}
            {earlier.length > 0 && <div className="ipp-earlier-link"><MoreLink onClick={() => navigate('/performance-plan/build')}>{START_BLANK}</MoreLink></div>}
            {earlierList}
          </>
        ) : versions.length === 0 ? (
          <>
            <div className="ipp-gap"><p className="ipp-muted">Your first version is kept when you finish building your plan.</p></div>
            {earlierList}
          </>
        ) : (
          <>
          <List label="Versions of your plan" className="ipp-version-list">
            {versions.map((v, i) => (
              <ListRow
                key={v.id}
                title={versionLabel(v)}
                type={i === 0 ? `${VERSION_KIND_LABEL[v.kind]}, your current plan` : VERSION_KIND_LABEL[v.kind]}
                date={dayAndTime(v.created_at)}
                onClick={() => navigate(`/performance-plan/history/${v.major}.${v.minor}`)}
              />
            ))}
          </List>
          {earlierList}
          </>
        )}
      </div>
    </div>
  );
}
