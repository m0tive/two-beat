import { describe, expect, it } from 'vitest';
import { Vector4, type BufferGeometry, type Mesh } from 'three';
import { beamGeometry, dustGeometry, makeBeam, RING_HEIGHTS, SEGMENTS, SPECKS } from './beam.ts';

/** Signed area of each triangle in the plane of two position components. */
function areas(g: BufferGeometry, u: 0 | 1, v: 0 | 1): number[] {
  const pos = g.getAttribute('position').array;
  const index = g.getIndex()!.array;
  const at = (i: number, c: number) => pos[(index[i] as number) * 3 + c] as number;
  const out: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const du1 = at(t + 1, u) - at(t, u);
    const dv1 = at(t + 1, v) - at(t, v);
    const du2 = at(t + 2, u) - at(t, u);
    const dv2 = at(t + 2, v) - at(t, v);
    out.push(du1 * dv2 - dv1 * du2);
  }
  return out;
}

describe('beam geometry', () => {
  it('is a closed-round tube of quads, every one facing outward', () => {
    const g = beamGeometry();
    expect(g.getAttribute('position').count).toBe(RING_HEIGHTS.length * (SEGMENTS + 1));
    expect(g.getIndex()!.count).toBe((RING_HEIGHTS.length - 1) * SEGMENTS * 6);
    // Corners are (angle, height): outward faces turn clockwise there.
    expect(areas(g, 0, 1).every((a) => a < 0)).toBe(true);
  });

  it('has one quad per speck, every one facing the camera side', () => {
    const g = dustGeometry();
    expect(g.getAttribute('position').count).toBe(SPECKS * 4);
    expect(g.getIndex()!.count).toBe(SPECKS * 6);
    expect(areas(g, 0, 1).every((a) => a > 0)).toBe(true);
  });
});

describe('makeBeam', () => {
  const draw = (meshes: Mesh[]) => {
    for (const m of meshes) (m.onAfterRender as () => void).call(m);
  };
  const lit = new Vector4(1, -0.5, 1, 0.05);
  const dark = new Vector4(1, -0.5, 0, 0.05);

  it('shows until first drawn, then only while the light is on', () => {
    const { group, update } = makeBeam((d) => d);
    update(dark, 0, 0, 20);
    update(dark, 0, 0.1, 20);
    expect(group.visible).toBe(true);
    draw(group.children as Mesh[]);
    update(dark, 0, 0.2, 20);
    expect(group.visible).toBe(false);
    update(lit, 0, 0.3, 20);
    expect(group.visible).toBe(true);
  });

  it('goes just behind the lit actor, with the dust after everything', () => {
    const { group, update } = makeBeam((d) => d);
    update(lit, 0, 0, 19.5);
    const [beam, dust] = group.children as [Mesh, Mesh];
    expect(beam.renderOrder).toBeLessThan(19.5);
    expect(beam.renderOrder).toBeGreaterThan(19.4);
    expect(dust.renderOrder).toBeGreaterThan(100);
  });

  it('hands over both geometries and both materials to be disposed', () => {
    let tracked = 0;
    makeBeam((d) => {
      tracked++;
      return d;
    });
    expect(tracked).toBe(4);
  });
});
