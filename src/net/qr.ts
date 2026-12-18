import { encode } from 'uqr';

/** Quiet zone around the code, in modules. The QR spec asks for 4. */
export const QR_QUIET_ZONE = 4;

export interface QrSvg {
  /** Side of the square viewBox, in modules, quiet zone included. */
  size: number;
  /** One path of 1x1 module squares, merged into horizontal runs. */
  path: string;
}

/** Turn a module matrix (true = dark) into an SVG path with a quiet zone of `quiet` modules. */
export function matrixToPath(
  matrix: readonly (readonly boolean[])[],
  quiet = QR_QUIET_ZONE,
): QrSvg {
  const n = matrix.length;
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < n) {
      if (!row[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < n && row[x]) x++;
      parts.push(`M${start + quiet} ${y + quiet}h${x - start}v1h${start - x}z`);
    }
  });
  return { size: n + quiet * 2, path: parts.join('') };
}

/** Encode text as a QR code (error correction M) ready to draw as inline SVG. */
export function qrSvg(text: string): QrSvg {
  const qr = encode(text, { ecc: 'M', border: 0 });
  return matrixToPath(qr.data);
}
