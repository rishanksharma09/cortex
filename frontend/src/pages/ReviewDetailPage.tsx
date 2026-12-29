import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  EyeOff,
  FileCode2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { FeedbackAction, ReviewFinding, ReviewJob, ReviewReport } from '../lib/types';
import {
  formatRelativeTime,
  jobStatusLabel,
  riskColor,
  riskLabel,
  severityBadgeClass,
  shortSha,
  statusBadgeClass,
} from '../lib/format';

const LIFECYCLE_STEPS = [
  { key: 'CREATED', label: '1. Job Created' },
  { key: 'GATHERING_CONTEXT_COMPLETE', label: '2. Context + RAG' },
  { key: 'TOOLS_COMPLETE', label: '3. Static Analysis' },
  { key: 'COMPLETED', label: '4. AI Review Ready' },
] as const;

const SEVERITIES = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
const AGENTS = ['ALL', 'SECURITY', 'ARCHITECTURE', 'TESTING'];

function getStepState(jobStatus: ReviewJob['status'], stepIndex: number): string {
  const order = ['CREATED', 'GATHERING_CONTEXT_COMPLETE', 'TOOLS_COMPLETE', 'COMPLETED'];
  if (jobStatus === 'FAILED') {
    return stepIndex === 0 ? 'failed' : '';
  }
  const currentIdx = order.indexOf(jobStatus);
  if (jobStatus === 'COMPLETED') return 'done';
  if (stepIndex < currentIdx) return 'done';
  if (stepIndex === currentIdx) return 'current';
  return '';
}

function evidenceBadgeClass(type: string): string {
  const t = type.toUpperCase();
  if (t.includes('REPO_DOC') || t.includes('ADR')) return 'badge-accent';
  if (t.includes('DEPENDENCY') || t.includes('GRAPH')) return 'badge-info';
  if (t.includes('SEMGREP')) return 'badge-orange';
  if (t.includes('PAST_PR')) return 'badge-ok';
  return 'badge-neutral';
}

