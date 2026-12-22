/**
 * GLSL for the textures that are generated on the GPU once, at load, and baked into render
 * targets (see bake.ts): the cardboard, the floorboards drawn on it, the lawn and the blurred
 * garden with sky and house. Colours are authored as sRGB numbers (the palette in DESIGN section
 * 15) and written out linear, because the bake targets are sRGB textures.
 *
 * Everything is value noise over a hashed lattice with no sampler reads and no loops longer than
 * four octaves, so each bake is a single cheap full-screen pass. The integer hash is exact on every
 * GLSL ES 3.00 device, which is why the fragment shaders ask for highp.
 */

import { GRASS, glslColor } from './grassPalette.ts';

export const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Shared by every bake: hash, periodic value noise, fbm, paper grain, sRGB to linear. */
export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
varying vec2 vUv;

uint ihash(uvec2 q) {
  q *= uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 16;
  n *= 2246822519u;
  n ^= n >> 13;
  return n;
}
float h21(vec2 i) {
  return float(ihash(uvec2(ivec2(i))) & 16777215u) * (1.0 / 16777215.0);
}
/** Value noise that repeats every \`per\` lattice cells (so a tile has no seam). */
float vnoise(vec2 p, vec2 per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, per);
  vec2 b = mod(i + 1.0, per);
  float n00 = h21(a);
  float n10 = h21(vec2(b.x, a.y));
  float n01 = h21(vec2(a.x, b.y));
  float n11 = h21(b);
  return mix(mix(n00, n10, f.x), mix(n01, n11, f.x), f.y);
}
float fbm(vec2 p, vec2 per) {
  float s = 0.0;
  float a = 0.5;
  for (int k = 0; k < 4; k++) {
    s += a * vnoise(p, per);
    p *= 2.0;
    per *= 2.0;
    a *= 0.5;
  }
  return s / 0.9375;
}
/** Paper grain: per-pixel speckle plus faint fibres. Roughly -0.5..0.5. */
float paperGrain(vec2 uv, vec2 fibreCells) {
  float speck = h21(floor(gl_FragCoord.xy)) - 0.5;
  float fibre = vnoise(uv * fibreCells, fibreCells) - 0.5;
  return speck * 0.5 + fibre * 0.6;
}
vec3 toLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

const vec3 KRAFT = vec3(0.79, 0.572, 0.334);
const vec3 FLUTE = vec3(0.855, 0.685, 0.455);
const vec3 SHADE = vec3(0.545, 0.37, 0.2);
const vec3 CREAM = vec3(0.941, 0.902, 0.812);
const vec3 SAGE = vec3(0.561, 0.627, 0.478);
const vec3 LAWN = vec3(0.435, 0.541, 0.306);
const vec3 SKY = vec3(0.608, 0.710, 0.769);
const vec3 OCHRE = vec3(0.816, 0.627, 0.235);
const vec3 TERRA = vec3(0.706, 0.349, 0.243);
const vec3 INDIGO = vec3(0.271, 0.376, 0.549);
const vec3 CHARCOAL = vec3(0.231, 0.208, 0.196);

/**
 * One layer of painterly brush dabs on an n x n periodic grid: each cell holds one short oval dab,
 * mostly horizontal but a little different each time, with a slightly soft edge and a flat tone a few percent
 * off the base. Returns (mask, tone offset). The dab stays inside its cell, so one cell is enough.
 */
