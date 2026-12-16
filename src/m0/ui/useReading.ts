// Loads a piece's reference reading (alignment JSON from public/) once and shares it.
import { useEffect, useState } from 'react';
import { isReferenceReading, type ReferenceReading } from '../reference.ts';
import { publicUrl, type Piece } from '../pieces.ts';

const cache = new Map<string, Promise<ReferenceReading>>();

export function loadReading(path: string): Promise<ReferenceReading> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(publicUrl(path))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<unknown>;
      })
      .then((j) => {
        if (!isReferenceReading(j)) throw new Error('not a reference reading');
        return j;
      });
    p.catch(() => cache.delete(path)); // allow a retry
    cache.set(path, p);
  }
  return p;
}

export interface ReadingState {
  reading: ReferenceReading | null;
  error: string | null;
  /** The piece has a reading that is still being fetched. */
  loading: boolean;
}

export function useReading(piece: Piece): ReadingState {
  const path = piece.reference?.jsonPath ?? null;
  const [state, setState] = useState<{
    path: string | null;
    reading: ReferenceReading | null;
    error: string | null;
  }>({ path: null, reading: null, error: null });
  useEffect(() => {
    if (!path) return;
    let live = true;
    loadReading(path).then(
      (reading) => live && setState({ path, reading, error: null }),
      (e: unknown) =>
        live &&
        setState({
          path,
          reading: null,
          error: `Could not load the reading: ${e instanceof Error ? e.message : String(e)}`,
        }),
    );
    return () => {
      live = false;
    };
  }, [path]);
  if (!path) return { reading: null, error: null, loading: false };
  if (state.path !== path) return { reading: null, error: null, loading: true };
  return { reading: state.reading, error: state.error, loading: false };
}
