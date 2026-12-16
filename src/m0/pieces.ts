// The pieces M0 can rehearse. A piece with a `reference` can also take its word times from a recorded
// reading (see reference.ts); Hamlet only has the beat grid.
import { HAMLET, SONNET_18 } from './chart.ts';
import type { Chart } from './types.ts';

export type PieceId = 'hamlet-3-1' | 'sonnet-18';

export interface ReferenceSource {
  /** Alignment JSON and audio clip, served from public/ at the app's base path. */
  jsonPath: string;
  audioPath: string;
  /** Shown under the Listen button. */
  credit: string;
}

export interface Piece {
  id: PieceId;
  label: string;
  chart: Chart;
  reference: ReferenceSource | null;
}

export const PIECES: readonly Piece[] = [
  { id: 'hamlet-3-1', label: 'Hamlet: To be, or not to be', chart: HAMLET, reference: null },
  {
    id: 'sonnet-18',
    label: 'Sonnet 18: Shall I compare thee',
    chart: SONNET_18,
    reference: {
      jsonPath: 'reference/sonnet-18/sonnet-18-klett.json',
      audioPath: 'reference/sonnet-18/sonnet-18-klett.mp3',
      credit: 'Reading: Elizabeth Klett, LibriVox (public domain)',
    },
  },
];

export const DEFAULT_PIECE: PieceId = 'hamlet-3-1';

export function pieceById(id: string): Piece {
  return PIECES.find((p) => p.id === id) ?? (PIECES[0] as Piece);
}

export function isPieceId(v: unknown): v is PieceId {
  return PIECES.some((p) => p.id === v);
}

/** URL of a file under public/, honouring the Vite base path. */
export function publicUrl(path: string, base: string = import.meta.env.BASE_URL): string {
  return `${base.replace(/\/?$/, '/')}${path.replace(/^\//, '')}`;
}
