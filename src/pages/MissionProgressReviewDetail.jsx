import './toolFocus/formTool.css';
import { useContext, useEffect, useState } from 'react';
import { B3_LINES } from '../content/pageLines/client';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { formatShortDate } from '../lib/dateFormatter';
import { formatVersion, deleteReview } from '../lib/missionPlan';
import DesignHeader from '../components/DesignHeader';
import { BackLink } from '../components/ui/DiscardLink';
import DeleteDialog from '../components/ui/DeleteDialog';
import { Loading, PageOpening, Button, useToast } from '../components/design';

function CheckIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
}

export default function MissionProgressReviewDetail() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const reviewId = location.state?.reviewId;

  const [review, setReview] = useState(null);
  const [version, setVersion] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!reviewId || !user) {
        setIsLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase
          .from('mission_progress_reviews')
          .select('*')
          .eq('id', reviewId)
          .eq('user_id', user.id)
          .single();
        if (error) throw error;
        if (cancelled) return;
        setReview(data);

        if (data.plan_version_id) {
          const { data: versionRow } = await supabase
            .from('mission_versions')
            .select('*')
            .eq('id', data.plan_version_id)
            .single();
          if (!cancelled && versionRow) setVersion(versionRow);
        }
      } catch (error) {
        console.error('[MissionProgressReviewDetail] load failed:', error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewId, user?.id]);

  useEffect(() => {
    if (location.state?.toast) {
      toast.show(location.state.toast, { keepUndo: true });
      navigate(location.pathname, { replace: true, state: { reviewId } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDelete = async () => {
    try {
      await deleteReview(user.id, review.id);
      setDeleteOpen(false);
      navigate('/my-reviews', { state: { toast: 'Deleted' } });
    } catch (error) {
      console.error('[MissionProgressReviewDetail] delete failed:', error);
      setDeleteOpen(false);
      toast.error('That review didn’t delete. Check your connection and try again.');
    }
  };

  if (isLoading) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page"><Loading label="Loading your review" className="ds-loading--page" /></div>
      </div>
    );
  }

  if (!review || !review.review_data) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page">
          <div className="plan-back-row"><BackLink onClick={() => navigate('/my-reviews')} label="Back to my reviews" /></div>
          <p className="ui-subtitle">Review not found.</p>
        </div>
      </div>
    );
  }

  const data = review.review_data;

  return (
    <div className="ui-root">
      <DesignHeader />

      <div className="plan-page">
        <div className="plan-back-row"><BackLink onClick={() => navigate('/my-reviews')} label="Back to my reviews" /></div>

        <div className="plan-summary-head">
          {/* Once "POP review" (patch 2d); the old plan's name is never shown
              (Tim, 27 Nov), so it reads as the Individual Performance Plan's
              review, matching My reviews' row for this same review type. */}
          <PageOpening label={formatShortDate(review.created_at)} title="Individual Performance Plan review" line={B3_LINES.missionReview} />
        </div>

        {/* The POP review is retired (Phase 3, step 4): saved ones are
            read only, so there is no Edit review. */}
        {review.status === 'draft' && (
          <p className="ui-subtitle" style={{ marginBottom: 'var(--space-4)' }}>This review was saved as a draft and not finished.</p>
        )}

        {version && (
          <div className="pop-links-row">
            <Button type="button" variant="text" onClick={() => navigate(`/personal-operating-plan-history/${version.major}.${version.minor}`, { state: { missionId: review.mission_id } })}>
              Version reviewed: {formatVersion(version.major, version.minor)}
            </Button>
          </div>
        )}

        {(data.strategies || []).map((strategy, si) => (
          <div className="pop-view-strategy" key={strategy.id || si}>
            <h3 className="pop-view-strategy-name">{strategy.name}</h3>
            {strategy.description && <p className="pop-view-strategy-desc">{strategy.description}</p>}
            {(strategy.tactics || []).map((tactic, ti) => (
              <div className="pop-view-tactic" key={tactic.id || ti}>
                {tactic.type === 'tickable' && (
                  <span className={`pop-tick${tactic.reviewed_is_done ? ' pop-tick--done' : ''}`} aria-hidden="true"><CheckIcon /></span>
                )}
                <div>
                  <div className="pop-view-tactic-text">{tactic.action}</div>
                  {tactic.type === 'measurable' && (
                    <div className="pop-view-tactic-progress">{tactic.reviewed_value ?? 0} / {tactic.target_value ?? 'No target'} {tactic.unit || ''}</div>
                  )}
                  {tactic.reviewed_note && <p className="pop-view-strategy-desc" style={{ marginTop: 'var(--space-2)' }}>{tactic.reviewed_note}</p>}
                </div>
              </div>
            ))}
          </div>
        ))}

        <div className="plan-discard-row" style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="button" variant="outline" onClick={() => setDeleteOpen(true)}>
            Delete review
          </Button>
        </div>
      </div>

      <DeleteDialog
        open={deleteOpen}
        title="Delete this review?"
        body="It will be deleted for good and removed from My reviews. Your plan and its Versions are not affected."
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
