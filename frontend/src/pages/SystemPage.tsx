import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { ServiceHealth } from '../lib/types';

const INFRA_LINKS = [
  { name: 'Kafka UI', url: 'http://localhost:8081', desc: 'Topics & consumer groups' },
  { name: 'Qdrant Dashboard', url: 'http://localhost:6333/dashboard', desc: 'Vector collections' },
  { name: 'Neo4j Browser', url: 'http://localhost:7474', desc: 'AST dependency graph' },
  { name: 'Jaeger', url: 'http://localhost:16686', desc: 'Distributed traces' },
  { name: 'Grafana', url: 'http://localhost:3001', desc: 'Metrics & dashboards' },
];

export function SystemPage() {
  const [services, setServices] = useState<ServiceHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const data = await api.getSystemServices();
      setServices(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch service health');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const indexingSvc = services.find((s) => s.name === 'indexing-service');
  const configuredFlags = (indexingSvc?.details?.configured ?? null) as Record<string, boolean> | null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">System Health</h1>
          <p className="page-subtitle">
            Live readiness checks probed via api-gateway across internal Cortex services.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'spin' : ''} />
          <span>Run Checks</span>
        </button>
      </div>

      {error && (
        <div className="banner banner-danger">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      <div className="two-col">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Microservices</h2>
          </div>
          {loading ? (
            <div className="empty">Checking services…</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Status</th>
                    <th>HTTP</th>
                    <th>Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((svc) => (
                    <tr key={svc.name}>
                      <td className="mono" style={{ fontWeight: 500, fontSize: 12.5 }}>
                        {svc.name}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            svc.status === 'up'
                              ? 'badge-ok'
                              : svc.status === 'degraded'
                              ? 'badge-warn'
                              : 'badge-danger'
                          }`}
                        >
                          <span className="dot" />
                          {svc.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="mono tabular" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {svc.httpStatus ?? '—'}
                      </td>
                      <td className="mono tabular" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {svc.latencyMs} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {configuredFlags && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Indexing Integrations</h2>
              </div>
              <div className="panel-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {Object.entries(configuredFlags).map(([key, ready]) => (
                  <span key={key} className={`badge ${ready ? 'badge-ok' : 'badge-warn'}`}>
                    <span className="dot" />
                    {key}: {ready ? 'ready' : 'missing'}
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Local Infrastructure Consoles</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <tbody>
                  {INFRA_LINKS.map((item) => (
                    <tr key={item.name}>
                      <td>
                        <div style={{ fontWeight: 500 }}>{item.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {item.desc}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm"
                        >
                          Open <ExternalLink size={11} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

