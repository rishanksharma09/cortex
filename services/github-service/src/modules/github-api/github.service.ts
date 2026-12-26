import { getOctokitForInstallation } from '../../infrastructure/github/github.client.js';
import { GithubAPIError } from '../../core/errors/index.js';
import logger from '../../utils/logger.js';
import type { ReviewFinding, ReviewReport } from '../pipeline/pipeline.schemas.js';

const MAX_INLINE_COMMENTS = 50;

const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  INFO: 4,
};

const SEVERITY_BADGE: Record<string, string> = {
  CRITICAL: '🔴 CRITICAL',
  HIGH: '🟠 HIGH',
  MEDIUM: '🟡 MEDIUM',
  LOW: '🔵 LOW',
  INFO: '⚪ INFO',
};

interface InlineReviewComment {
  path: string;
  line: number;
  side: 'RIGHT';
  body: string;
}

export interface PublishReviewParams {
  installationId: number;
  repoFullName: string;
  prNumber: number;
  report: ReviewReport;
}

export interface PublishReviewResult {
  githubReviewId: number;
  inlineCommentsCount: number;
  summaryFindingsCount: number;
}

/**
 * Normalizes file paths emitted by AI agents so they match GitHub PR filenames.
 */
function normalizePath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^b\//, '')
    .replace(/^\/+/, '');
}

/**
 * Parses a unified diff patch and returns all valid right-side (new file) line numbers.
 */
function extractRightSideLines(patch: string): Set<number> {
  const validLines = new Set<number>();
  const lines = patch.split('\n');
  let newLine: number | null = null;

  for (const line of lines) {
    const hunkHeader = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunkHeader && hunkHeader[1] !== undefined) {
      newLine = parseInt(hunkHeader[1], 10);
      continue;
    }

    if (newLine === null) {
      continue;
    }

    if (line.startsWith('+') && !line.startsWith('+++')) {
      validLines.add(newLine);
      newLine += 1;
    } else if (line.startsWith(' ')) {
      validLines.add(newLine);
      newLine += 1;
    }
    // Deletions ('-') and '\ No newline at end of file' do not advance newLine.
  }

  return validLines;
}

function formatEvidence(finding: ReviewFinding): string {
  if (!finding.evidence || finding.evidence.length === 0) {
    return '';
  }

  const lines = finding.evidence
    .filter((ev) => ev.description.trim().length > 0)
    .map((ev) => `- \`${ev.type}\`: ${ev.description}`);

  if (lines.length === 0) {
    return '';
  }

  return `\n\n**Evidence:**\n${lines.join('\n')}`;
}

function formatInlineComment(finding: ReviewFinding): string {
  const severity = SEVERITY_BADGE[finding.severity.toUpperCase()] ?? finding.severity;
  const confidencePct = Math.round(finding.confidence * 100);

  return [
    `**${severity}** · \`${finding.agent_type}\` · Confidence: ${confidencePct}%`,
    '',
    finding.recommendation + formatEvidence(finding),
  ].join('\n');
}

function formatSummaryFinding(finding: ReviewFinding): string {
  const severity = SEVERITY_BADGE[finding.severity.toUpperCase()] ?? finding.severity;
  const location =
    finding.line !== null && finding.line !== undefined
      ? `\`${finding.file}:${finding.line}\``
      : `\`${finding.file}\``;
  const confidencePct = Math.round(finding.confidence * 100);

  return [
    `#### ${severity} — ${location} (\`${finding.agent_type}\`, ${confidencePct}%)`,
    finding.recommendation + formatEvidence(finding),
  ].join('\n');
}

function getRiskLabel(riskScore: number): string {
  if (riskScore >= 75) return '🔴 High Risk';
  if (riskScore >= 40) return '🟡 Moderate Risk';
  return '🟢 Low Risk';
}

function buildSummaryBody(
  report: ReviewReport,
  summaryFindings: ReviewFinding[],
  inlineCount: number
): string {
  const counts = new Map<string, number>();
  for (const finding of report.findings) {
    const sev = finding.severity.toUpperCase();
    counts.set(sev, (counts.get(sev) ?? 0) + 1);
  }

  const countParts = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']
    .map((sev) => ({ sev, count: counts.get(sev) ?? 0 }))
    .filter(({ count }) => count > 0)
    .map(({ sev, count }) => `**${count}** ${sev}`);

  const lines: string[] = [
    `## 🤖 Cortex AI Code Review`,
    '',
    `**Risk Score:** ${report.risk_score}/100 (${getRiskLabel(report.risk_score)})`,
    `**Findings:** ${report.findings.length}${countParts.length > 0 ? ` (${countParts.join(' · ')})` : ''}`,
    '',
    report.summary,
  ];

  if (inlineCount > 0) {
    lines.push('', `_${inlineCount} finding${inlineCount === 1 ? '' : 's'} posted as inline comment${inlineCount === 1 ? '' : 's'} on the diff._`);
  }

  if (summaryFindings.length > 0) {
    lines.push('', '### Additional Findings', '');
    for (const finding of summaryFindings) {
      lines.push(formatSummaryFinding(finding), '');
    }
  }

  lines.push('---', `<sub>Job ID: \`${report.review_job_id}\`</sub>`);

  return lines.join('\n');
}

