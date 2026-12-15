import { micErrorAdvice, micErrorInfo } from '../../diagnostics/verdicts.ts';
import { errorMessage } from '../../diagnostics/util.ts';

export function micErrorText(e: unknown): string {
  const info = micErrorInfo(e);
  if (!info) return errorMessage(e);
  const advice = micErrorAdvice(info);
  return (
    `Failed at ${info.stage}: ${info.name}${info.message ? ` (${info.message})` : ''}.` +
    (advice ? ` ${advice}` : '')
  );
}
