/**
 * A character is a `Look`: six choices and four colours. Any mix is a whole character, made into a
 * `Costume` by the same rules, and written as a short code for links: the nearest preset's name and
 * what differs from it (`lady.main-teal.hat-cap`).
 */
import type { Ctx, Pt } from '../crayon.ts';
import type { Box, CellArt, Costume, Extra, Slot } from '../costume.ts';
import { PPU } from '../puppetArt.ts';
import { BEARDS } from './beards.ts';
import { FACES } from './faces.ts';
import { HAIR } from './hair.ts';
import { HATS } from './hats.ts';
import { LINE } from './ink.ts';
import { OUTFITS } from './outfits.ts';
import { HAIRS, MAINS, SECONDS, SKINS, type Ink } from './palette.ts';
import { PRESETS } from './presets.ts';
import { PROPS } from './props.ts';
import type { Face, Fit, Hair, Hat, Outfit, Paint, Piece, Prop } from './types.ts';

const CHOICES = {
  outfit: OUTFITS,
  face: FACES,
  hair: HAIR,
  beard: BEARDS,
  hat: HATS,
  prop: PROPS,
  skin: SKINS,
  haircol: HAIRS,
  main: MAINS,
  second: SECONDS,
};

export type LookKey = keyof typeof CHOICES;
export type Look = { [K in LookKey]: keyof (typeof CHOICES)[K] & string };

export const LOOK_KEYS = Object.keys(CHOICES) as LookKey[];
export const LOOK_LABELS: Record<LookKey, string> = {
  outfit: 'Outfit',
  face: 'Face',
  hair: 'Hair',
  beard: 'Beard',
  hat: 'Hat',
  prop: 'Prop',
  skin: 'Skin',
  haircol: 'Hair colour',
  main: 'Main',
  second: 'Second',
};
export const optionsOf = (key: LookKey): string[] => Object.keys(CHOICES[key]);

const set = (look: Look, key: LookKey, value: string): Look =>
  Object.hasOwn(CHOICES[key], value) ? { ...look, [key]: value } : look;

/** The next option of one choice or colour. */
export function cycleLook(look: Look, key: LookKey): Look {
  const all = optionsOf(key);
  return set(look, key, all[(all.indexOf(look[key]) + 1) % all.length] as string);
}

/** Any character at all; its two clothes colours differ. */
export function randomLook(random: () => number = Math.random): Look {
  const pick = <T>(all: T[]): T => all[Math.floor(random() * all.length)] as T;
  const look = Object.fromEntries(LOOK_KEYS.map((k) => [k, pick(optionsOf(k))])) as Look;
  if (MAINS[look.main] !== (SECONDS[look.second] as string)) return look;
  return cycleLook(look, 'second');
}

const differs = (a: Look, b: Look): LookKey[] => LOOK_KEYS.filter((k) => a[k] !== b[k]);

/** The preset most like this look. */
export function nearestPreset(look: Look): (typeof PRESETS)[number] {
  return PRESETS.reduce((best, p) =>
    differs(look, p.look).length < differs(look, best.look).length ? p : best,
  );
}

export const encodeLook = (look: Look): string => {
  const base = nearestPreset(look);
  return [base.id, ...differs(look, base.look).map((k) => `${k}-${look[k]}`)].join('.');
};

/**
 * Read a code: a preset name and changes. Whatever is not understood is left as it was (an unknown
 * or missing preset name gives `fallback`). Never throws.
 */
export function decodeLook(code: string, fallback: Look): Look {
  const words = code.slice(0, 300).trim().toLowerCase().split('.');
  const base = PRESETS.find((p) => p.id === words[0]);
  let look: Look = { ...(base ? base.look : fallback) };
  for (const word of words) {
    const dash = word.indexOf('-');
    const key = word.slice(0, dash) as LookKey;
    if (dash > 0 && LOOK_KEYS.includes(key)) look = set(look, key, word.slice(dash + 1));
  }
  return look;
}

// ---- Putting a character together ---------------------------------------------------------------

/** What a head is scaled about for hats and hair, and for beards (head art units). */
const CROWN = { x: 0, y: -130 };
const MOUTH = { x: 40, y: -45 };

const scaleBox = (b: Box, s: number): Box => ({ l: b.l * s, r: b.r * s, b: b.b * s, t: b.t * s });

/** A piece moved and scaled onto a head. */
function fitted(piece: Piece, fit: Fit, about: { x: number; y: number }): Piece {
  const at = piece.at ?? { x: 0, y: 0 };
  const ax = about.x / PPU;
  const ay = -about.y / PPU;
  return {
    ...piece,
    at: {
      x: ax + (at.x - ax) * fit.s + fit.x / PPU,
      y: ay + (at.y - ay) * fit.s - fit.y / PPU,
    },
    box: scaleBox(piece.box, fit.s),
    draw: (ctx, rng, c) => {
      ctx.scale(fit.s, fit.s);
      piece.draw(ctx, rng, c);
    },
  };
}

