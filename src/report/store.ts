import { useSyncExternalStore } from 'react';

export type TestStatus = 'idle' | 'running' | 'pass' | 'warn' | 'fail' | 'skipped';

export interface TestResult {
  status: TestStatus;
  summary: string;
  data?: unknown;
  answers?: Record<string, string>;
}

export interface ReportEvent {
  /** ms since page load (performance.now()). */
  t: number;
  source: string;
  name: string;
  detail?: unknown;
}

export interface ReportState {
  tests: Readonly<Record<string, TestResult>>;
  events: readonly ReportEvent[];
}

const EMPTY: TestResult = { status: 'idle', summary: '' };

let state: ReportState = { tests: {}, events: [] };
const listeners = new Set<() => void>();

function emit(next: ReportState): void {
  state = next;
  listeners.forEach((l) => l());
}

function getState(): ReportState {
  return state;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Merge a partial result into a test. */
function update(id: string, patch: Partial<TestResult>): void {
  const prev = state.tests[id] ?? EMPTY;
  emit({ ...state, tests: { ...state.tests, [id]: { ...prev, ...patch } } });
}

function setAnswer(id: string, key: string, value: string): void {
  const prev = state.tests[id] ?? EMPTY;
  emit({
    ...state,
    tests: { ...state.tests, [id]: { ...prev, answers: { ...prev.answers, [key]: value } } },
  });
}

function logEvent(source: string, name: string, detail?: unknown): void {
  const e: ReportEvent = { t: Math.round(performance.now() * 10) / 10, source, name };
  if (detail !== undefined) e.detail = detail;
  emit({ ...state, events: [...state.events, e] });
}

function reset(): void {
  emit({ tests: {}, events: [] });
}

export const reportStore = { getState, subscribe, update, setAnswer, logEvent, reset };

export function useReportState(): ReportState {
  return useSyncExternalStore(subscribe, getState);
}

export function useTestResult(id: string): TestResult {
  const s = useReportState();
  return s.tests[id] ?? EMPTY;
}
