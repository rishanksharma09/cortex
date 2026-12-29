import type { IndexingStatus, JobStatus } from './types';

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (Number.isNaN(diffSec)) return '—';
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function shortSha(sha?: string | null): string {
  if (!sha) return '—';
  return sha.slice(0, 7);
}

export function statusBadgeClass(status: JobStatus | IndexingStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'badge-ok';
    case 'FAILED':
      return 'badge-danger';
    case 'PENDING':
      return 'badge-warn';
    case 'INDEXING':
    case 'CREATED':
    case 'GATHERING_CONTEXT_COMPLETE':
    case 'TOOLS_COMPLETE':
      return 'badge-info';
    default:
      return 'badge-neutral';
  }
}

export function jobStatusLabel(status: JobStatus): string {
  switch (status) {
    case 'CREATED':
      return 'Queued';
    case 'GATHERING_CONTEXT_COMPLETE':
      return 'Context Ready';
    case 'TOOLS_COMPLETE':
      return 'Tools Done';
    case 'COMPLETED':
      return 'Completed';
    case 'FAILED':
      return 'Failed';
    default:
      return status;
  }
}

export function severityBadgeClass(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL':
      return 'badge-danger';
    case 'HIGH':
      return 'badge-orange';
    case 'MEDIUM':
      return 'badge-warn';
    case 'LOW':
      return 'badge-info';
    default:
      return 'badge-neutral';
  }
}

export function riskColor(score: number): string {
  if (score >= 75) return 'var(--danger)';
  if (score >= 45) return 'var(--orange)';
  if (score >= 25) return 'var(--warn)';
  return 'var(--ok)';
}

export function riskLabel(score: number): string {
  if (score >= 75) return 'High Risk';
  if (score >= 45) return 'Elevated';
  if (score >= 25) return 'Moderate';
  return 'Low Risk';
}

