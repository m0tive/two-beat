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

const vec3 KRAFT = vec3(0.753, 0.604, 0.392);
const vec3 FLUTE = vec3(0.839, 0.710, 0.522);
const vec3 SHADE = vec3(0.541, 0.384, 0.220);
const vec3 CREAM = vec3(0.941, 0.902, 0.812);
const vec3 SAGE = vec3(0.561, 0.627, 0.478);
const vec3 LAWN = vec3(0.435, 0.541, 0.306);
const vec3 SKY = vec3(0.608, 0.710, 0.769);
const vec3 OCHRE = vec3(0.816, 0.627, 0.235);
const vec3 TERRA = vec3(0.706, 0.349, 0.243);
const vec3 INDIGO = vec3(0.271, 0.376, 0.549);
const vec3 CHARCOAL = vec3(0.231, 0.208, 0.196);

/**
 * Kraft cardboard on a tile that repeats (uv in 0..1): tonal variation, horizontal fibre streaks,
 * faint corrugation ribbing, speckle and a few dark flecks.
 */
vec3 cardTone(vec2 uv) {
  float tone = fbm(uv * 3.0, vec2(3.0));
  vec3 c = mix(KRAFT, FLUTE, smoothstep(0.35, 0.75, tone) * 0.55);
  float blotch = fbm(uv * vec2(5.0, 2.0) + 7.3, vec2(5.0, 2.0));
  c = mix(c, SHADE, smoothstep(0.55, 0.9, blotch) * 0.22);
  float streak = vnoise(uv * vec2(6.0, 300.0), vec2(6.0, 300.0));
  float streak2 = vnoise(uv * vec2(14.0, 130.0) + 3.1, vec2(14.0, 130.0));
  c *= 1.0 + (streak - 0.5) * 0.13 + (streak2 - 0.5) * 0.08;
  c *= 1.0 + sin(uv.x * 6.2831853 * 64.0) * 0.014;
  c *= 1.0 + (h21(floor(gl_FragCoord.xy)) - 0.5) * 0.1;
  float fleck = vnoise(uv * vec2(160.0) + 11.0, vec2(160.0));
  c = mix(c, SHADE * 0.8, smoothstep(0.86, 0.97, fleck) * 0.35);
  return c;
}
`;

/**
 * One fragment shader for every bake, picked by the uMode uniform: a single program to compile
 * (the bakes are temporary, so this keeps the GPU's shader count down). 0 card, 1 floor, 2 lawn,
 * 3 garden, 4 the box's shadow alone. The bakes: a tileable sheet of cardboard (512 px = 8 world units); the floor of the box with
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
  return vec4(toLinear(cardTone(vUv)), 1.0);
}


const float BOARD_W = 1.5;
float jit(float i) {
  return (h21(vec2(i, 17.0)) - 0.5) * 0.62;
}
vec4 bakeFloor() {
  vec2 p = vec2(vUv.x * uSize.x, vUv.y * uSize.y);
  // The card under the boards (same scale as the card tile: 8 units per tile).
  vec3 c = cardTone(fract(p.yx / 8.0));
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
  c *= 0.9 + t1 * 0.2;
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
  c *= 1.0 - aoSide * 0.3 - aoBack * 0.28;
  return vec4(toLinear(c), 1.0);
}


/** World size of the repeating lawn tile (the grass=base and grass=tufts lawn). */
const float TILE = 20.0;
/**
 * The lawn as a painted tile that repeats (uv 0..1 is TILE world units, every noise periodic):
 * soft patches of bright, warm and deeper greens with faint short brush dabs. No stripes and no
 * hard specks. The grass sprites go on top of it.
 */
vec4 bakeLawnTile() {
  vec2 uv = vUv;
  // Warm, lighter than the flat lawn, but muted to sit with the crayon set.
  vec3 BRIGHT = vec3(0.47, 0.67, 0.27);
  vec3 LIGHT = vec3(0.58, 0.75, 0.32);
  vec3 WARM = vec3(0.65, 0.74, 0.31);
  vec3 DEEP = vec3(0.37, 0.57, 0.26);
  vec3 c = BRIGHT;
  c = mix(c, LIGHT, smoothstep(0.38, 0.68, fbm(uv * 4.0, vec2(4.0))) * 0.7);
  c = mix(c, DEEP, smoothstep(0.52, 0.78, fbm(uv * 6.0 + 0.31, vec2(6.0))) * 0.55);
  c = mix(c, WARM, smoothstep(0.5, 0.85, fbm(uv * 3.0 + 0.57, vec2(3.0))) * 0.4);
  // Faint soft dabs: low-frequency noise bent by a second noise, so they are round and irregular.
  vec2 wp = vec2(vnoise(uv * 10.0, vec2(10.0)), vnoise(uv * 10.0 + 0.37, vec2(10.0))) - 0.5;
  float d1 = vnoise((uv + wp * 0.08) * 40.0, vec2(40.0));
  float d2 = vnoise((uv - wp * 0.08) * 28.0 + 0.4, vec2(28.0));
  c = mix(c, LIGHT * 1.05, smoothstep(0.55, 0.9, d1) * 0.22);
  c = mix(c, DEEP, smoothstep(0.6, 0.92, d2) * 0.16);
  c *= 1.0 + (h21(floor(gl_FragCoord.xy)) - 0.5) * 0.02;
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
/**
 * The shadow for the painted lawn: the darkest part is right under the cardboard (the grass fringe
 * hides most of it, so it shows through the gaps), a faint short falloff in front of that, and the
 * wide soft shadow thrown to the left.
 */
float boxShadowSoft(vec2 w) {
  vec2 c = 0.5 * (uBox.xy + uBox.zw);
  vec2 h = 0.5 * abs(uBox.zw - uBox.xy);
  float sd = sdBox(w - c, h);
  float sd2 = sdBox(w - c - vec2(-3.5, -1.5), h + 1.0);
  return 0.6 * (1.0 - smoothstep(0.0, 0.35, sd)) + 0.1 * (1.0 - smoothstep(0.0, 2.4, sd))
    + 0.3 * (1.0 - smoothstep(-1.0, 6.0, sd2));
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


/** The box's shadow alone, as black with an alpha, on its own small plane over the repeating lawn. */
vec4 bakeShadow() {
  vec2 w = vec2(mix(-uLawn.x, uLawn.x, vUv.x), mix(uLawn.y, uLawn.z, vUv.y));
  return vec4(toLinear(vec3(0.09, 0.2, 0.07)), min(0.72, boxShadowSoft(w)));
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
  else gl_FragColor = bakeGarden();
}
`;