vec2 dab(vec2 uv, float n, float seed) {
  vec2 g = uv * n;
  vec2 cid = mod(floor(g), n);
  vec2 f = fract(g);
  uint ha = ihash(uvec2(cid + seed));
  uint hb = ihash(uvec2(cid + seed + 59.0));
  float r1 = float(ha & 1023u) * (1.0 / 1023.0);
  float r2 = float((ha >> 10) & 1023u) * (1.0 / 1023.0);
  float r3 = float((ha >> 20) & 1023u) * (1.0 / 1023.0);
  float r4 = float(hb & 1023u) * (1.0 / 1023.0);
  float r5 = float((hb >> 10) & 1023u) * (1.0 / 1023.0);
  vec2 d = f - (0.5 + (vec2(r1, r2) - 0.5) * 0.14);
  float ang = (r3 - 0.5) * 1.1;
  vec2 dir = vec2(cos(ang), sin(ang));
  float e = length(vec2(dot(d, dir) / (0.4 + 0.08 * r4), dot(d, vec2(-dir.y, dir.x)) / (0.09 + 0.07 * r4)));
  return vec2(1.0 - smoothstep(0.7, 1.0, e), (r5 - 0.5) * 0.09);
}

/**
 * Kraft cardboard on a tile that repeats (uv in 0..1): one calm warm tan with small tonal
 * variation, painted over with small slim flat brush dabs (two overlapping
 * layers at different angles and tones within a few percent), sparse tiny flecks, one or two short
 * horizontal nicks, a very faint flute line and fine speckle. Flat and stiff: no relief, no creases.
 * wear scales the dabs and nicks (1 on the box, less under the floorboards).
 */
vec3 cardTone(vec2 uv, float wear) {
  vec3 c = mix(KRAFT, FLUTE, smoothstep(0.25, 0.75, vnoise(uv * 3.0, vec2(3.0)) * 0.65 + vnoise(uv * 7.0 + 4.1, vec2(7.0)) * 0.35) * 0.16);
  vec2 d1 = dab(uv, 24.0, 0.0);
  vec2 d2 = dab(uv.yx + 0.31, 31.0, 100.0);
  c *= 1.0 + d1.x * d1.y * wear;
  c *= 1.0 + d2.x * d2.y * wear;
  // A few short horizontal nicks: 24 cells, about one in fourteen holds one.
  vec2 g2 = uv * vec2(4.0, 6.0);
  vec2 id2 = mod(floor(g2), vec2(4.0, 6.0));
  vec2 f2 = fract(g2);
  float hit = step(0.93, h21(id2 + 201.0));
  float ty = 0.25 + 0.5 * h21(id2 + 211.0);
  float tx = 0.1 + 0.4 * h21(id2 + 223.0);
  float nick = hit * (1.0 - smoothstep(0.0, 0.02, abs(f2.y - ty))) * step(tx, f2.x) * step(f2.x, tx + 0.3);
  c *= 1.0 - nick * 0.16 * wear;
  c *= 1.0 + sin(uv.x * 6.2831853 * 18.0) * 0.008;
  c *= 1.0 + (h21(floor(gl_FragCoord.xy)) - 0.5) * 0.05;
  float fleck = vnoise(uv * vec2(160.0) + 11.0, vec2(160.0));
  c = mix(c, SHADE * 0.85, smoothstep(0.9, 0.97, fleck) * 0.28 * wear);
  return c;
}
`;

/**
 * One fragment shader for every bake, picked by the uMode uniform: a single program to compile
 * (the bakes are temporary, so this keeps the GPU's shader count down). 0 card, 1 floor, 2 lawn,
 * 3 garden, 4 the box's shadow alone, 5 the corrugated cut edge. The bakes: a tileable sheet of cardboard (512 px = 8 world units); the floor of the box with
 * boards drawn in pencil (front to back, varied widths, wobbly lines, a tint each, staggered seams;
 * v = 0 is the front edge); the out-of-focus lawn with the box's shadow; the soft far garden with
 * sky and house. uSize: the floor in world units. uLawn: half width, front z, back z, and (w > 0.5) a
 * repeating lawn tile instead of the whole lawn. uBox: footprint.
 */
export const BAKE_FRAG = /* glsl */ `
${COMMON}
uniform int uMode;
uniform vec2 uSize;
uniform vec4 uLawn;
uniform vec4 uBox;

vec4 bakeCard() {
  return vec4(toLinear(cardTone(vUv, 1.0)), 1.0);
}


