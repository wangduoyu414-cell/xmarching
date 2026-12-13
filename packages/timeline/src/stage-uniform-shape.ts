import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Point = [x: number, y: number, z: number];
export type Ring = [y: number, width: number, depth: number, z?: number, x?: number];
type Finish = 'matte' | 'metal' | 'leather';
type Fabric = { base: number; color: THREE.Color };

/** All dimensions are in metres. A ring describes an elliptical cross section at y. */
export function radial([y, w, d, z = 0, x = 0]: Ring, angle: number): Point {
  return [x + w * Math.sin(angle), y, z + d * Math.cos(angle)];
}

/** One rigid section. Batch its coloured panels by finish before animation starts. */
export class Section {
  readonly node = new THREE.Group();
  private readonly parts: Record<Finish | 'fabric', THREE.BufferGeometry[]> = {
    fabric: [],
    matte: [],
    metal: [],
    leather: [],
  };
  constructor(
    readonly studio: boolean,
    private readonly fabric?: Fabric,
  ) {}

  private add(geometry: THREE.BufferGeometry, tint: number, finish: Finish) {
    geometry.deleteAttribute('uv');
    // Only primary matte panels are dyeable. Never tint skin, gloves, medals or instruments.
    const dyed = finish === 'matte' && tint === this.fabric?.base;
    const color = new THREE.Color(dyed ? 0xffffff : tint);
    const data = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < data.length; i += 3) color.toArray(data, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
    this.parts[dyed ? 'fabric' : this.studio ? finish : 'matte'].push(geometry);
  }

  surface(
    color: number,
    cols: number,
    rows: number,
    sample: (u: number, v: number) => Point,
    finish: Finish = 'matte',
    wrap = false,
  ) {
    const vertices: number[] = [];
    const indices: number[] = [];
    const stride = wrap ? cols : cols + 1;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < stride; i++) {
        vertices.push(...sample(i / cols, j / rows));
        if (j === rows || i === cols) continue;
        const a = j * stride + i;
        const b = j * stride + ((i + 1) % stride);
        indices.push(a, b, a + stride, b, b + stride, a + stride);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    this.add(geometry, color, finish);
  }

  loft(
    color: number,
    rings: Ring[],
    segments = this.studio ? 24 : 8,
    finish: Finish = 'matte',
    caps = true,
    sculpt?: (p: Point, angle: number) => Point,
  ) {
    const at = (ring: Ring, a: number) => {
      const p = radial(ring, a);
      return sculpt ? sculpt(p, a) : p;
    };
    this.surface(
      color,
      segments,
      rings.length - 1,
      (u, v) => at(rings[Math.round(v * (rings.length - 1))], u * Math.PI * 2),
      finish,
      true,
    );
    if (!caps) return;
    for (const i of [0, rings.length - 1]) {
      const points: number[] = [];
      const index: number[] = [];
      for (let k = 0; k < segments; k++) {
        points.push(...at(rings[i], ((i ? 1 : -1) * k * 2 * Math.PI) / segments));
        if (k >= 2) index.push(0, k - 1, k);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      this.add(geometry, color, finish);
    }
  }

  oval(color: number, center: Point, size: Point, finish: Finish = 'matte', roll = 0) {
    const shape = new THREE.SphereGeometry(1, this.studio ? 16 : 7, this.studio ? 10 : 4);
    this.add(
      shape
        .scale(...size)
        .rotateZ(roll)
        .translate(...center),
      color,
      finish,
    );
  }

  cord(color: number, radius: number, path: Point[], finish: Finish = 'matte') {
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(curve, Math.max(3, path.length * 2), radius, 6), color, finish);
  }

  build(name: string, root: THREE.Group) {
    this.node.name = name;
    root.add(this.node);
    for (const finish of ['matte', 'leather', 'metal', 'fabric'] as const) {
      const parts = this.parts[finish];
      if (!parts.length) continue;
      const geometry = mergeGeometries(parts);
      const material = this.studio
        ? new THREE.MeshStandardMaterial({
            vertexColors: true,
            metalness: finish === 'metal' ? 0.55 : 0.01,
            roughness: finish === 'metal' ? 0.29 : finish === 'leather' ? 0.37 : 0.82,
          })
        : new THREE.MeshLambertMaterial({ vertexColors: true });
      const mesh = new THREE.Mesh(geometry, material);
      if (finish === 'fabric' && this.fabric) {
        mesh.userData.uniformFabric = true;
        material.color.copy(this.fabric.color);
      }
      mesh.name = name + '-' + finish;
      mesh.castShadow = mesh.receiveShadow = true;
      this.node.add(mesh);
      parts.length = 0;
    }
    return this.node;
  }
}
