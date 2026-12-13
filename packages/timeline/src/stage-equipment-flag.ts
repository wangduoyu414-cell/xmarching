import * as THREE from 'three';
import type { StageDetail, StagePose } from './stage-role';
import { Parts } from './stage-equipment-shape';

/** 条带边界各保留一排顶点，让曲线拼色清晰，布料两侧均可见。 */
function silk(close: boolean) {
  const colors = [0x162e6d, 0x2457c2, 0x37c0e8, 0xfffaec, 0xffb62c, 0x215ec5, 0x132e7b];
  const cols = close ? 40 : 12;
  const rows = close ? 4 : 1;
  const stride = cols + 1;
  const count = stride * (rows + 1) * colors.length;
  const rgb = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const indices: number[] = [];
  let k = 0;
  for (let i = 0; i < colors.length; i++) {
    const color = new THREE.Color(colors[i]);
    for (let j = 0; j <= rows; j++) {
      for (let h = 0; h <= cols; h++, k++) {
        const u = h / cols;
        const curve = 0.17 - 0.13 * Math.sin(u * Math.PI * 1.28) + 0.29 * u;
        const seams = [0, 0.029, curve, curve + 0.117, curve + 0.182, curve + 0.266, 0.974, 1];
        uv[k * 2] = u;
        uv[k * 2 + 1] = THREE.MathUtils.lerp(seams[i], seams[i + 1], j / rows);
        color.toArray(rgb, k * 3);
        if (h !== cols && j !== rows)
          indices.push(k, k + 1, k + stride, k + 1, k + 1 + stride, k + stride);
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  const xyz = new THREE.BufferAttribute(new Float32Array(3 * count), 3);
  if (close) xyz.setUsage(THREE.DynamicDrawUsage);
  geom.setAttribute('position', xyz);
  geom.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geom.setIndex(indices);
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.48, 0.815, 0), 0.7);
  const fabric = { side: THREE.DoubleSide, vertexColors: true } as const;
  const mesh = new THREE.Mesh(
    geom,
    close
      ? new THREE.MeshStandardMaterial({ ...fabric, roughness: 0.72 })
      : new THREE.MeshLambertMaterial(fabric),
  );
  mesh.name = 'guard-silk';
  mesh.castShadow = mesh.receiveShadow = close;
  function wave(t: number) {
    for (let i = 0; i < count; i++) {
      const u = uv[2 * i],
        v = uv[2 * i + 1];
      const a = u * 11.2 + v * 2.25 - t;
      const b = u * 19.3 - v * 3.4 - t * 1.17;
      const fold = 0.086 * Math.sin(a) + 0.024 * Math.sin(b);
      xyz.setXYZ(
        i,
        0.012 + u * (0.893 + 0.018 * Math.sin(a)),
        0.502 + 0.624 * v + u * (0.036 * Math.sin(a - 0.36) - 0.048 * u),
        u * fold,
      );
    }
    xyz.needsUpdate = true;
    geom.computeVertexNormals();
  }
  wave(0);
  return { mesh, wave };
}

export function createFlag(detail: StageDetail) {
  const root = new THREE.Group();
  const pole = new Parts(detail);
  pole.rod([0, -0.66, 0], [0, 1.157, 0], 0.015, 0xe5eaf3);
  pole.rod([0, 0.496, 0], [0, 1.132, 0], 0.02, 0x164cba);
  for (const y of [-0.171, 0.171]) {
    pole.rod([0, y - 0.084, 0], [0, y + 0.084, 0], 0.017, 0x14203e);
    for (const d of [-0.083, 0.077])
      pole.rod([0, y + d, 0], [0, y + d + 0.008, 0], 0.018, 0xffce55);
  }
  for (const y of [-0.664, 1.142]) pole.rod([0, y, 0], [0, y + 0.033, 0], 0.022, 0xffc353);
  const silkPanel = silk(pole.close);
  root.add(pole.mesh('guard-pole', 0.32), silkPanel.mesh);
  return {
    root,
    pose(f: StagePose, l: THREE.Vector3, r: THREE.Vector3) {
      const t = f.prep || f.reduced ? 0 : (f.beat * Math.PI) / 2;
      root.position.set(0.107 - 0.015 * Math.sin(t), 1.333 + 0.04 * Math.cos(t) + f.lift, 0.342);
      root.rotation.set(
        0.083 + 0.045 * Math.sin(t),
        0.16 * Math.cos(t),
        -0.395 - 0.265 * Math.sin(t),
        'YXZ',
      );
      l.set(0, 0.171, 0).applyQuaternion(root.quaternion).add(root.position);
      r.set(0, -0.171, 0).applyQuaternion(root.quaternion).add(root.position);
      if (pole.close) silkPanel.wave(t * 2.75);
    },
  };
}