function FindingCard({ finding }: { finding: ReviewFinding }) {
  const [selectedAction, setSelectedAction] = useState<FeedbackAction | null>(null);
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const sendFeedback = async (action: FeedbackAction, note?: string) => {
    setSubmitting(true);
    setFeedbackError(null);
    try {
      await api.submitFeedback(finding.id, action, note);
      setSelectedAction(action);
      setSavedAt(new Date().toLocaleTimeString());
      if (action !== 'MODIFIED') setShowComment(false);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to save feedback');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article className="finding">
      <div className="finding-head">
        <div className="toolbar">
          <span className={`badge ${severityBadgeClass(finding.severity)}`}>
            {finding.severity.toUpperCase()}
          </span>
          <span className="badge badge-neutral">{finding.agent_type}</span>
          <span className="finding-location">
            {finding.file}
            {finding.line !== null && finding.line !== undefined ? `:${finding.line}` : ''}
          </span>
        </div>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          confidence {Math.round(finding.confidence * 100)}%
        </span>
      </div>

      <div className="finding-body">
        <p className="finding-rec">{finding.recommendation}</p>

        {finding.evidence && finding.evidence.length > 0 && (
          <div className="evidence-box">
            <div className="evidence-label">Evidence</div>
            {finding.evidence.map((ev, idx) => (
              <div key={idx} className="evidence-item">
                <span className={`badge ${evidenceBadgeClass(ev.type)}`}>{ev.type}</span>
                <span>
                  {ev.description}
                  {ev.file ? (
                    <span className="mono" style={{ marginLeft: 6, color: 'var(--text-muted)' }}>
                      ({ev.file}
                      {ev.line ? `:${ev.line}` : ''})
                    </span>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        )}

        {feedbackError && (
          <div className="banner banner-danger" style={{ padding: '7px 10px' }}>
            <AlertCircle size={14} />
            <span>{feedbackError}</span>
          </div>
        )}

        {showComment && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <textarea
              className="textarea"
              placeholder="Optional note or modified guidance for this finding…"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <div className="toolbar">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={submitting}
                onClick={() => void sendFeedback('MODIFIED', comment.trim() || undefined)}
              >
                Save note as Modified
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setShowComment(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="finding-footer">
          <div className="toolbar">
            <button
              type="button"
              className={`btn btn-sm ${selectedAction === 'ACCEPTED' ? 'btn-active-accept' : ''}`}
              disabled={submitting}
              onClick={() => void sendFeedback('ACCEPTED')}
            >
              <Check size={12} /> Accept
            </button>
            <button
              type="button"
              className={`btn btn-sm ${selectedAction === 'REJECTED' ? 'btn-active-reject' : ''}`}
              disabled={submitting}
              onClick={() => void sendFeedback('REJECTED')}
            >
              <X size={12} /> Reject
            </button>
            <button
              type="button"
              className={`btn btn-sm ${selectedAction === 'IGNORED' ? 'btn-active-ignore' : ''}`}
              disabled={submitting}
              onClick={() => void sendFeedback('IGNORED')}
            >
              <EyeOff size={12} /> Ignore
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setShowComment((v) => !v)}
            >
              <MessageSquare size={12} /> Note
            </button>
          </div>

          {selectedAction && savedAt && (
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <CheckCircle2 size={12} style={{ color: 'var(--ok)' }} />
              Recorded {selectedAction} at {savedAt}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

export function ReviewDetailPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const [job, setJob] = useState<ReviewJob | null>(null);
  const [report, setReport] = useState<ReviewReport | null>(null);
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [agentFilter, setAgentFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    if (!jobId) return;
    setError(null);
    try {
      const data = await api.getReviewDetail(jobId);
      setJob(data.job);
      setReport(data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load review report');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll while review is still executing.
  useEffect(() => {
    if (!job || job.status === 'COMPLETED' || job.status === 'FAILED') return;
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [job, load]);

  const handleRetry = async () => {
    if (!jobId) return;
    setRetrying(true);
    setError(null);
    try {
      await api.retryReview(jobId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry review');
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return <div className="empty">Loading review report…</div>;
  }

  const findings = report?.findings ?? [];
  const filteredFindings = findings.filter((f) => {
    const matchSev = severityFilter === 'ALL' || f.severity.toUpperCase() === severityFilter;
    const matchAgent = agentFilter === 'ALL' || f.agent_type.toUpperCase() === agentFilter;
    return matchSev && matchAgent;
  });

  const severityCounts = new Map<string, number>();
  for (const f of findings) {
    const key = f.severity.toUpperCase();
    severityCounts.set(key, (severityCounts.get(key) ?? 0) + 1);
  }

  return (
    <>
      <div>
        <Link to="/reviews" className="btn btn-sm btn-ghost" style={{ marginBottom: 10 }}>
          <ArrowLeft size={13} />
          <span>Back to Reviews</span>
        </Link>

        <div className="page-head">
          <div>
            <h1 className="page-title">
              {job ? `${job.repository.fullName} #${job.prNumber}` : `Review ${jobId}`}
            </h1>
            <p className="page-subtitle mono" style={{ fontSize: 12 }}>
              commit {shortSha(job?.commitSha)} · job {job?.id ?? jobId} · updated{' '}
              {formatRelativeTime(job?.updatedAt)}
            </p>
          </div>
          <div className="toolbar">
            {job && (
              <span className={`badge ${statusBadgeClass(job.status)}`}>
                <span className="dot" />
                {jobStatusLabel(job.status)}
              </span>
            )}
            <button type="button" className="btn" onClick={() => void load()}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={retrying}
              onClick={() => void handleRetry()}
            >
              <RotateCcw size={13} className={retrying ? 'spin' : ''} />
              <span>Retry Review</span>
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

      {job && (
        <div className="stepper">
          {LIFECYCLE_STEPS.map((step, idx) => {
            const state = getStepState(job.status, idx);
            return (
              <div key={step.key} className={`step ${state}`}>
                <span className="dot" />
                <span>{step.label}</span>
              </div>
            );
          })}
        </div>
      )}

      {job?.failReason && (
        <div className="banner banner-danger">
          <AlertCircle size={15} />
          <span>Job failure reason: {job.failReason}</span>
        </div>
      )}

      {!report ? (
        <section className="panel">
          <div className="empty">
            <FileCode2 size={22} style={{ color: 'var(--text-muted)' }} />
            <div className="empty-title">
              {job?.status === 'COMPLETED'
                ? 'No persisted report returned by ai-review-service'
                : 'Review is still running'}
            </div>
            <div className="empty-desc">
              {job?.status === 'COMPLETED'
                ? 'The job finished, but no matching report record was found in PostgreSQL.'
                : 'This view refreshes automatically every 5 seconds while the pipeline runs.'}
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className="two-col">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Consensus Summary</h2>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Generated {formatRelativeTime(report.created_at)}
                </span>
              </div>
              <div className="panel-body">
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>{report.summary}</p>
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Risk Assessment</h2>
                <span
                  className="mono"
                  style={{ fontSize: 12, color: riskColor(report.risk_score), fontWeight: 600 }}
                >
                  {riskLabel(report.risk_score)}
                </span>
              </div>
              <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span
                    className="tabular"
                    style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-0.03em' }}
                  >
                    {report.risk_score}
                  </span>
                  <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>/ 100</span>
                </div>
                <div className="risk-meter">
                  <div
                    className="risk-fill"
                    style={{
                      width: `${Math.min(100, Math.max(0, report.risk_score))}%`,
                      background: riskColor(report.risk_score),
                    }}
                  />
                </div>
                <div className="toolbar">
                  {['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'].map((sev) => {
                    const count = severityCounts.get(sev) ?? 0;
                    if (count === 0) return null;
                    return (
                      <span key={sev} className={`badge ${severityBadgeClass(sev)}`}>
                        {count} {sev}
                      </span>
                    );
                  })}
                  {findings.length === 0 && (
                    <span className="badge badge-ok">0 findings</span>
                  )}
                </div>
              </div>
            </section>
          </div>

          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="page-head" style={{ alignItems: 'center' }}>
              <h2 className="panel-title" style={{ fontSize: 14 }}>
                Findings ({filteredFindings.length} / {findings.length})
              </h2>
              <div className="toolbar">
                <div className="tabs">
                  {SEVERITIES.map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      className={`tab ${severityFilter === sev ? 'active' : ''}`}
                      onClick={() => setSeverityFilter(sev)}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
                <select
                  className="select"
                  value={agentFilter}
                  onChange={(e) => setAgentFilter(e.target.value)}
                >
                  {AGENTS.map((a) => (
                    <option key={a} value={a}>
                      {a === 'ALL' ? 'All agents' : a}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredFindings.length === 0 ? (
              <div className="panel">
                <div className="empty">
                  <div className="empty-title">No findings to display</div>
                  <div className="empty-desc">
                    {findings.length === 0
                      ? 'The review reported zero issues for this pull request.'
                      : 'Adjust the severity or agent filter to view other findings.'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="finding-list">
                {filteredFindings.map((finding) => (
                  <FindingCard key={finding.id} finding={finding} />
                ))}
              </div>
            )}
          </section>

          {report.agent_executions && report.agent_executions.length > 0 && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Agent Executions</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Agent</th>
                      <th>Provider / Model</th>
                      <th>Status</th>
                      <th>Latency</th>
                      <th>Tokens (in / out)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.agent_executions.map((exec, idx) => (
                      <tr key={`${exec.agent_type}-${idx}`}>
                        <td>
                          <span className="badge badge-neutral">{exec.agent_type}</span>
                        </td>
                        <td className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {exec.provider} / {exec.model}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              exec.status === 'SUCCESS' ? 'badge-ok' : 'badge-danger'
                            }`}
                          >
                            {exec.status}
                          </span>
                        </td>
                        <td className="mono tabular" style={{ fontSize: 12 }}>
                          {exec.latency_ms} ms
                        </td>
                        <td className="mono tabular" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {exec.tokens_input} / {exec.tokens_output}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

