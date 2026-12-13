import * as THREE from 'three';
import { describe, it, expect, vi } from 'vitest';
import {
  createPerformerSampler,
  parseTimelineV1,
  STAGE_ROLES,
  stageAvatar,
  stageColor,
  stageRole,
  uniformHex,
} from './index';
import { createBand, releaseObjects } from './stage-actors';
import { stagePose } from './stage-role';

const formation = (count: number) =>
  parseTimelineV1({
    bpm: 96,
    meter: '4/4',
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
    ],
    segments: [{ type: 'exercise', from: 0, to: 8, id: 'A' }],
    tracks: {
      performers: Array.from({ length: count }, (_, i) => ({
        id: 'm' + i,
        section: 'COLOR_GUARD',
        positions: { A: [i, 0], B: [i, 4] },
      })),
    },
  });
describe('stage roles', () => {
  it('accepts a solid uniform color and keeps legacy defaults when it is absent', () => {
    const source = { bpm: 96, segments: [{ type: 'exercise', from: 0, to: 4, id: 'A' }] };
    expect(uniformHex('CONDUCTOR')).toBe('#FFFAEC');
    expect(parseTimelineV1(source)).not.toHaveProperty('uniformColor');
    expect(parseTimelineV1({ ...source, uniformColor: '#Aafe04' }).uniformColor).toBe('#Aafe04');
    for (const invalid of ['red', '#FFF', '#123456FF', '#123456\n', null]) {
      expect(() => parseTimelineV1({ ...source, uniformColor: invalid })).toThrow(/#RRGGBB/);
      expect(() =>
        parseTimelineV1({
          ...source,
          tracks: { performers: [{ id: 'p', positions: {}, uniformColor: invalid }] },
        }),
      ).toThrow(/#RRGGBB/);
    }
  });
  it('keeps colors on the correct uniforms as the followed seat changes within one section', () => {
    const scene = new THREE.Scene();
    const timeline = formation(2);
    timeline.performers[0].uniformColor = '#1A3A5C';
    timeline.performers[1].uniformColor = '#FF7654';
    const band = createBand(
      scene,
      timeline,
      new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()),
    );
    band.update(1, null, false, true);
    const jackets = scene.getObjectByName('jacket-fabric') as THREE.InstancedMesh;
    const read = (i: number) => {
      const tint = new THREE.Color();
      jackets.getColorAt(i, tint);
      return tint.getHexString();
    };
    const closeup = () => {
      const jacket = scene.getObjectByName('GUARD')!.getObjectByName('jacket-fabric') as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >;
      return jacket.material.color.getHexString();
    };
    expect(jackets.count).toBe(2);
    expect([read(0), read(1)]).toEqual(['1a3a5c', 'ff7654']);
    band.update(1, 0, false, false);
    expect([closeup(), read(0)]).toEqual(['1a3a5c', 'ff7654']);
    band.update(1, 1, false, false);
    expect([closeup(), read(0)]).toEqual(['ff7654', '1a3a5c']);
    band.update(1, null, false, true);
    expect([read(0), read(1)]).toEqual(['1a3a5c', 'ff7654']);
    releaseObjects(scene);
  });
  it('preserves legacy spellings and maps the solo avatar back to its section', () => {
    expect(STAGE_ROLES.map((role) => stageRole(stageAvatar(role)))).toEqual(STAGE_ROLES);
    expect(new Set(STAGE_ROLES.map(stageColor)).size).toBe(STAGE_ROLES.length);
    expect(stageRole('drum-major-01')).toBe('CONDUCTOR');
    expect(stageRole('front_ensemble')).toBe('PIT');
    expect(stageRole('BATTERY')).toBe('PERCUSSION');
    expect(stageRole(formation(1).avatar)).toBe('GUARD');
    expect(stageRole('legacy')).toBe('MARCHER');
  });
  it('respects preparation beats, a halt and reduced motion', () => {
    expect(stagePose(0.5, true, 'march', '', false, false, 'BRASS').lift).toBeCloseTo(0.024);
    expect(stagePose(0.5, true, 'march', '', false, true, 'BRASS').lift).toBe(0);
    expect(stagePose(0.5, true, 'halt', '', false, false, 'BRASS').lift).toBe(0);
    expect(stagePose(0.5, true, 'march', '', true, false, 'BRASS').lift).toBe(0);
  });
  it('follows the original joint warmup and stays still through all four hold beats', () => {
    const timeline = parseTimelineV1({
      bpm: 80,
      avatar: 'drummer-01',
      segments: [
        { from: 0, to: 4, type: 'prep', stance: 'feet_together_hands_on_hips' },
        {
          from: 4,
          to: 12,
          type: 'exercise',
          id: 'neck_stretch',
          pattern: [{ dir: 'left', counts: 8 }],
          count_breakdown: { reach: [1, 2], hold: [3, 6], return: [7, 8] },
        },
      ],
    });
    function frame(at: number) {
      const cue = timeline.sheet.beats[Math.min(11, Math.floor(at))];
      return stagePose(
        at,
        false,
        'march',
        cue.dir ?? '',
        cue.type === 'prep',
        false,
        'PERCUSSION',
        cue,
      );
    }
    expect(frame(0)).toMatchObject({ handsOnHips: true, lift: 0 });
    expect(frame(5).stretch).toBeCloseTo(0.5);
    for (const beat of [6, 7, 8, 9, 9.9])
      expect(frame(beat)).toMatchObject({ handsOnHips: true, stretch: 1, lift: 0, dir: 'left' });
    expect(frame(11).stretch).toBeCloseTo(0.5);
    expect(frame(12).stretch).toBe(0);
  });
  it('never borrows a later halt during a gap between action clips', () => {
    const timeline = formation(1);
    const sample = createPerformerSampler(
      { ...timeline.performers[0], actions: [{ from: 6, to: 8, clip: 'halt' }] },
      timeline.sets,
    );
    expect(sample(3)).toMatchObject({ activeClip: 'march_in_place', moving: true, z: 1.5 });
    expect(sample(6)).toMatchObject({ activeClip: 'halt', clipStart: 6, z: 3 });
  });
  it('instances a section, keeps exact seat positions and replaces only the followed seat', () => {
    const scene = new THREE.Scene();
    const timeline = formation(64);
    const band = createBand(
      scene,
      timeline,
      new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()),
    );
    band.update(3, null, false, true);
    const parts = scene.children.filter(
      (obj): obj is THREE.InstancedMesh => obj instanceof THREE.InstancedMesh,
    );
    expect(parts.length).toBeGreaterThan(4);
    expect(parts.length).toBeLessThan(40);
    expect(parts.every((m) => m.count === 64)).toBe(true);
    expect(band.actors[8].mesh.position.toArray()).toEqual([8, 0, 1.5]);
    band.update(3, 8, false, false);
    expect(scene.getObjectByName('GUARD')?.position.toArray()).toEqual([8, 0, 1.5]);
    expect(parts.filter((m) => m.count === 64)).toHaveLength(2);
    expect(parts.slice(2).every((m) => m.count === 63)).toBe(true);
    band.update(0, null, true, true);
    expect(parts.every((m) => m.count === 64)).toBe(true);
    expect(scene.getObjectByName('GUARD')).toBeUndefined();
    const freed = vi.fn();
    parts[0].addEventListener('dispose', freed);
    releaseObjects(scene);
    expect(freed).toHaveBeenCalledOnce();
  });
});
