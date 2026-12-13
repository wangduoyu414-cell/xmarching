import * as THREE from 'three';
import { createPerformerSampler, type TimelineV1 } from './index';
import { createEquipment } from './stage-equipment';
import { createUniform } from './stage-uniform';
import {
  stageColor,
  stagePose,
  stageRole,
  uniformHex,
  type StageDetail,
  type StagePose,
  type StageRole,
} from './stage-role';

export function createPerformer(role: StageRole, detail: StageDetail, uniformColor?: string) {
  const uniform = createUniform(role, detail, uniformColor);
  const equipment = createEquipment(role, detail);
  const root = new THREE.Group();
  root.name = role;
  root.add(uniform.root, equipment.root);
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  function pose(frame: StagePose) {
    // The instrument owns the grips. Hands and elbows solve to the same anchors every frame.
    equipment.root.visible = !frame.handsOnHips;
    if (frame.handsOnHips) {
      left.set(0.146, 1.009, 0.035);
      right.set(-0.146, 1.009, 0.035);
    } else equipment.pose(frame, left, right);
    uniform.pose(frame, left, right);
  }
  return { root, pose };
}

export function releaseObjects(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Sprite) {
      if (!(obj instanceof THREE.Sprite)) geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach((item) => materials.add(item));
      else materials.add(obj.material);
    }
  });
  geometries.forEach((item) => item.dispose());
  materials.forEach((item) => item.dispose());
}

function dynamicInstances(scene: THREE.Scene, source: THREE.Mesh, count: number) {
  const mesh = new THREE.InstancedMesh(source.geometry, source.material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = source.renderOrder;
  mesh.name = source.name;
  scene.add(mesh);
  return mesh;
}

/** All seats in a section reuse the same body, grip solver and geometry. Only the
 * followed performer is promoted to the solo model. The ordering of the source
 * seats stays intact for picking, assignment targets and the two beat guides. */
export function createBand(scene: THREE.Scene, timeline: TimelineV1, contact: THREE.Mesh) {
  const actors = timeline.performers.map((pf) => ({
    pf,
    role: stageRole(pf.section),
    fabric: new THREE.Color(uniformHex(stageRole(pf.section), pf.uniformColor)),
    mesh: new THREE.Object3D(),
    sample: createPerformerSampler(pf, timeline.sets),
  }));
  const count = Math.max(1, actors.length);
  const shadow = dynamicInstances(scene, contact, count);
  const markers = dynamicInstances(
    scene,
    new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.38, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    ),
    count,
  );
  const matrix = new THREE.Matrix4();
  const sections = new Map<StageRole, ReturnType<typeof section>>();
  function section(role: StageRole) {
    // One white fabric per role, tinted with instance colors, even if every seat has its own palette.
    const model = createPerformer(role, 'field', '#FFFFFF');
    const parts: { source: THREE.Mesh; instances: THREE.InstancedMesh }[] = [];
    const capacity = actors.filter((actor) => actor.role === role).length;
    model.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh)
        parts.push({ source: obj, instances: dynamicInstances(scene, obj, capacity) });
    });
    return { model, parts, used: 0, previous: '' };
  }
  actors.forEach(({ role }, i) => {
    if (!sections.has(role)) sections.set(role, section(role));
    markers.setColorAt(i, new THREE.Color(stageColor(role)));
  });
  let solo:
    { role: StageRole; color?: string; model: ReturnType<typeof createPerformer> } | undefined;
  let lastBeat = -1,
    lastFocus: number | null = null,
    lastReduced = false;
  function update(beat: number, focus: number | null, reduced: boolean, showMarkers: boolean) {
    markers.visible = showMarkers;
    if (beat === lastBeat && focus === lastFocus && reduced === lastReduced) return;
    const colorsChanged = lastBeat < 0 || focus !== lastFocus;
    lastBeat = beat;
    lastFocus = focus;
    lastReduced = reduced;
    const selected = focus === null ? null : actors[focus];
    if (solo && (solo.role !== selected?.role || solo.color !== selected?.pf.uniformColor)) {
      scene.remove(solo.model.root);
      releaseObjects(solo.model.root);
      solo = undefined;
    }
    if (selected && !solo) {
      solo = {
        role: selected.role,
        color: selected.pf.uniformColor,
        model: createPerformer(selected.role, 'studio', selected.pf.uniformColor),
      };
      scene.add(solo.model.root);
    }
    const cue = timeline.sheet.beats[Math.min(timeline.sheet.beats.length - 1, Math.floor(beat))];
    for (const group of sections.values()) {
      group.used = 0;
      group.previous = '';
    }
    actors.forEach((actor, i) => {
      const { role, mesh } = actor;
      const sample = actor.sample(beat);
      const direction =
        beat === 0 || beat === timeline.totalBeats
          ? actor.sample(beat === 0 ? 0.001 : Math.max(0, beat - 0.001))
          : sample;
      mesh.position.set(sample.x, 0, sample.z);
      mesh.rotation.y = direction.heading;
      mesh.updateMatrix();
      const clip = direction.clipStart === undefined && cue?.move ? cue.move : direction.activeClip;
      const frame = stagePose(
        beat,
        direction.moving,
        clip,
        cue?.dir ?? '',
        cue?.type === 'prep',
        reduced,
        role,
        cue,
        direction.clipStart,
      );
      if (i === focus && solo) {
        solo.model.root.position.copy(mesh.position);
        solo.model.root.rotation.copy(mesh.rotation);
        solo.model.pose(frame);
      } else {
        const group = sections.get(role)!;
        const signature =
          Number(frame.moving) + ':' + frame.clip + ':' + (frame.clipProgress ?? '');
        if (signature !== group.previous) {
          group.model.pose(frame);
          group.model.root.updateMatrixWorld(true);
          group.previous = signature;
        }
        for (const { instances, source } of group.parts) {
          matrix.multiplyMatrices(mesh.matrix, source.matrixWorld);
          if (frame.handsOnHips) {
            let node: THREE.Object3D | null = source;
            while (node && node.visible) node = node.parent;
            if (node) matrix.makeScale(0, 0, 0);
          }
          instances.setMatrixAt(group.used, matrix);
          if (colorsChanged && source.userData.uniformFabric)
            instances.setColorAt(group.used, actor.fabric);
        }
        group.used++;
      }
      shadow.setMatrixAt(i, matrix.makeTranslation(sample.x - 0.05, 0.016, sample.z - 0.04));
      markers.setMatrixAt(i, matrix.makeTranslation(sample.x, 0.023, sample.z));
    });
    for (const group of sections.values())
      for (const { instances } of group.parts) {
        instances.count = group.used;
        instances.instanceMatrix.needsUpdate = true;
        if (colorsChanged && instances.instanceColor) instances.instanceColor.needsUpdate = true;
      }
    shadow.count = markers.count = actors.length;
    shadow.instanceMatrix.needsUpdate = true;
    markers.instanceMatrix.needsUpdate = true;
  }
  return { actors, update };
}
