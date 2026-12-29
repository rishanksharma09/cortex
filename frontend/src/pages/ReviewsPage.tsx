import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, RotateCcw } from 'lucide-react';
import { api } from '../lib/api';
import type { RepositoryItem, ReviewJob } from '../lib/types';
import {
  formatRelativeTime,
  jobStatusLabel,
  shortSha,
  statusBadgeClass,
} from '../lib/format';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'CREATED', label: 'Queued' },
  { value: 'GATHERING_CONTEXT_COMPLETE', label: 'Context Ready' },
  { value: 'TOOLS_COMPLETE', label: 'Tools Done' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'FAILED', label: 'Failed' },
];

export function ReviewsPage() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<ReviewJob[]>([]);
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [repoFilter, setRepoFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [jobsResp, repoList] = await Promise.all([
        api.getReviews({
          ...(repoFilter ? { repoId: repoFilter } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
          page,
          limit: 20,
        }),
        api.getRepositories(),
      ]);
      setJobs(jobsResp.data);
      setTotal(jobsResp.meta.total);
      setTotalPages(Math.max(1, jobsResp.meta.totalPages));
      setRepos(repoList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reviews');
    } finally {
      setLoading(false);
    }
  }, [page, repoFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  // Auto-poll every 6s when any displayed job is still in flight.
  useEffect(() => {
    const hasActive = jobs.some(
      (j) =>
        j.status === 'CREATED' ||
        j.status === 'GATHERING_CONTEXT_COMPLETE' ||
        j.status === 'TOOLS_COMPLETE'
    );
    if (!hasActive) return;
    const timer = window.setInterval(() => void load(), 6000);
    return () => window.clearInterval(timer);
  }, [jobs, load]);

  const handleRetry = async (e: React.MouseEvent, jobId: string) => {
    e.stopPropagation();
    setRetryingId(jobId);
    setError(null);
    try {
      await api.retryReview(jobId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry review job');
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Reviews</h1>
          <p className="page-subtitle">
            {total} total review job{total === 1 ? '' : 's'} tracked in workflow-service.
          </p>
        </div>
        <div className="toolbar">
          <select
            className="select"
            value={repoFilter}
            onChange={(e) => {
              setRepoFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All repositories</option>
            {repos.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fullName}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="banner banner-danger">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      <section className="panel">
        {loading ? (
          <div className="empty">Loading reviews…</div>
        ) : jobs.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No review jobs match your filters</div>
            <div className="empty-desc">
              Try clearing filters or open a pull request on a connected repository.
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Repository / PR</th>
                  <th>Commit</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    className="clickable"
                    onClick={() => navigate(`/reviews/${job.id}`)}
                  >
                    <td>
                      <div style={{ fontWeight: 500 }}>{job.repository.fullName}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        PR #{job.prNumber} · {job.id.slice(0, 8)}
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {shortSha(job.commitSha)}
                    </td>
                    <td>
                      <span className={`badge ${statusBadgeClass(job.status)}`}>
                        <span className="dot" />
                        {jobStatusLabel(job.status)}
                      </span>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatRelativeTime(job.updatedAt)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={retryingId === job.id}
                        onClick={(e) => void handleRetry(e, job.id)}
                      >
                        <RotateCcw size={12} className={retryingId === job.id ? 'spin' : ''} />
                        <span>Retry</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div
            className="panel-header"
            style={{ borderTop: '1px solid var(--border)', borderBottom: 'none' }}
          >
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Page {page} of {totalPages}
            </span>
            <div className="toolbar">
              <button
                type="button"
                className="btn btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft size={13} /> Prev
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

