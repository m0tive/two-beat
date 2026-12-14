import { buildIssueUrl, reportToJson, type Report } from './build.ts';

export async function copyReport(report: Report): Promise<boolean> {
  const text = reportToJson(report);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for older/insecure contexts.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}

export function canShareText(): boolean {
  return typeof navigator.share === 'function';
}

export async function shareReport(report: Report): Promise<boolean> {
  try {
    await navigator.share({ title: 'Two Beat device report', text: reportToJson(report) });
    return true;
  } catch {
    return false;
  }
}

export function openIssue(report: Report): void {
  window.open(buildIssueUrl(report), '_blank', 'noopener');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadReport(report: Report): void {
  downloadBlob(new Blob([reportToJson(report)], { type: 'application/json' }), 'report.json');
}