/** Keep only what is below the hat's brim, with the cut edge inked like any other. */
function underBrim(piece: Piece, brim: readonly Pt[]): Piece {
  // The brim, carried level past both ends.
  const edge: Pt[] = [[-400, (brim[0] as Pt)[1]], ...brim, [400, (brim[brim.length - 1] as Pt)[1]]];
  const clip = (ctx: Ctx) => {
    ctx.beginPath();
    for (const [x, y] of edge) ctx.lineTo(x, y);
    ctx.lineTo(400, 400);
    ctx.lineTo(-400, 400);
    ctx.closePath();
    ctx.clip();
  };
  return {
    ...piece,
    draw: (ctx, rng, c) => {
      ctx.save();
      clip(ctx);
      piece.draw(ctx, rng, c);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (const [x, y] of edge) ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    },
  };
}

/** Paint the ears over a fitted piece, growing its paper to hold them. */
function withEars(piece: Piece, ears: NonNullable<Face['ears']>): Piece {
  const at = piece.at ?? { x: 0, y: 0 };
  const b = piece.box;
  const e = ears.box;
  return {
    ...piece,
    box: {
      l: Math.min(b.l, e.l - at.x),
      r: Math.max(b.r, e.r - at.x),
      b: Math.min(b.b, e.b - at.y),
      t: Math.max(b.t, e.t - at.y),
    },
    draw: (ctx, rng, c) => {
      ctx.save();
      piece.draw(ctx, rng, c);
      ctx.restore();
      ctx.translate(-at.x * PPU, at.y * PPU);
      ears.draw(ctx, rng, c);
    },
  };
}

/** A steady wobble per piece: the same piece is cut the same way in every colour. */
function seedOf(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function costumeFor(look: Look): Costume {
  const outfit: Outfit = OUTFITS[look.outfit];
  const face: Face = FACES[look.face];
  const hair: Hair = HAIR[look.hair];
  const hat: Hat | null = HATS[look.hat];
  const beard: Piece | null = BEARDS[look.beard];
  const prop: Prop | null = PROPS[look.prop];
  const ink: Ink = {
    skin: SKINS[look.skin],
    hair: HAIRS[look.haircol],
    main: MAINS[look.main],
    second: SECONDS[look.second],
  };

  const cells: Record<string, CellArt> = {};
  const art = (cell: string, id: string, draw: Paint, ppu?: number) => {
    cells[cell] = { draw: (ctx, rng) => draw(ctx, rng, ink), ppu, seed: seedOf(id) };
  };
  for (const [cell, draw] of Object.entries(outfit.cells))
    art(cell, `${look.outfit} ${cell}`, draw);
  art('head', `face ${look.face}`, face.draw);

  const extras: Extra[] = [];
  const wear = (slot: Slot, id: string, piece: Piece) => {
    const at = piece.at ?? { x: 0, y: 0 };
    art(slot, id, piece.draw, piece.ppu);
    extras.push({ slot, x: at.x, y: at.y, box: piece.box, dangle: piece.dangle });
  };
  const onHead = (piece: Piece) => fitted(piece, face.fit, CROWN);
  const cut = (piece: Piece) => (hat?.brim ? underBrim(piece, hat.brim) : piece);

  let front = hair.front && !hat?.hidesHair ? onHead(cut(hair.front)) : null;
  let crown = hat ? onHead(hat.on) : null;
  // The ears go on whatever is uppermost.
  if (face.ears && crown) crown = withEars(crown, face.ears);
  else if (face.ears && front) front = withEars(front, face.ears);

  if (hair.back) wear('hairBack', `hair ${look.hair} back`, onHead(hair.back));
  if (hat?.back) wear('hatBack', `hat ${look.hat} back`, onHead(hat.back));
  if (outfit.skirt) {
    const { y, box } = outfit.skirt;
    extras.push({ slot: 'skirt', x: 0, y, box });
  }
  if (front) wear('hairFront', `hair ${look.hair}`, front);
  if (crown) wear('hat', `hat ${look.hat}`, crown);
  if (hat?.tip) wear('hatTip', `hat ${look.hat} tip`, onHead(hat.tip));
  if (beard) wear('beard', `beard ${look.beard}`, fitted(beard, face.mouth, MOUTH));
  if (prop) wear('prop', `prop ${look.prop}`, prop.piece);

  /** A height above the neck after the head's fit. */
  const fitY = (y: number) => CROWN.y / -PPU + (y - CROWN.y / -PPU) * face.fit.s - face.fit.y / PPU;
  return {
    name: nearestPreset(look).name,
    code: encodeLook(look),
    look,
    cells,
    size: { ...outfit.size, head: face.size },
    partCell: outfit.partCell,
    extras,
    headTop: Math.max(
      face.top,
      hair.top && !hat?.brim ? fitY(hair.top) : 0,
      hat ? fitY(hat.top) : 0,
    ),
    grip: prop?.grip,
  };
}

export const PRESET_COSTUMES: readonly Costume[] = PRESETS.map((p) => costumeFor(p.look));
