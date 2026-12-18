/**
 * Pulling the guest's report over the data channel. Pure helpers: split a report into
 * messages small enough for any browser, reassemble them defensively, and combine both sides.
 * The incoming text comes from the network: it is only ever parsed as JSON and shown as text.
 */

/** Largest report accepted, in characters of compact JSON. */
export const MAX_REPORT_CHARS = 256 * 1024;
/** Characters per message (Safari's data channel limit is about 64 KB; stay well below it). */
export const CHUNK_CHARS = 12 * 1024;
const MAX_PARTS = Math.ceil(MAX_REPORT_CHARS / CHUNK_CHARS) + 1;

export interface ReportPart {
  id: number;
  i: number;
  n: number;
  data: string;
}

/** Splits text into numbered parts; null when it is over the size cap. */
export function chunkReport(id: number, text: string): ReportPart[] | null {
  if (text.length > MAX_REPORT_CHARS) return null;
  const n = Math.max(1, Math.ceil(text.length / CHUNK_CHARS));
  const parts: ReportPart[] = [];
  for (let i = 0; i < n; i++) {
    parts.push({ id, i, n, data: text.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS) });
  }
  return parts;
}

export type AssembleResult =
  { status: 'partial' } | { status: 'done'; text: string } | { status: 'error'; reason: string };

/** Collects the parts of one report. Ignores parts for other request ids; rejects bad shapes. */
export class ReportAssembler {
  private parts = new Map<number, string>();
  private n = 0;
  private chars = 0;
  constructor(readonly id: number) {}

  add(p: unknown): AssembleResult {
    if (!p || typeof p !== 'object') return { status: 'error', reason: 'malformed part' };
    const { id, i, n, data } = p as Record<string, unknown>;
    if (id !== this.id) return { status: 'partial' };
    if (
      typeof i !== 'number' ||
      typeof n !== 'number' ||
      typeof data !== 'string' ||
      !Number.isInteger(i) ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > MAX_PARTS ||
      i < 0 ||
      i >= n ||
      data.length > CHUNK_CHARS
    ) {
      return { status: 'error', reason: 'malformed part' };
    }
    if (this.n && this.n !== n) return { status: 'error', reason: 'inconsistent part count' };
    this.n = n;
    if (!this.parts.has(i)) {
      this.chars += data.length;
      if (this.chars > MAX_REPORT_CHARS) return { status: 'error', reason: 'report too large' };
      this.parts.set(i, data);
    }
    if (this.parts.size < n) return { status: 'partial' };
    let text = '';
    for (let k = 0; k < n; k++) text += this.parts.get(k) ?? '';
    return { status: 'done', text };
  }
}

export type ParsedReport =
  { ok: true; value: Record<string, unknown> } | { ok: false; error: string };

/** Accepts only a JSON object that looks like a link report. */
export function parseGuestReport(text: string): ParsedReport {
  if (text.length > MAX_REPORT_CHARS) return { ok: false, error: 'report too large' };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not valid JSON' };
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'not an object' };
  if ((v as { app?: unknown }).app !== 'two-beat-link') {
    return { ok: false, error: 'not a Two Beat link report' };
  }
  return { ok: true, value: v as Record<string, unknown> };
}

/** One JSON with both phones, clearly labelled. Either side may be missing. */
export function combineReports(host: unknown, guest: unknown): string {
  return JSON.stringify(
    { app: 'two-beat-link-pair', schemaVersion: 1, host, guest: guest ?? null },
    null,
    2,
  );
}
