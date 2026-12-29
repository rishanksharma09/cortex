import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Database, RefreshCw, Search } from 'lucide-react';
import { api } from '../lib/api';
import type { IndexResult, RepositoryItem } from '../lib/types';
import { formatRelativeTime, shortSha, statusBadgeClass } from '../lib/format';

export function RepositoriesPage() {
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [indexingId, setIndexingId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<IndexResult | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.getRepositories();
      setRepos(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load repositories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleIndex = async (repoId: string) => {
    setIndexingId(repoId);
    setError(null);
    setLastResult(null);
    try {
      const result = await api.triggerIndex(repoId);
      setLastResult(result);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Indexing request failed');
    } finally {
      setIndexingId(null);
    }
  };

  const filtered = repos.filter((r) =>
    r.fullName.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Repositories</h1>
          <p className="page-subtitle">
            Manage Qdrant docs indexing and Neo4j AST dependency graphs for connected repositories.
          </p>
        </div>
        <div className="toolbar">
          <div style={{ position: 'relative' }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className="input"
              placeholder="Filter repositories…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 30, width: 220 }}
            />
          </div>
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

      {lastResult && (
        <div className={`banner ${lastResult.graphDegraded ? 'banner-warn' : 'banner-ok'}`}>
          <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Indexed <strong>{lastResult.fullName}</strong> at{' '}
            <code className="mono">{shortSha(lastResult.lastIndexedSha)}</code> —{' '}
            {lastResult.filesProcessed} doc file(s), {lastResult.chunksIndexed} chunk(s),{' '}
            {lastResult.codeFilesIndexed} code file(s), {lastResult.importEdgesIndexed} import
            edge(s).
            {lastResult.graphDegraded && lastResult.graphError
              ? ` (Graph degraded: ${lastResult.graphError})`
              : ''}
          </span>
        </div>
      )}

      <section className="panel">
        {loading ? (
          <div className="empty">Loading repositories…</div>
        ) : filtered.length === 0 ? (
          <div className="empty">
            <div className="empty-title">No matching repositories</div>
            <div className="empty-desc">
              {repos.length === 0
                ? 'Install the Cortex GitHub App on a repository to connect it.'
                : 'Try adjusting your search filter.'}
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Index Status</th>
                  <th>Reviews</th>
                  <th>Latest Activity</th>
                  <th>Installation</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((repo) => (
                  <tr key={repo.id}>
                    <td>
                      <Link
                        to={`/repositories/${repo.id}`}
                        style={{ fontWeight: 500, color: 'var(--text)' }}
                      >
                        {repo.fullName}
                      </Link>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        id:{repo.id}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${statusBadgeClass(repo.indexingStatus)}`}>
                        <span className="dot" />
                        {repo.indexingStatus}
                      </span>
                    </td>
                    <td className="tabular">{repo.totalReviews}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {repo.latestJob ? (
                        <Link to={`/reviews/${repo.latestJob.id}`}>
                          <span className="mono">#{repo.latestJob.prNumber}</span> ·{' '}
                          {formatRelativeTime(repo.latestJob.updatedAt)}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {repo.installationId}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                        <Link
                          to={`/memory?repoId=${encodeURIComponent(repo.id)}`}
                          className="btn btn-sm"
                        >
                          <Database size={12} />
                          <span>Memory</span>
                        </Link>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={indexingId === repo.id}
                          onClick={() => void handleIndex(repo.id)}
                        >
                          <RefreshCw size={12} className={indexingId === repo.id ? 'spin' : ''} />
                          <span>{indexingId === repo.id ? 'Indexing…' : 'Index'}</span>
                        </button>
                      </div>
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