const float BOARD_W = 1.5;
float jit(float i) {
  return (h21(vec2(i, 17.0)) - 0.5) * 0.62;
}
vec4 bakeFloor() {
  vec2 p = vec2(vUv.x * uSize.x, vUv.y * uSize.y);
  // The card under the boards (same scale as the card tile: 8 units per tile).
  vec3 c = cardTone(fract(p.yx / 8.0), 0.6);
  float xs = p.x / BOARD_W + (vnoise(vec2(p.y * 0.9, floor(p.x / BOARD_W) * 3.7), vec2(64.0, 4096.0)) - 0.5) * 0.03;
  float i0 = floor(xs);
  float b0 = i0 + jit(i0);
  float b1 = i0 + 1.0 + jit(i0 + 1.0);
  float id;
  float left;
  float right;
  if (xs >= b1) {
    id = i0 + 1.0; left = b1; right = i0 + 2.0 + jit(i0 + 2.0);
  } else if (xs >= b0) {
    id = i0; left = b0; right = b1;
  } else {
    id = i0 - 1.0; left = i0 - 1.0 + jit(i0 - 1.0); right = b0;
  }
  // Each board: its own tint, a little lighter or darker, a little warmer or greyer.
  float t1 = h21(vec2(id, 5.0));
  float t2 = h21(vec2(id, 9.0));
  c *= 0.98 + t1 * 0.16;
  c = mix(c, mix(FLUTE, SHADE, t2), 0.14);
  // Pencil lines at the board edges.
  float dEdge = min(xs - left, right - xs) * BOARD_W;
  float pencil = vnoise(vec2(p.y * 14.0, xs * 5.0), vec2(1024.0)) * 0.5 + h21(floor(gl_FragCoord.xy)) * 0.5;
  float line = 1.0 - smoothstep(0.012, 0.032, dEdge);
  float soft = 1.0 - smoothstep(0.0, 0.16, dEdge);
  c *= 1.0 - soft * 0.07;
  c = mix(c, CHARCOAL, line * (0.35 + 0.5 * pencil));
  // Staggered cross seams, drawn lighter.
  float rowLen = 2.6;
  float rs = (p.y + h21(vec2(id, 3.0)) * rowLen) / rowLen;
  float row = floor(rs);
  float dSeam = min(fract(rs), 1.0 - fract(rs)) * rowLen;
  float seamOn = step(0.25, h21(vec2(id, row)));
  float seam = (1.0 - smoothstep(0.01, 0.028, dSeam)) * seamOn;
  c = mix(c, CHARCOAL, seam * (0.2 + 0.3 * pencil));
  // Corners and the back wall are in shadow.
  float aoSide = 1.0 - smoothstep(0.0, 1.4, min(p.x, uSize.x - p.x));
  float aoBack = 1.0 - smoothstep(0.0, 1.0, uSize.y - p.y);
  c *= 1.0 - aoSide * 0.2 - aoBack * 0.2;
  // A thin crisp dark line where the floor meets the back of the lip.
  c *= 1.0 - (1.0 - smoothstep(0.035, 0.06, p.y)) * 0.2;
  return vec4(toLinear(c), 1.0);
}


/** World size of the repeating lawn tile (the grass=base and grass=tufts lawn). */
const float TILE = 20.0;
const vec3 GL_LAWN = ${glslColor(GRASS.lawn)};
const vec3 GL_LAWN_DARK = ${glslColor(GRASS.lawnDark)};
const vec3 GL_LAWN_LIGHT = ${glslColor(GRASS.lawnLight)};
const vec3 GL_SHADOW = ${glslColor(GRASS.shadow)};
const vec3 GL_SHADOW_TIGHT = ${glslColor(GRASS.shadowTight)};
/**
 * Quiet painterly texture, shared by the lawn tile and the skirt at the box foot: one short thin
 * curved stroke per grid cell at most, a few per cent lighter or darker than the lawn, flat. g is
 * the position in cells, per the period of the grid in cells. Returns the stroke colour and its
 * coverage.
 */
