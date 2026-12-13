import * as THREE from 'three';
import type { StageDetail, StagePose, StageRole } from './stage-role';
import { stageColor, fabricBase, uniformHex } from './stage-role';
import { makeHead } from './stage-uniform-head';
import { Section } from './stage-uniform-shape';
import { sleeve, trousers, tunic } from './stage-uniform-tailoring';

export function createUniform(
  role: StageRole,
  detail: StageDetail,
  uniformColor?: string,
): {
  root: THREE.Group;
  pose: (frame: StagePose, left: THREE.Vector3, right: THREE.Vector3) => void;
} {
  const root = new THREE.Group();
  root.name = 'uniform';
  const studio = detail === 'studio',
    guard = role === 'GUARD',
    wind = role === 'BRASS' || role === 'WOODWIND';
  const stationary = role === 'PIT' || role === 'CONDUCTOR';
  const skin = {
    PERCUSSION: 0xc37e53,
    BRASS: 0xedb38c,
    GUARD: 0xe5a580,
    CONDUCTOR: 0xc78966,
    PIT: 0x9c6146,
    WOODWIND: 0xeab693,
    MARCHER: 0xd8946f,
  }[role];
  const color = stageColor(role);
  const trim = guard || role === 'WOODWIND' || role === 'PIT' ? 0xd6e8f6 : 0xffcf69;
  const palette = { role, color, skin, trim };
  const fabric = { base: fabricBase(role), color: new THREE.Color(uniformHex(role, uniformColor)) };
  const jacket = new Section(studio, fabric),
    face = new Section(studio, fabric);
  tunic(jacket, palette);
  makeHead(face, role, color, skin, trim);
  const torso = jacket.build('jacket', root),
    head = face.build('head', root);
  const sides = [1, -1].map((d) => {
    const side = d === 1 ? 'left-' : 'right-';
    const thigh = new Section(studio),
      shin = new Section(studio),
      shoe = new Section(studio);
    const upper = new Section(studio, fabric),
      lower = new Section(studio, fabric),
      hand = new Section(studio);
    trousers(thigh, shin, shoe, d, palette);
    sleeve(upper, lower, hand, d, palette);
    return {
      d,
      thigh: thigh.build(side + 'thigh', root),
      shin: shin.build(side + 'shin', root),
      shoe: shoe.build(side + 'shoe', root),
      upper: upper.build(side + 'arm', root),
      lower: lower.build(side + 'forearm', root),
      hand: hand.build(side + 'hand', root),
    };
  });

  const down = new THREE.Vector3(0, -1, 0),
    axis = new THREE.Vector3(),
    bend = new THREE.Vector3();
  const start = new THREE.Vector3(),
    joint = new THREE.Vector3(),
    pole = new THREE.Vector3();
  const neck = new THREE.Vector3(0, 1.569, 0);

  // Preserve the grip even outside the normal reach, e.g. near the top of a flag arc.
  // When the limb straightens, share any extension proportionally between both bones.
  function solve(target: THREE.Vector3, a: number, b: number) {
    axis.subVectors(target, start);
    const length = axis.length();
    if (length < 0.00001) axis.copy(down);
    else axis.multiplyScalar(1 / length);
    const distance = THREE.MathUtils.clamp(length, Math.abs(a - b) + 0.0001, a + b);
    const along = (distance * distance + a * a - b * b) / (2 * distance);
    const height = Math.sqrt(Math.max(0, a * a - along * along));
    bend.copy(pole).addScaledVector(axis, -pole.dot(axis));
    if (bend.lengthSq() < 1e-8) {
      if (Math.abs(axis.x) < 0.9) bend.set(1, 0, 0).addScaledVector(axis, -axis.x);
      else bend.set(0, 0, 1).addScaledVector(axis, -axis.z);
    }
    joint
      .copy(start)
      .addScaledVector(axis, (along * length) / distance)
      .addScaledVector(bend.normalize(), height);
  }
  function align(node: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, rest: number) {
    axis.subVectors(to, from);
    node.position.copy(from);
    node.scale.y = Math.max(0.0001, axis.length() / rest);
    node.quaternion.setFromUnitVectors(down, axis.normalize());
  }

  function pose(frame: StagePose, left: THREE.Vector3, right: THREE.Vector3) {
    const { dir, beat, moving, clip, handsOnHips } = frame;
    const lift = handsOnHips ? 0 : frame.lift;
    const active = !handsOnHips && !frame.reduced && !frame.prep;
    const planted = stationary && !moving;
    const walk = active && !planted;
    const phase = Math.PI * beat;
    const step = walk ? Math.sin(phase) : 0;
    const travelling = walk && (moving || clip === 'march' || clip === 'march_back');
    const reverse = dir === 'back' || clip === 'march_back';
    const weight = -step * (guard ? 0.026 : 0.014);
    const sway = active && planted ? 0.012 * Math.sin(phase * 0.5) : 0;

    // Shift the hips over the supporting foot. Keep the neck over the instrument.
    torso.rotation.z = (weight - sway) / 0.51;
    torso.position.set(1.47 * Math.sin(torso.rotation.z), lift, 0);
    const side = dir === 'left' ? 1 : dir === 'right' ? -1 : 0;
    if (handsOnHips) {
      // The exercise supplies its reach/hold/return envelope. Local +X is the left ear.
      const amount = frame.stretch ?? 0;
      const pitch = dir === 'front' ? 0.45 : dir === 'back' ? -0.4 : 0;
      head.rotation.set(pitch * amount, 0, -side * 0.4 * amount);
    } else {
      const look = wind || !active ? 0 : 0.5 - 0.5 * Math.cos(phase * 0.5);
      const pitch = dir === 'up' || dir === 'back' ? -1 : dir === 'down' || dir === 'front' ? 1 : 0;
      head.rotation.set(pitch * look * 0.235, side * look * 0.43, 0);
    }
    head.position.copy(neck).applyQuaternion(head.quaternion).negate().add(neck);
    head.position.y += lift;

    for (const { d, thigh, shin, shoe, upper, lower, hand } of sides) {
      const rising = Math.max(0, d * step);
      const stride = travelling
        ? -d * Math.cos(phase) * (reverse ? -0.203 : 0.203)
        : 0.043 * rising;
      const pitchFoot = travelling ? 0.18 * rising - 0.7 * stride : 0.23 * rising;
      // The sole extends from -.070 (heel) to +.176 (toe), measured from the ankle.
      const rolling = (pitchFoot > 0 ? 0.176 : -0.07) * Math.sin(pitchFoot);
      const clearance = rising * (travelling ? 0.058 : guard ? 0.122 : 0.093);
      shoe.position.set(
        d * (handsOnHips ? 0.06 : planted ? 0.142 : guard ? 0.112 : 0.09),
        0.077 * Math.cos(pitchFoot) + rolling + clearance,
        stride,
      );
      shoe.rotation.set(pitchFoot, d * (handsOnHips ? 0.024 : planted ? 0.19 : 0.059), 0, 'YXZ');
      start.set(0.084 * d + weight - sway, 0.914 + lift, 0);
      pole.set(d * 0.069, 0, 1);
      solve(shoe.position, 0.415, 0.421);
      align(thigh, start, joint, 0.413);
      align(shin, joint, shoe.position, 0.422);

      const grip = d > 0 ? left : right;
      start
        .set(d * 0.205, 1.43, 0)
        .applyQuaternion(torso.quaternion)
        .add(torso.position);
      if (handsOnHips) pole.set(d, 0, -0.27);
      else if (role === 'MARCHER') pole.set(d * 0.27, -0.1, -1);
      else if (guard) pole.set(d * 0.74, -0.87, -0.64);
      else pole.set(d * (wind ? 0.77 : 0.65), -1, -0.49);
      const rest = !handsOnHips && role === 'MARCHER';
      solve(grip, rest ? 0.278 : 0.312, rest ? 0.297 : 0.355);
      align(upper, start, joint, 0.315);
      align(lower, joint, grip, 0.358);
      hand.position.copy(grip);
      if (handsOnHips) hand.rotation.set(-0.78, -0.24 * d, -0.59 * d, 'YXZ');
      else hand.quaternion.copy(lower.quaternion);
      // Keep each grip exactly on the supplied landmark, with the glove outside the belt.
      for (const glove of hand.children) glove.position.x = handsOnHips ? d * 0.028 : 0;
    }
  }
  return { root, pose };
}
