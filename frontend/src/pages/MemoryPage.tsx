import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, BookOpen, GitBranch, GitMerge, Search } from 'lucide-react';
import { api } from '../lib/api';
import type { MemoryQueryResponse, RepositoryItem } from '../lib/types';
import { shortSha } from '../lib/format';

type ResultTab = 'docs' | 'graph' | 'prs';

export function MemoryPage() {
  const [params] = useSearchParams();
  const initialRepoId = params.get('repoId') || '';

  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [repoId, setRepoId] = useState(initialRepoId);
  const [queryText, setQueryText] = useState('');
  const [changedFilesInput, setChangedFilesInput] = useState('');
  const [activeTab, setActiveTab] = useState<ResultTab>('docs');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MemoryQueryResponse | null>(null);

  useEffect(() => {
    api
      .getRepositories()
      .then((list) => {
        setRepos(list);
        if (!repoId && list.length > 0) {
          setRepoId(list[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load repositories');
      });
  }, [repoId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!repoId || !queryText.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const changedFiles = changedFilesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const resp = await api.queryMemory(repoId, {
        queryText: queryText.trim(),
        changedFiles,
        limit: 8,
        prLimit: 5,
      });
      setResult(resp);

      if (resp.docs.length === 0 && changedFiles.length > 0) {
        setActiveTab('graph');
      } else {
        setActiveTab('docs');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Memory query failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Memory Explorer</h1>
          <p className="page-subtitle">
            Query Qdrant docs/ADRs, Neo4j AST dependency graphs, and past merged PR summaries.
          </p>
        </div>
      </div>

      <section className="panel">
        <form onSubmit={handleSubmit} className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
                Repository
              </span>
              <select
                className="select"
                value={repoId}
                onChange={(e) => setRepoId(e.target.value)}
                required
              >
                {repos.length === 0 && <option value="">No repositories</option>}
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName} ({r.indexingStatus})
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
                Semantic Query
              </span>
              <input
                type="text"
                className="input"
                placeholder="e.g. JWT signing rules, SQL queries, authentication…"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                required
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1, minWidth: 240 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
                Changed files for Neo4j blast radius (optional, comma-separated)
              </span>
              <input
                type="text"
                className="input mono"
                placeholder="src/auth/jwt.ts, src/core/config.py"
                value={changedFilesInput}
                onChange={(e) => setChangedFilesInput(e.target.value)}
              />
            </label>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || !repoId || !queryText.trim()}
            >
              <Search size={13} />
              <span>{loading ? 'Searching…' : 'Search Memory'}</span>
            </button>
          </div>
        </form>
      </section>

      {error && (
        <div className="banner banner-danger">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(result.degraded || result.graph.degraded) && (
            <div className="banner banner-warn">
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {result.degraded ? `Docs degraded: ${result.reason || 'unavailable'}. ` : ''}
                {result.graph.degraded
                  ? `Graph degraded: ${result.graph.reason || 'unavailable'}.`
                  : ''}
              </span>
            </div>
          )}

          <div className="tabs" style={{ alignSelf: 'flex-start' }}>
            <button
              type="button"
              className={`tab ${activeTab === 'docs' ? 'active' : ''}`}
              onClick={() => setActiveTab('docs')}
            >
              <BookOpen size={13} /> Docs & ADRs ({result.docs.length})
            </button>
            <button
              type="button"
              className={`tab ${activeTab === 'graph' ? 'active' : ''}`}
              onClick={() => setActiveTab('graph')}
            >
              <GitBranch size={13} /> Graph ({result.graph.impactedFiles.length})
            </button>
            <button
              type="button"
              className={`tab ${activeTab === 'prs' ? 'active' : ''}`}
              onClick={() => setActiveTab('prs')}
            >
              <GitMerge size={13} /> Past PRs ({result.prSummaries.length})
            </button>
          </div>

          {activeTab === 'docs' && (
            <div className="finding-list">
              {result.docs.length === 0 ? (
                <div className="panel">
                  <div className="empty">
                    <div className="empty-title">No matching docs found</div>
                    <div className="empty-desc">
                      Make sure this repository has been indexed and try a broader query.
                    </div>
                  </div>
                </div>
              ) : (
                result.docs.map((doc) => (
                  <article key={doc.id} className="finding">
                    <div className="finding-head">
                      <div className="toolbar">
                        <span className="badge badge-accent">{doc.kind}</span>
                        <span className="finding-location">
                          {doc.path}
                          {doc.heading ? ` > ${doc.heading}` : ''}
                        </span>
                      </div>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        score {doc.score.toFixed(3)} · {shortSha(doc.sha)}
                      </span>
                    </div>
                    <div className="finding-body">
                      <pre className="code-block">{doc.text}</pre>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {activeTab === 'graph' && (
            <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <section className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">
                    Impacted Callers ({result.graph.totalImpactedCount})
                  </h3>
                </div>
                <div className="panel-body">
                  {result.graph.impactedFiles.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                      No non-test callers found. Pass changed files above to query Neo4j.
                    </span>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {result.graph.impactedFiles.map((file) => (
                        <li key={file} className="mono" style={{ fontSize: 12 }}>
                          {file}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">
                    Dependencies ({result.graph.dependencies.length})
                  </h3>
                </div>
                <div className="panel-body">
                  {result.graph.dependencies.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                      No internal dependencies detected.
                    </span>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {result.graph.dependencies.map((file) => (
                        <li key={file} className="mono" style={{ fontSize: 12 }}>
                          {file}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="panel">
                <div className="panel-header">
                  <h3 className="panel-title">
                    Related Tests ({result.graph.relatedTests.length})
                  </h3>
                </div>
                <div className="panel-body">
                  {result.graph.relatedTests.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                      No test files directly import these changed files.
                    </span>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {result.graph.relatedTests.map((file) => (
                        <li key={file} className="mono" style={{ fontSize: 12 }}>
                          {file}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'prs' && (
            <div className="finding-list">
              {result.prSummaries.length === 0 ? (
                <div className="panel">
                  <div className="empty">
                    <div className="empty-title">No merged PR summaries yet</div>
                    <div className="empty-desc">
                      Summaries are automatically indexed when pull requests are merged on GitHub.
                    </div>
                  </div>
                </div>
              ) : (
                result.prSummaries.map((pr) => (
                  <article key={pr.id} className="finding">
                    <div className="finding-head">
                      <div className="toolbar">
                        <span className="badge badge-ok">PR #{pr.prNumber}</span>
                        <span style={{ fontWeight: 500 }}>{pr.title || 'Untitled PR'}</span>
                      </div>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        score {pr.score.toFixed(3)} · {shortSha(pr.mergedSha)}
                      </span>
                    </div>
                    <div className="finding-body">
                      <pre className="code-block">{pr.summary}</pre>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}