vec4 lawnStroke(vec2 g, vec2 per) {
  vec2 cm = mod(floor(g), per);
  float on = step(0.3, h21(cm + 61.0));
  vec2 q = 0.3 + 0.4 * vec2(h21(cm + 5.0), h21(cm + 17.0));
  float ang = (h21(cm + 29.0) - 0.5) * 2.2 + 1.5708;
  vec2 r = fract(g) - q;
  float u = cos(ang) * r.x + sin(ang) * r.y;
  float v = -sin(ang) * r.x + cos(ang) * r.y;
  float len = 0.26 + 0.18 * h21(cm + 41.0);
  v -= (h21(cm + 53.0) - 0.5) * 2.6 * u * u;
  float body = (1.0 - smoothstep(0.0, 0.07, abs(v) - 0.05 * (1.0 - abs(u) / len))) * step(abs(u), len);
  vec3 sc = h21(cm + 71.0) < 0.5 ? GL_LAWN_LIGHT : GL_LAWN_DARK;
  return vec4(sc, body * on * 0.75);
}
/**
 * The lawn as a flat painted tile that repeats (uv 0..1 is TILE world units, every noise periodic):
 * one bright yellow-green, a few flat patches a little darker and lighter with ragged brushy edges
 * (a threshold on noise, softened over a couple of pixels, never a ramp), and many short thin curved
 * strokes. No stripes, no grain. The grass sprites go on top of it.
 */
vec4 bakeLawnTile() {
  vec2 uv = vUv;
  vec3 c = GL_LAWN;
  // The edge wobbles with a finer noise, so patches look brushed on.
  float rag = vnoise(uv * 40.0, vec2(40.0)) - 0.5;
  float rag2 = vnoise(uv * 23.0 + 0.3, vec2(23.0)) - 0.5;
  float dark = fbm(uv * 3.0 + 0.31, vec2(3.0)) + rag * 0.16;
  float light = fbm(uv * 4.0 + 0.57, vec2(4.0)) + rag2 * 0.16;
  c = mix(c, GL_LAWN_LIGHT, smoothstep(0.572, 0.588, light));
  c = mix(c, GL_LAWN_DARK, smoothstep(0.552, 0.568, dark));
  vec4 st = lawnStroke(uv * 40.0, vec2(40.0));
  c = mix(c, st.rgb, st.a);
  return vec4(toLinear(c), 1.0);
}

