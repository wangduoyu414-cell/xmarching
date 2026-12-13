import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createUniform } from './stage-uniform';
import { createEquipment } from './stage-equipment';
import { STAGE_ROLES, stagePose } from './stage-role';

describe('marching uniforms', () => {
  it.each(STAGE_ROLES)('%s maintains its grip and contact with the floor', (role) => {
    const instrument = createEquipment(role, 'field');
    const { root, pose } = createUniform(role, 'field');
    const left = new THREE.Vector3(),
      right = new THREE.Vector3();
    const soles = ['left-shoe', 'right-shoe'].map((name) => root.getObjectByName(name)!);
    const footBounds = new THREE.Box3();
    let batches = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) batches++;
    });
    expect(batches).toBeLessThanOrEqual(20);
    for (let sample = 0; sample < 32; sample++) {
      const moving = sample >= 16;
      const frame = stagePose(
        sample / 8,
        moving,
        moving ? 'march' : 'mark_time',
        'left',
        false,
        false,
        role,
      );
      instrument.pose(frame, left, right);
      pose(frame, left, right);
      expect(root.getObjectByName('left-hand')!.position.distanceTo(left)).toBeLessThan(1e-6);
      expect(root.getObjectByName('right-hand')!.position.distanceTo(right)).toBeLessThan(1e-6);
      const floor = Math.min(...soles.map((sole) => footBounds.setFromObject(sole, true).min.y));
      expect(Math.abs(floor)).toBeLessThan(0.002);
    }
  });
  it('uses the same neutral stance for preparation, halt and reduced motion', () => {
    const { pose, root } = createUniform('MARCHER', 'studio');
    const instrument = createEquipment('MARCHER', 'studio');
    const left = new THREE.Vector3(),
      right = new THREE.Vector3();
    function sample(clip: string, prep: boolean, reduced: boolean) {
      const frame = stagePose(0.55, true, clip, 'front', prep, reduced, 'MARCHER');
      instrument.pose(frame, left, right);
      pose(frame, left, right);
      root.updateMatrixWorld(true);
      return root.children.map((part) => part.matrixWorld.toArray());
    }
    const halt = sample('halt', false, false);
    expect(sample('march', true, false)).toEqual(halt);
    expect(sample('march', false, true)).toEqual(halt);
    expect(sample('march', false, false)).not.toEqual(halt);
  });

  it('holds the feet together and elbows out throughout the neck exercise', () => {
    const { pose, root } = createUniform('PERCUSSION', 'studio');
    const left = new THREE.Vector3(0.146, 1.009, 0.035),
      right = new THREE.Vector3(-0.146, 1.009, 0.035);
    const part = (name: string) => root.getObjectByName(name)!;
    function stretchAt(beat: number, dir: string, stretch: number) {
      const frame = stagePose(beat, true, 'march', dir, false, false, 'PERCUSSION');
      pose({ ...frame, handsOnHips: true, stretch }, left, right);
      root.updateMatrixWorld(true);
      return root.children
        .filter((node) => node.name !== 'head')
        .map((node) => node.matrixWorld.toArray());
    }
    const neutral = stretchAt(0, '', 0);
    for (const [direction, sign] of [
      ['left', 1],
      ['right', -1],
    ] as const) {
      const foot = part(direction + '-shoe');
      expect(foot.position.x * sign).toBeLessThan(0.065);
      expect(new THREE.Box3().setFromObject(foot, true).min.y).toBeCloseTo(0, 5);
      expect(part(direction + '-forearm').position.x * sign).toBeGreaterThan(0.32);
      expect(part(direction + '-hand').position).toEqual(sign === 1 ? left : right);
    }
    const head = part('head');
    for (const [dir, pitch, roll] of [
      ['front', 0.45, 0],
      ['back', -0.4, 0],
      ['left', 0, -0.4],
      ['right', 0, 0.4],
    ] as const) {
      for (const [beat, amount] of [
        [4.5, 0.25],
        [7, 1],
        [10.5, 0.75],
        [12, 0],
      ]) {
        expect(stretchAt(beat, dir, amount)).toEqual(neutral);
        expect(head.rotation.x).toBeCloseTo(pitch * amount);
        expect(head.rotation.z).toBeCloseTo(roll * amount);
        expect(head.rotation.y).toBe(0);
      }
    }
  });
});
