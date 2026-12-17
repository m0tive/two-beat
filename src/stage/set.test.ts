import { describe, expect, it } from 'vitest';
import { SET } from './set.ts';
import { markAt, MARKS } from './marks.ts';
import {
  createStageSim,
  cycleSelected,
  marksOccupied,
  puppetAt,
  selectPuppet,
  stepSim,
} from './stageSim.ts';

describe('set', () => {
  it('has unique ids and sane sizes', () => {
    expect(new Set(SET.map((s) => s.id)).size).toBe(SET.length);
    for (const s of SET) {
      expect(s.w).toBeGreaterThan(0);
      expect(s.h).toBeGreaterThan(0);
    }
  });

  it('draws the backdrop first and the teaser last; the pieces behind the puppets come first', () => {
    expect(SET[0]?.kind).toBe('backdrop');
    expect(SET.at(-1)?.kind).toBe('teaser');
    const firstFront = SET.findIndex((s) => !s.behindPuppets);
    expect(SET.slice(firstFront).every((s) => !s.behindPuppets)).toBe(true);
  });

  it('flats behind the puppets are further back than z = 0, in front pieces are nearer', () => {
    for (const s of SET) {
      if (s.kind === 'floor') continue;
      expect(s.behindPuppets ? s.z < 0 : s.z > 0).toBe(true);
    }
  });
});

describe('marks and stage sim', () => {
  it('finds the mark under a puppet within tolerance', () => {
    expect(markAt(-2.5)?.id).toBe('m1');
    expect(markAt(0)).toBeNull();
  });

  it('reports who is on a mark as they slide onto it', () => {
    const sim = createStageSim();
    expect(marksOccupied(sim, MARKS)[0]?.id).toBe('m1');
    sim.puppets[0]!.targetX = 0;
    for (let i = 0; i < 300; i++) stepSim(sim, 1 / 60);
    expect(marksOccupied(sim)[0]).toBeNull();
  });

  it('switching puppets whips the camera across to the other one', () => {
    const sim = createStageSim();
    expect(cycleSelected(sim)).toBe(true);
    expect(sim.selected).toBe(1);
    expect(selectPuppet(sim, 1)).toBe(false);
    for (let i = 0; i < 300; i++) stepSim(sim, 1 / 60);
    expect(sim.camera.x.x).toBeCloseTo(2.6, 0);
  });

  it('picks the puppet under a stage point', () => {
    const sim = createStageSim();
    expect(puppetAt(sim, -2.5, 1)).toBe(0);
    expect(puppetAt(sim, 2.7, 1)).toBe(1);
    expect(puppetAt(sim, 0, 1)).toBe(-1);
    expect(puppetAt(sim, -2.5, 6)).toBe(-1);
  });

  it('arrow-key movement drives the selected puppet', () => {
    const sim = createStageSim();
    sim.keyDir = 1;
    for (let i = 0; i < 60; i++) stepSim(sim, 1 / 60);
    expect(sim.puppets[0]!.targetX).toBeGreaterThan(0);
  });
});
