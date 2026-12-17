/**
 * Small hand-placed details on the box, painted onto little canvases: the torn delivery label, the
 * torn "FRAGI" sticker fragment, the "THIS WAY UP" arrows, parcel tape and a pencilled "cut here".
 * Nothing real: no brands, no addresses.
 */
import { makeCanvas, type Ctx } from './crayon.ts';
import { makeRng } from './rng.ts';

type Canvas = HTMLCanvasElement;

const SANS = "'Liberation Sans', Helvetica, Arial, sans-serif";

/** Ragged vertical edge points, top to bottom, around x. */
function tornEdge(
  x: number,
  y0: number,
  y1: number,
  amp: number,
  rng: () => number,
): [number, number][] {
  const pts: [number, number][] = [];
  const n = Math.max(4, Math.round(Math.abs(y1 - y0) / 9));
  for (let i = 0; i <= n; i++) pts.push([x + (rng() - 0.5) * 2 * amp, y0 + ((y1 - y0) * i) / n]);
  return pts;
}

const poly = (ctx: Ctx, pts: [number, number][]) => {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
};

/** Torn delivery label: scribbled-out address bars, a barcode, "PARCEL 2 OF 6". 600 x 340. */
export function labelCanvas(): Canvas {
  const [c, ctx] = makeCanvas(600, 340);
  const rng = makeRng(61);
  const right = tornEdge(588, 14, 326, 9, rng);
  const left = tornEdge(12, 326, 14, 3, rng);
  poly(ctx, [[12, 14], [588, 12], ...right, [588, 328], [12, 328], ...left]);
  ctx.fillStyle = '#f4eee0';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(80,60,40,0.5)';
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#6b6258';
  ctx.font = `700 15px ${SANS}`;
  ctx.fillText('DELIVER TO', 30, 42);
  ctx.fillStyle = '#1d1a18';
  ctx.fillRect(30, 56, 250, 22);
  ctx.fillRect(30, 92, 300, 22);
  ctx.fillRect(30, 128, 180, 22);
  // Barcode.
  let x = 30;
  while (x < 350) {
    const w = 2 + Math.floor(rng() * 5);
    ctx.fillRect(x, 190, w, 90);
    x += w + 2 + Math.floor(rng() * 4);
  }
  ctx.font = `600 14px ${SANS}`;
  ctx.fillStyle = '#4a433b';
  ctx.fillText('0042 7731 0958', 30, 308);
  // The parcel box.
  ctx.fillRect(385, 28, 2, 280);
  ctx.font = `700 15px ${SANS}`;
  ctx.fillText('PARCEL', 410, 56);
  ctx.fillStyle = '#1d1a18';
  ctx.font = `800 44px ${SANS}`;
  ctx.fillText('2 OF 6', 410, 120);
  ctx.fillStyle = '#4a433b';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText('GARDEN', 410, 262);
  ctx.fillText('LEFT SIDE', 410, 282);
  ctx.restore();
  return c;
}

/** Torn sticker fragment reading "FRAGI". 560 x 280. */
export function stickerCanvas(): Canvas {
  const [c, ctx] = makeCanvas(560, 280);
  const rng = makeRng(77);
  const top: [number, number][] = [];
  for (let i = 0; i <= 8; i++) top.push([30 + i * 66, 10 + (rng() - 0.5) * 12]);
  poly(ctx, [
    ...top,
    [552, 24],
    ...tornEdge(540, 24, 266, 10, rng),
    [30, 270],
    ...tornEdge(24, 266, 24, 12, rng),
  ]);
  ctx.fillStyle = '#b4593e';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 60; i++) ctx.fillRect(rng() * 560, rng() * 280, 1 + rng() * 3, 1 + rng() * 2);
  ctx.fillStyle = '#f0e6cf';
  ctx.font = `800 118px ${SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('FRAGI', 40, 150);
  ctx.restore();
  return c;
}

/** Two upward arrows with "THIS WAY UP" between them, printed on the card. 900 x 200. */
export function arrowsCanvas(): Canvas {
  const [c, ctx] = makeCanvas(900, 200);
  ctx.fillStyle = 'rgba(84,60,34,0.55)';
  const arrow = (cx: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, 14);
    ctx.lineTo(cx + 50, 90);
    ctx.lineTo(cx + 20, 90);
    ctx.lineTo(cx + 20, 190);
    ctx.lineTo(cx - 20, 190);
    ctx.lineTo(cx - 20, 90);
    ctx.lineTo(cx - 50, 90);
    ctx.closePath();
    ctx.fill();
  };
  arrow(70);
  arrow(830);
  ctx.font = `800 58px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '8px';
  ctx.fillText('THIS WAY UP', 450, 110);
  return c;
}

/** A strip of brown parcel tape with torn ends. 160 x 56. */
export function tapeCanvas(): Canvas {
  const [c, ctx] = makeCanvas(160, 56);
  const rng = makeRng(88);
  const l = tornEdge(8, 52, 4, 4, rng);
  const r = tornEdge(152, 4, 52, 4, rng);
  poly(ctx, [[8, 4], ...r, ...l]);
  ctx.fillStyle = 'rgba(168,120,66,0.96)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(92,60,28,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let x = 0; x < 160; x += 3) ctx.fillRect(x, 0, 1, 56);
  ctx.restore();
  return c;
}

/** Pencilled "cut here" with a little dashed line. 300 x 70. */
export function cutHereCanvas(): Canvas {
  const [c, ctx] = makeCanvas(300, 70);
  ctx.fillStyle = 'rgba(59,53,50,0.55)';
  ctx.font = `italic 600 34px ${SANS}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('cut here', 8, 28);
  ctx.strokeStyle = 'rgba(59,53,50,0.45)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 9]);
  ctx.beginPath();
  ctx.moveTo(8, 58);
  ctx.lineTo(290, 56);
  ctx.stroke();
  return c;
}

/** The fluting seen on the cut edge: alternating light and dark waves. 128 x 32. */
export function edgeCanvas(): Canvas {
  const [c, ctx] = makeCanvas(128, 32);
  ctx.fillStyle = '#d6b585';
  ctx.fillRect(0, 0, 128, 32);
  ctx.strokeStyle = 'rgba(138,98,56,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= 128; x += 2) {
    const y = 16 + Math.sin((x / 128) * Math.PI * 2 * 8) * 9;
    if (x) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(100,70,40,0.25)';
  ctx.fillRect(0, 0, 128, 3);
  ctx.fillRect(0, 29, 128, 3);
  return c;
}
