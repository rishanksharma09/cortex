import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { RepositoryItem, ReviewJob, ServiceHealth } from '../lib/types';
import {
  formatRelativeTime,
  jobStatusLabel,
  shortSha,
  statusBadgeClass,
} from '../lib/format';

export function OverviewPage() {
  const navigate = useNavigate();
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [jobs, setJobs] = useState<ReviewJob[]>([]);
  const [services, setServices] = useState<ServiceHealth[]>([]);
  const [totalJobs, setTotalJobs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [indexingId, setIndexingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [repoList, jobsResp, healthList] = await Promise.all([
        api.getRepositories(),
        api.getReviews({ page: 1, limit: 8 }),
        api.getSystemServices().catch(() => [] as ServiceHealth[]),
      ]);
      setRepos(repoList);
      setJobs(jobsResp.data);
      setTotalJobs(jobsResp.meta.total);
      setServices(healthList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleIndex = async (repoId: string) => {
    setIndexingId(repoId);
    try {
      await api.triggerIndex(repoId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger indexing');
    } finally {
      setIndexingId(null);
    }
  };

  const indexedCount = repos.filter((r) => r.indexingStatus === 'COMPLETED').length;
  const completedCount = jobs.filter((j) => j.status === 'COMPLETED').length;
  const activeCount = jobs.filter(
    (j) =>
      j.status === 'CREATED' ||
      j.status === 'GATHERING_CONTEXT_COMPLETE' ||
      j.status === 'TOOLS_COMPLETE'
  ).length;
  const servicesUp = services.filter((s) => s.status === 'up').length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="page-subtitle">
            Pull request review pipeline, repository indexing status, and service health.
          </p>
        </div>
        <div className="toolbar">
          <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
          <Link to="/memory" className="btn btn-primary">
            Query Memory
          </Link>
        </div>
      </div>

      {error && (
        <div className="banner banner-danger">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">Repositories</div>
          <div className="kpi-value">{repos.length}</div>
          <div className="kpi-sub">{indexedCount} indexed in Qdrant / Neo4j</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Total Reviews</div>
          <div className="kpi-value">{totalJobs}</div>
          <div className="kpi-sub">{completedCount} completed in recent batch</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Active Pipeline</div>
          <div className="kpi-value">{activeCount}</div>
          <div className="kpi-sub">Queued, context, or tool stage</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Services Healthy</div>
          <div className="kpi-value">
            {services.length > 0 ? `${servicesUp}/${services.length}` : '—'}
          </div>
          <div className="kpi-sub">
            <Link to="/system" style={{ color: 'var(--accent)' }}>
              Inspect health checks
            </Link>
          </div>
        </div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Recent PR Reviews</h2>
            <Link to="/reviews" className="btn btn-sm btn-ghost">
              View all <ArrowRight size={12} />
            </Link>
          </div>
          {loading ? (
            <div className="empty">Loading reviews…</div>
          ) : jobs.length === 0 ? (
            <div className="empty">
              <div className="empty-title">No review jobs yet</div>
              <div className="empty-desc">
                Open a pull request on a connected GitHub repository to trigger the pipeline.
              </div>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pull Request</th>
                    <th>Commit</th>
                    <th>Status</th>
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
                      <td>
                        <div style={{ fontWeight: 500 }}>{job.repository.fullName}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          #{job.prNumber}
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
                      <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                        {formatRelativeTime(job.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Connected Repositories</h2>
            <Link to="/repositories" className="btn btn-sm btn-ghost">
              Manage <ArrowRight size={12} />
            </Link>
          </div>
          {loading ? (
            <div className="empty">Loading repositories…</div>
          ) : repos.length === 0 ? (
            <div className="empty">
              <div className="empty-title">No repositories connected</div>
              <div className="empty-desc">
                Install the GitHub App on a repository to register it in workflow-service.
              </div>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Repository</th>
                    <th>Index</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {repos.slice(0, 6).map((repo) => (
                    <tr key={repo.id}>
                      <td>
                        <Link
                          to={`/repositories/${repo.id}`}
                          style={{ fontWeight: 500, display: 'block' }}
                        >
                          {repo.fullName}
                        </Link>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {repo.totalReviews} review{repo.totalReviews === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${statusBadgeClass(repo.indexingStatus)}`}>
                          <span className="dot" />
                          {repo.indexingStatus}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={indexingId === repo.id}
                          onClick={() => void handleIndex(repo.id)}
                        >
                          {indexingId === repo.id ? (
                            <RefreshCw size={12} className="spin" />
                          ) : (
                            'Index'
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

