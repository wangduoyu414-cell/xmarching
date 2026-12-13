import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createEquipment } from './stage-equipment';
import { stagePose, STAGE_ROLES, type StageRole } from './stage-role';

const left = new THREE.Vector3(),
  right = new THREE.Vector3();
const frame = (role: StageRole, beat: number, reduced = false) =>
  stagePose(beat, true, 'march', '', false, reduced, role);

it.each(STAGE_ROLES)('%s keeps both grips reachable and field geometry static', (role) => {
  const { root, pose } = createEquipment(role, 'field');
  const parts: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) parts.push(node);
  });
  const versions = () =>
    parts.map((part) => {
      const attr = part.geometry.getAttribute('position');
      return attr instanceof THREE.BufferAttribute ? attr.version : attr.data.version;
    });
  const initial = versions();
  const shoulder = new THREE.Vector3();
  let reach = 0;
  for (let i = 0; i <= 64; i++) {
    const f = frame(role, i / 16);
    left.setScalar(NaN);
    right.setScalar(NaN);
    pose(f, left, right);
    reach = Math.max(
      reach,
      left.distanceTo(shoulder.set(0.205, 1.43 + f.lift, 0)),
      right.distanceTo(shoulder.set(-0.205, 1.43 + f.lift, 0)),
    );
  }
  expect(reach).toBeLessThan(0.59);
  expect(versions()).toEqual(initial);
  pose(frame(role, 0, true), left, right);
  const rest = [left.clone(), right.clone()];
  pose(frame(role, 1.5, true), left, right);
  expect([left, right]).toEqual(rest);
});

it.each(['PERCUSSION', 'PIT'] as const)('%s alternates strikes on the playing surface', (role) => {
  const { root, pose } = createEquipment(role, 'studio');
  const pit = role === 'PIT';
  const sticks = root.getObjectsByProperty('name', pit ? 'marimba-mallet' : 'snare-stick');
  expect(sticks).toHaveLength(2);
  for (let beat = 0; beat < 4; beat++) {
    pose(frame(role, beat), left, right);
    root.updateMatrixWorld();
    const hand = beat % 2 === 0 ? right : left;
    const tips = sticks.map((s) =>
      new THREE.Vector3(0, pit ? 0.247 : 0.273, 0).applyMatrix4(s.matrixWorld),
    );
    const hit = sticks.findIndex((s) => s.position.equals(hand));
    expect(tips[hit].y).toBeCloseTo(pit ? 0.989 : 1.114, 5);
    expect(tips[1 - hit].y).toBeGreaterThan(tips[hit].y + 0.12);
  }
});

it.each(['BRASS', 'WOODWIND'] as const)('%s pivots at the lips during a step', (role) => {
  const { root, pose } = createEquipment(role, 'studio');
  for (const beat of [0, 0.5, 1.25, 3.5]) {
    const f = frame(role, beat);
    pose(f, left, right);
    expect(root.children[0].position.toArray()).toEqual([0, 1.605 + f.lift, 0.119]);
  }
});

it.each(['field', 'studio'] as const)('raises the %s horn once, pivoting at the lips', (detail) => {
  const { root, pose } = createEquipment('BRASS', detail);
  const horn = root.children[0];
  function pitch(elapsed: number, prep = false, reduced = false) {
    const f = stagePose(8 + elapsed, true, 'horn_up', '', prep, reduced, 'BRASS');
    pose({ ...f, clipProgress: Math.min(elapsed, 1) }, left, right);
    expect(horn.position.toArray()).toEqual([0, 1.605 + f.lift, 0.119]);
    const shoulder = new THREE.Vector3(0.205, 1.43 + f.lift, 0);
    expect(left.distanceTo(shoulder)).toBeLessThan(0.59);
    shoulder.x *= -1;
    expect(right.distanceTo(shoulder)).toBeLessThan(0.59);
    return horn.rotation.x;
  }
  const ready = pitch(0);
  const middle = pitch(0.5);
  const playing = pitch(1);
  expect(ready).toBeGreaterThan(middle);
  expect(middle).toBeGreaterThan(playing);
  expect(pitch(3.5)).toBe(playing);
  expect(pitch(0.75, true)).toBe(ready);
  expect(pitch(0, false, true)).toBe(playing);
});

it('keeps the waving silk in frame and both hands on the pole', () => {
  const { root, pose } = createEquipment('GUARD', 'studio');
  const bounds = new THREE.Box3();
  const silk = root.getObjectByName('guard-silk') as THREE.Mesh;
  const positions = silk.geometry.getAttribute('position');
  const start = positions.getZ(positions.count - 1);
  for (let i = 0; i <= 32; i++) {
    pose(frame('GUARD', i / 8), left, right);
    root.updateMatrixWorld();
    bounds.expandByObject(root, true);
    for (const hand of [left, right]) {
      const grip = root.worldToLocal(hand.clone());
      expect(Math.hypot(grip.x, grip.z)).toBeLessThan(1e-6);
    }
  }
  expect(positions.getZ(positions.count - 1)).not.toBeCloseTo(start, 4);
  expect(bounds.max.y).toBeLessThan(2.56);
  expect(bounds.max.x).toBeLessThan(1.55);
});
