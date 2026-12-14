import type { ReportState } from './store.ts';

export const REPO = 'm0tive/two-beat';
export const ISSUE_BODY_LIMIT = 7000;

export interface BuildInfo {
  buildTime: string;
  commit: string;
}

export interface Report {
  schemaVersion: 1;
  app: 'two-beat-diagnostics';
  buildTime: string;
  commit: string;
  createdAt: string;
  tests: ReportState['tests'];
  events: ReportState['events'];
}

export function buildReport(state: ReportState, info: BuildInfo, now: Date = new Date()): Report {
  return {
    schemaVersion: 1,
    app: 'two-beat-diagnostics',
    buildTime: info.buildTime,
    commit: info.commit,
    createdAt: now.toISOString(),
    tests: state.tests,
    events: state.events,
  };
}

export function reportToJson(report: Report): string {
  return JSON.stringify(report, null, 2);
}

/** Phone model typed by the tester in the notes test, or ''. */
export function phoneModel(report: Report): string {
  const d = report.tests['notes']?.data;
  if (d && typeof d === 'object' && 'phoneModel' in d) {
    const m = (d as { phoneModel?: unknown }).phoneModel;
    if (typeof m === 'string') return m.trim();
  }
  return '';
}

/** Short human-readable digest, one line per test. */
export function summarise(report: Report): string {
  const lines = Object.entries(report.tests).map(
    ([id, r]) => `- ${id}: ${r.status}${r.summary ? ` (${r.summary})` : ''}`,
  );
  return lines.join('\n');
}

export function issueTitle(report: Report): string {
  const model = phoneModel(report);
  return `Device report: ${model || 'unknown phone'}`;
}

export function fence(text: string): string {
  return '```json\n' + text + '\n```';
}

/** Length once URL-encoded: the limit applies to the link, not the raw text. */
const encodedLength = (s: string): number => encodeURIComponent(s).length;

/** Issue body: full fenced JSON when small enough, otherwise a trimmed summary. */
export function buildIssueBody(report: Report, limit: number = ISSUE_BODY_LIMIT): string {
  const full = fence(reportToJson(report));
  if (encodedLength(full) <= limit) return full;
  const compact = fence(JSON.stringify({ ...report, events: undefined }));
  if (encodedLength(compact) <= limit) return compact;
  const head =
    `Phone: ${phoneModel(report) || 'unknown'}\n` +
    `Build: ${report.commit} (${report.buildTime})\n\n` +
    `**Summary**\n${summarise(report)}\n\n` +
    `_Report was too long for a link. Paste full report from clipboard below:_\n\n`;
  const body = head + '```json\n\n```';
  if (encodedLength(body) <= limit) return body;
  let cut = body.slice(0, limit);
  while (cut.length > 0 && encodedLength(cut + '...') > limit) cut = cut.slice(0, -100);
  return cut + '...';
}

export function buildIssueUrl(report: Report, limit: number = ISSUE_BODY_LIMIT): string {
  const params = new URLSearchParams({
    title: issueTitle(report),
    body: buildIssueBody(report, limit),
  });
  // GitHub accepts %20 and +, but encodeURIComponent style is the safest.
  return `https://github.com/${REPO}/issues/new?${params.toString().replace(/\+/g, '%20')}`;
}

export function isTrimmed(report: Report, limit: number = ISSUE_BODY_LIMIT): boolean {
  return !buildIssueBody(report, limit).includes('"events"');
}
