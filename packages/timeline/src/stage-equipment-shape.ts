import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StageDetail } from './stage-role';

export type Point = [number, number, number];
export const up = new THREE.Vector3(0, 1, 0);

/** 同步运动且质地相同的零件合为一件，用顶点色保留各自的漆色。 */
export class Parts {
  private pieces: THREE.BufferGeometry[] = [];
  readonly close: boolean;

  constructor(detail: StageDetail) {
    this.close = detail === 'studio';
  }

  add(g: THREE.BufferGeometry, color: number) {
    const paint = new THREE.Color(color);
    const rgb = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < rgb.length; i += 3) paint.toArray(rgb, i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.pieces.push(g);
  }

  box(center: Point, size: Point, color: number) {
    this.add(new THREE.BoxGeometry(...size).translate(...center), color);
  }

  rod(a: Point, b: Point, radius: number, color: number, endRadius = radius, sides?: number) {
    const start = new THREE.Vector3(...a);
    const axis = new THREE.Vector3(...b).sub(start);
    const middle = start.addScaledVector(axis, 0.5);
    const g = new THREE.CylinderGeometry(
      endRadius,
      radius,
      axis.length(),
      sides ?? (this.close ? 12 : 6),
    );
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    this.add(g.translate(middle.x, middle.y, middle.z), color);
  }

  ball(center: Point, radius: number, color: number) {
    this.add(
      new THREE.SphereGeometry(radius, this.close ? 16 : 8, this.close ? 10 : 5).translate(
        ...center,
      ),
      color,
    );
  }

  bend(path: Point[], radius: number, color: number) {
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
    this.add(
      new THREE.TubeGeometry(
        curve,
        path.length * (this.close ? 5 : 2),
        radius,
        this.close ? 12 : 6,
      ),
      color,
    );
  }

  /** 回转曲面，沿 +Z 的轴向距离和半径。内壁的轮廓反向返回喉部。 */
  bell(origin: Point, profile: [number, number][], color: number) {
    const g = new THREE.LatheGeometry(
      profile.map(([z, r]) => new THREE.Vector2(r, z)),
      this.close ? 48 : 16,
    );
    this.add(g.rotateX(Math.PI / 2).translate(...origin), color);
  }

  mesh(name: string, metalness = 0.08) {
    const geometry = mergeGeometries(this.pieces);
    this.pieces.length = 0;
    const material = this.close
      ? new THREE.MeshStandardMaterial({
          vertexColors: true,
          metalness,
          roughness: metalness > 0.2 ? 0.27 : 0.57,
        })
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = this.close;
    return mesh;
  }
}