float sdBox(vec2 p, vec2 h) {
  vec2 d = abs(p) - h;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
/** How much the box darkens the lawn at world position w: a tight edge and a wide soft one to the left. */
float boxShadow(vec2 w) {
  float sd = sdBox(w - 0.5 * (uBox.xy + uBox.zw), 0.5 * abs(uBox.zw - uBox.xy));
  float sd2 = sdBox(w - 0.5 * (uBox.xy + uBox.zw) - vec2(-3.5, -1.5), 0.5 * abs(uBox.zw - uBox.xy) + 1.0);
  return 0.38 * (1.0 - smoothstep(-1.0, 6.0, sd2)) + 0.2 * (1.0 - smoothstep(-0.2, 1.8, sd));
}
vec4 bakeLawn() {
  if (uLawn.w > 0.5) return bakeLawnTile();
  vec2 w = vec2(mix(-uLawn.x, uLawn.x, vUv.x), mix(uLawn.y, uLawn.z, vUv.y));
  float stripe = smoothstep(0.3, 0.7, sin(w.x * 0.33 + w.y * 0.11) * 0.5 + 0.5);
  vec3 c = LAWN * (0.9 + 0.2 * stripe);
  float big = fbm(w * 0.045, vec2(4096.0));
  c = mix(c, SAGE, smoothstep(0.4, 0.8, big) * 0.35);
  c = mix(c, LAWN * 0.7, smoothstep(0.5, 0.9, fbm(w * 0.12 + 4.0, vec2(4096.0))) * 0.25);
  c *= 1.0 + (vnoise(w * vec2(2.0, 8.0), vec2(4096.0)) - 0.5) * 0.12;
  // Out-of-focus flower patches: one candidate per cell, blurred blobs.
  vec2 cell = floor(w / 9.0);
  float hc = h21(cell + 40.0);
  vec2 centre = (cell + 0.2 + 0.6 * vec2(h21(cell + 7.0), h21(cell + 19.0))) * 9.0;
  float blob = 1.0 - smoothstep(0.4, 2.2, length(w - centre));
  float pick = h21(cell + 3.0);
  vec3 fc = pick < 0.25 ? TERRA : pick < 0.5 ? OCHRE : pick < 0.75 ? CREAM : INDIGO;
  c = mix(c, fc, blob * step(0.78, hc) * 0.55);
  c *= 1.0 - boxShadow(w);
  c *= 1.0 + (h21(floor(gl_FragCoord.xy)) - 0.5) * 0.04;
  return vec4(toLinear(c), 1.0);
}

/**
 * The cut edge of corrugated card, as the cross-section (a tile of 16 flutes along x, the card's
 * thickness across y, repeating in x): a light paper liner on each side, a wavy flute sheet
 * zigzagging between them, and hollow gaps between flute and liners that are dark brown and darkest
 * deep inside. The flute sheet is lit on the rising side of each wave and shaded on the falling one.
 * Every flute has its own width, height and tone and a few are crushed, so it looks hand-cut. The
 * alpha is the depth of the hollows (0 on paper, up to 1 deep inside), which the edge material's
 * parallax reads. y is in card thicknesses (0..1), x in flutes (width 1.25 thicknesses each).
 */
const float FLUTES = 16.0;
const float PITCH = 1.25;
float fjit(float i) {
  return (h21(vec2(mod(i, FLUTES), 3.0)) - 0.5) * 0.42;
}
vec4 bakeEdge() {
  vec2 px = vec2(vUv.x * FLUTES * PITCH, vUv.y);
  float i0 = floor(px.x / PITCH);
  float b0 = i0 * PITCH + fjit(i0) * PITCH;
  float fi = i0;
  float left = b0;
  float right = (i0 + 1.0) * PITCH + fjit(i0 + 1.0) * PITCH;
  if (px.x < b0) {
    fi = i0 - 1.0;
    right = b0;
    left = (i0 - 1.0) * PITCH + fjit(i0 - 1.0) * PITCH;
  } else if (px.x >= right) {
    fi = i0 + 1.0;
    left = right;
    right = (i0 + 2.0) * PITCH + fjit(i0 + 2.0) * PITCH;
  }
  float fid = mod(fi, FLUTES);
  float t = (px.x - left) / (right - left);
  float bw = right - left;
  // Per flute: height of the wave (some crushed flat), tone, and a lean that shifts the crest.
  float crush = step(0.84, h21(vec2(fid, 11.0)));
  float amp = (0.385 - h21(vec2(fid, 13.0)) * 0.05) * mix(1.0, 0.45, crush);
  float tint = 0.9 + 0.2 * h21(vec2(fid, 7.0));
  float lean = (h21(vec2(fid, 19.0)) - 0.5) * 0.2;
  float ph = 6.2831853 * (t + lean * sin(6.2831853 * t));
  float yc = 0.5 + amp * cos(ph);
  float slope = -amp * sin(ph) * 6.2831853 * (1.0 + lean * 6.2831853 * cos(6.2831853 * t)) / bw;
  float dn = abs(px.y - yc) / sqrt(1.0 + slope * slope);
  // Paper edges wander a little; thin liner edges.
  float n1 = vnoise(vec2(px.x * 3.1, 0.5), vec2(FLUTES * PITCH * 3.1, 1.0)) - 0.5;
  float n2 = vnoise(vec2(px.x * 2.3, 1.5), vec2(FLUTES * PITCH * 2.3, 1.0)) - 0.5;
  float liner = 0.078;
  float lo = liner + n1 * 0.018;
  float hi = 1.0 - liner + n2 * 0.018;
  float hth = 0.042;
  float aa = 0.012;
  float inLo = 1.0 - smoothstep(lo - aa, lo + aa, px.y);
  float inHi = smoothstep(hi - aa, hi + aa, px.y);
  float inSheet = 1.0 - smoothstep(hth - aa, hth + aa, dn);
  float paper = max(max(inLo, inHi), inSheet);
  // Distance into the hollow from the nearest paper, for the depth cue.
  float gap = min(min(px.y - lo, hi - px.y), dn - hth);
  float deep = smoothstep(0.0, 0.2, gap);
  vec3 LINER_C = vec3(0.89, 0.735, 0.51);
  vec3 LIT = vec3(0.93, 0.79, 0.56);
  vec3 DARKP = vec3(0.7, 0.52, 0.31);
  vec3 GAP = vec3(0.5, 0.34, 0.2);
  vec3 DEEPC = vec3(0.29, 0.19, 0.125);
  // Liners: bright outer rim, darker line along the inner edge (under the paper).
  float rimLo = 1.0 - smoothstep(0.0, 0.03, px.y);
  float rimHi = smoothstep(1.0 - 0.03, 1.0, px.y);
  float underLo = smoothstep(lo - 0.028, lo - 0.004, px.y) * inLo;
  float underHi = (1.0 - smoothstep(hi + 0.004, hi + 0.028, px.y)) * inHi;
  vec3 lc = LINER_C * tint + (rimLo + rimHi) * 0.05;
  lc *= 1.0 - (underLo + underHi) * 0.28;
  // Flute sheet: lit on the rising side, shaded on the falling one, with a darker outline.
  float lit = 0.5 + 0.5 * clamp(-slope * 0.35, -1.0, 1.0);
  vec3 sc = mix(DARKP, LIT, clamp(lit, 0.0, 1.0)) * tint;
  sc *= 1.0 - smoothstep(hth * 0.55, hth, dn) * 0.22;
  vec3 gc = mix(GAP, DEEPC, deep);
  // The hollows get a little light spilling in near the open end only at the very edge of paper.
  gc *= 0.9 + 0.2 * (h21(vec2(fid, 23.0)));
  vec3 c = gc;
  c = mix(c, sc, inSheet);
  c = mix(c, lc, max(inLo, inHi));
  float nz = vnoise(px * vec2(5.0, 60.0), vec2(FLUTES * PITCH * 5.0, 60.0)) - 0.5;
  c *= 1.0 + (h21(floor(gl_FragCoord.xy)) - 0.5) * 0.08 + nz * 0.1 * paper;
  float depth = paper > 0.5 ? 0.0 : 0.2 + 0.8 * deep;
  return vec4(toLinear(c), depth);
}


/**
 * The ground at the foot of the box as flat painted shapes, on its own alpha plane over the repeating
 * lawn (uLawn: half width, front z, back z of the plane; uBox: footprint). Ring round the footprint
 * (distance sd to it, edges wobbled by noise): a narrow darker green tight against the card, the dark
 * green shadow, then a skirt of exactly the lawn colour that the fringe blades stand on, so their
 * feet cannot be told from the lawn. Colour is the lawn's wherever alpha is 0.
 */
vec4 bakeShadow() {
  vec2 w = vec2(mix(-uLawn.x, uLawn.x, vUv.x), mix(uLawn.y, uLawn.z, vUv.y));
  vec2 ctr = 0.5 * (uBox.xy + uBox.zw);
  vec2 hs = 0.5 * abs(uBox.zw - uBox.xy);
  float sd = sdBox(w - ctr, hs);
  float n1 = vnoise(w * 1.3, vec2(4096.0)) - 0.5;
  float n2 = vnoise(w * 3.1 + 7.0, vec2(4096.0)) - 0.5;
  // The shadow reaches a little further on the left (the light is from the right).
  // It stays behind the foot of the fringe in front (STRIP_OUT), and is wider beside the walls.
  float beside = smoothstep(0.0, 0.5, abs(w.x - ctr.x) - hs.x);
  float edge = 0.4 + 0.2 * beside + 0.1 * beside * step(w.x, ctr.x);
  float sh = 1.0 - smoothstep(0.0, 0.07, sd - edge - (n1 * 0.2 + n2 * 0.1) * (1.0 + beside));
  float tight = 1.0 - smoothstep(0.0, 0.05, sd - 0.1 - n2 * 0.16 - n1 * 0.08);
  float skirt = 1.0 - smoothstep(0.0, 0.07, sd - edge - 2.3 - n1 * 0.8);
  vec3 c = GL_LAWN;
  vec4 st = lawnStroke(w * 2.0, vec2(4096.0));
  c = mix(c, st.rgb, st.a);
  c = mix(c, GL_SHADOW, sh);
  c = mix(c, GL_SHADOW_TIGHT, tight);
  return vec4(toLinear(c), skirt);
}

vec4 bakeGarden() {
  vec2 q = vec2((vUv.x - 0.5) * 140.0, vUv.y * 60.0);
  vec3 c = mix(SKY * 1.04, vec3(0.74, 0.83, 0.88), smoothstep(0.3, 1.0, vUv.y));
  float cl = fbm(vec2(q.x * 0.03, q.y * 0.07) + 2.0, vec2(4096.0));
  c = mix(c, CREAM, smoothstep(0.55, 0.85, cl) * 0.5);
  // The house.
  float wallTop = 24.0;
  float roofTop = 36.0 - max(abs(q.x) - 34.0, 0.0) * 0.55;
  float wallM = smoothstep(wallTop + 1.2, wallTop - 1.2, q.y) * smoothstep(3.0, 5.0, q.y);
  vec3 wallC = mix(vec3(0.83, 0.66, 0.56), vec3(0.78, 0.60, 0.50), vnoise(q * 0.2, vec2(4096.0)));
  float roofM = smoothstep(wallTop - 1.2, wallTop + 0.4, q.y) * smoothstep(roofTop + 1.5, roofTop - 1.0, q.y);
  vec3 roofC = mix(TERRA * 0.92, TERRA * 1.12, vnoise(vec2(q.x * 0.5, q.y * 1.2), vec2(4096.0)));
  vec2 wc = vec2(mod(q.x + 5.0, 11.0) - 5.5, q.y);
  float col = 1.0 - smoothstep(1.4, 2.2, abs(wc.x));
  float rows = (1.0 - smoothstep(2.0, 3.0, abs(q.y - 18.0))) + (1.0 - smoothstep(2.0, 3.0, abs(q.y - 10.5)));
  float win = col * rows;
  win = clamp(win, 0.0, 1.0);
  wallC = mix(wallC, INDIGO * 0.85, win * 0.8);
  c = mix(c, wallC, wallM);
  c = mix(c, roofC, roofM);
  // The hedge along the bottom, with a ragged top.
  float hedgeTop = 5.0 + fbm(vec2(q.x * 0.3, 1.0), vec2(4096.0)) * 4.0;
  float hedge = smoothstep(hedgeTop + 1.0, hedgeTop - 1.0, q.y);
  c = mix(c, mix(LAWN * 0.72, SAGE * 0.8, fbm(q * 0.35, vec2(4096.0))), hedge);
  // Out of focus: a faint wash of colour, no detail.
  c = mix(c, c * (0.94 + 0.1 * fbm(q * 0.15, vec2(4096.0))), 0.6);
  return vec4(toLinear(c), 1.0);
}

void main() {
  if (uMode == 0) gl_FragColor = bakeCard();
  else if (uMode == 1) gl_FragColor = bakeFloor();
  else if (uMode == 2) gl_FragColor = bakeLawn();
  else if (uMode == 4) gl_FragColor = bakeShadow();
  else if (uMode == 5) gl_FragColor = bakeEdge();
  else gl_FragColor = bakeGarden();
}
`;