function sortBySeverity(findings: ReviewFinding[]): ReviewFinding[] {
  return [...findings].sort((a, b) => {
    const rankA = SEVERITY_ORDER[a.severity.toUpperCase()] ?? 99;
    const rankB = SEVERITY_ORDER[b.severity.toUpperCase()] ?? 99;
    return rankA - rankB;
  });
}

function isUnprocessableEntityError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status?: unknown }).status === 422
  );
}

export class GithubService {
  static async publishPullRequestReview(params: PublishReviewParams): Promise<PublishReviewResult> {
    const { installationId, repoFullName, prNumber, report } = params;
    const parts = repoFullName.split('/');
    const owner = parts[0];
    const repo = parts[1];

    if (!owner || !repo || parts.length !== 2) {
      throw new GithubAPIError(`Invalid repository full name: ${repoFullName}`);
    }

    const octokit = getOctokitForInstallation(installationId);

    try {
      // 1. Fetch current PR head SHA so the review anchors to the latest commit.
      const { data: pullRequest } = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: prNumber,
      });
      const commitId = pullRequest.head.sha;

      // 2. Fetch all changed files + patches to map inline comments to valid diff lines.
      const changedFiles = await octokit.paginate(octokit.rest.pulls.listFiles, {
        owner,
        repo,
        pull_number: prNumber,
        per_page: 100,
      });

      const validLinesByFile = new Map<string, Set<number>>();
      const canonicalPathByNormalized = new Map<string, string>();

      for (const file of changedFiles) {
        const normalized = normalizePath(file.filename);
        canonicalPathByNormalized.set(normalized, file.filename);
        if (file.patch) {
          validLinesByFile.set(file.filename, extractRightSideLines(file.patch));
        }
      }

      // 3. Partition findings into inline diff comments vs summary-only findings.
      const sortedFindings = sortBySeverity(report.findings);
      const inlineComments: InlineReviewComment[] = [];
      const summaryFindings: ReviewFinding[] = [];

      for (const finding of sortedFindings) {
        const canonicalPath = canonicalPathByNormalized.get(normalizePath(finding.file));
        const validLines = canonicalPath ? validLinesByFile.get(canonicalPath) : undefined;
        const canPostInline =
          canonicalPath !== undefined &&
          finding.line !== null &&
          finding.line !== undefined &&
          validLines !== undefined &&
          validLines.has(finding.line) &&
          inlineComments.length < MAX_INLINE_COMMENTS;

        if (canPostInline) {
          inlineComments.push({
            path: canonicalPath,
            line: finding.line as number,
            side: 'RIGHT',
            body: formatInlineComment(finding),
          });
        } else {
          summaryFindings.push(finding);
        }
      }

      const body = buildSummaryBody(report, summaryFindings, inlineComments.length);

      // 4. Submit review (falling back to summary-only if GitHub rejects inline positions with 422).
      try {
        const reviewPayload = {
          owner,
          repo,
          pull_number: prNumber,
          commit_id: commitId,
          event: 'COMMENT' as const,
          body,
          ...(inlineComments.length > 0 ? { comments: inlineComments } : {}),
        };

        const { data: review } = await octokit.rest.pulls.createReview(reviewPayload);

        return {
          githubReviewId: review.id,
          inlineCommentsCount: inlineComments.length,
          summaryFindingsCount: summaryFindings.length,
        };
      } catch (error) {
        if (inlineComments.length > 0 && isUnprocessableEntityError(error)) {
          logger.warn(
            { err: error, repoFullName, prNumber, inlineCount: inlineComments.length },
            'GitHub rejected inline comments with 422; retrying as summary-only review'
          );

          const fallbackBody = buildSummaryBody(report, sortedFindings, 0);
          const { data: review } = await octokit.rest.pulls.createReview({
            owner,
            repo,
            pull_number: prNumber,
            commit_id: commitId,
            event: 'COMMENT',
            body: fallbackBody,
          });

          return {
            githubReviewId: review.id,
            inlineCommentsCount: 0,
            summaryFindingsCount: sortedFindings.length,
          };
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof GithubAPIError) {
        throw error;
      }
      throw new GithubAPIError(
        `Failed to publish review to ${repoFullName}#${prNumber}`,
        error instanceof Error ? error.message : String(error)
      );
    }
  }
}

