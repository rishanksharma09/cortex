import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Database, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { IndexResult, RepositoryItem, ReviewJob } from '../lib/types';
import {
  formatRelativeTime,
  jobStatusLabel,
  shortSha,
  statusBadgeClass,
} from '../lib/format';

export function RepositoryDetailPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const [repo, setRepo] = useState<RepositoryItem | null>(null);
  const [jobs, setJobs] = useState<ReviewJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [indexing, setIndexing] = useState(false);
  const [indexResult, setIndexResult] = useState<IndexResult | null>(null);

  const load = useCallback(async () => {
    if (!repoId) return;
    setError(null);
    try {
      const [repoData, jobsData] = await Promise.all([
        api.getRepository(repoId),
        api.getReviews({ repoId, page: 1, limit: 50 }),
      ]);
      setRepo(repoData);
      setJobs(jobsData.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load repository');
    } finally {
      setLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleIndex = async () => {
    if (!repoId) return;
    setIndexing(true);
    setError(null);
    setIndexResult(null);
    try {
      const result = await api.triggerIndex(repoId);
      setIndexResult(result);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to index repository');
    } finally {
      setIndexing(false);
    }
  };

  if (loading) {
    return <div className="empty">Loading repository…</div>;
  }

  return (
    <>
      <div>
        <Link to="/repositories" className="btn btn-sm btn-ghost" style={{ marginBottom: 10 }}>
          <ArrowLeft size={13} />
          <span>Back to Repositories</span>
        </Link>

        <div className="page-head">
          <div>
            <h1 className="page-title">{repo?.fullName || `Repository ${repoId}`}</h1>
            <p className="page-subtitle mono" style={{ fontSize: 12 }}>
              repoId: {repo?.id ?? repoId} · installationId: {repo?.installationId ?? '—'}
            </p>
          </div>
          <div className="toolbar">
            {repo && (
              <span className={`badge ${statusBadgeClass(repo.indexingStatus)}`}>
                <span className="dot" />
                {repo.indexingStatus}
              </span>
            )}
            <Link
              to={`/memory?repoId=${encodeURIComponent(repoId || '')}`}
              className="btn"
            >
              <Database size={13} />
              <span>Explore Memory</span>
            </Link>
            <button
              type="button"
              className="btn btn-primary"
              disabled={indexing}
              onClick={() => void handleIndex()}
            >
              <RefreshCw size={13} className={indexing ? 'spin' : ''} />
              <span>{indexing ? 'Indexing…' : 'Re-index Repo'}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="banner banner-danger">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      {indexResult && (
        <div className={`banner ${indexResult.graphDegraded ? 'banner-warn' : 'banner-ok'}`}>
          <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Completed at <code className="mono">{shortSha(indexResult.lastIndexedSha)}</code> —{' '}
            {indexResult.filesProcessed} doc file(s), {indexResult.chunksIndexed} chunk(s),{' '}
            {indexResult.staleDeleted} stale removed, {indexResult.codeFilesIndexed} code file(s),{' '}
            {indexResult.importEdgesIndexed} import edge(s).
          </span>
        </div>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Pull Request Review History ({jobs.length})</h2>
        </div>
        {jobs.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No reviews recorded for this repository</div>
            <div className="empty-desc">
              Open a PR on {repo?.fullName || 'this repository'} to run the automated review pipeline.
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>PR</th>
                  <th>Commit</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    className="clickable"
                    onClick={() => navigate(`/reviews/${job.id}`)}
                  >
                    <td className="mono" style={{ fontWeight: 500 }}>
                      #{job.prNumber}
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
                      {formatRelativeTime(job.startedAt)}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatRelativeTime(job.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

