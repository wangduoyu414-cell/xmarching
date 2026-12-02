/**
 * Three.js 3D 舞台引擎（WP1.9 / FR-56）：
 * - createAvatarStage：单人虚拟示范员（参考 docs/07-附-虚拟示范员演示.html，2-bone IK + 球面机位插值 + 镜像）
 * - createDrillStage：多人 3D 队形场地（参考 docs/06-附-3D时间轴演示.html，按 XM_TIMELINE_V1 sets/positions 逐拍插值 + 我的位置跟踪）
 *
 * 仅在客户端动态加载，不依赖外部模型 CDN，卸载时彻底释放 WebGL 资源。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { samplePerformerAt, type TimelineV1 } from './index';

export type AvatarCameraMode = 'story' | 'front' | 'side' | 'angle' | 'top' | 'mirror' | 'free';
export type DrillCameraMode = 'stands' | 'top' | 'side' | 'me' | 'free';

export interface AvatarStageController {
  setBeat: (beat: number) => void;
  setCamera: (mode: AvatarCameraMode) => void;
  dispose: () => void;
}

export interface DrillStageController {
  setBeat: (beat: number) => void;
  setCamera: (mode: DrillCameraMode) => void;
  setMySpot: (index: number) => void;
  dispose: () => void;
}

/** 与官网/学堂日场声部四色严格对齐：朱红打击乐、藤黄铜管、石青旗舞、石绿指挥 */
const SECTION_COLOR: Record<string, number> = {
  PERCUSSION: 0xd6402e,
  BRASS: 0xe09b2d,
  GUARD: 0x2f64b5,
  CONDUCTOR: 0x2e8b57,
  CONDUCTING: 0x2e8b57,
  PIT: 0x1a3a5c,
};

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function easeSmooth(x: number): number {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
}

function disposeScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Sprite) {
      obj.geometry?.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    }
  });
  renderer.dispose();
  if (renderer.domElement.parentElement) {
    renderer.domElement.parentElement.removeChild(renderer.domElement);
  }
}

/**
 * 单人 3D 虚拟示范员舞台（参考 07 演示：关节活动 + 原地踏步/行进节拍动作 + 5 视角与镜像跟练）
 */
export function createAvatarStage(
  container: HTMLElement,
  timeline: TimelineV1,
  onCameraFree?: () => void,
): AvatarStageController {
  const width = Math.max(container.clientWidth, 240);
  const height = Math.max(container.clientHeight, 240);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', '虚拟示范员 3D 舞台，可拖动旋转视角');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9eff2);
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 60);
  const TARGET = new THREE.Vector3(0, 0.98, 0);
  const PRESETS: Record<string, [number, number, number]> = {
    front: [0, 1.15, 3.35],
    side: [-3.35, 1.15, 0],
    angle: [2.2, 1.45, 2.6],
    top: [0, 4.4, 0.35],
  };
  camera.position.set(...PRESETS.front);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 1.8;
  controls.maxDistance = 6.5;
  controls.maxPolarAngle = Math.PI * 0.5;
  controls.target.copy(TARGET);
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb5a3, 0.78));
  const sun = new THREE.DirectionalLight(0xffffff, 0.52);
  sun.position.set(2.5, 4, 3.5);
  scene.add(sun);

  const addFlat = (geo: THREE.BufferGeometry, color: number, y: number, opacity = 1) => {
    const mat =
      opacity < 1
        ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
        : new THREE.MeshLambertMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    scene.add(mesh);
    return mesh;
  };
  addFlat(new THREE.CircleGeometry(8, 48), 0xd8e2e6, 0);
  addFlat(new THREE.CircleGeometry(1.35, 64), 0x3f8a4f, 0.002);
  addFlat(new THREE.RingGeometry(1.33, 1.37, 64), 0xffffff, 0.003);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
  });
  [-0.9, -0.45, 0, 0.45, 0.9].forEach((x) => {
    const hc = Math.sqrt(1.35 * 1.35 - x * x) - 0.02;
    scene.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(x, 0.004, -hc),
          new THREE.Vector3(x, 0.004, hc),
        ]),
        lineMat,
      ),
    );
  });
  const shadow = addFlat(new THREE.CircleGeometry(0.32, 32), 0x000000, 0.006, 0.16);

  // 示范员几何部件
  const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });
  const M = {
    skin: lam(0xf1c7a3),
    shirt: lam(0x1a3a5c),
    trim: lam(0xd99b26),
    pants: lam(0x232d45),
    shoe: lam(0x1b1b1f),
    sock: lam(0xf4f4f4),
    hair: lam(0x221c19),
    white: lam(0xffffff),
    eye: new THREE.MeshBasicMaterial({ color: 0x1f1f24 }),
  };
  const UP = new THREE.Vector3(0, 1, 0);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
  const SPH = new THREE.SphereGeometry(1, 18, 12);
  const mkSeg = (mat: THREE.Material, r: number) => {
    const m = new THREE.Mesh(CYL, mat);
    m.userData.r = r;
    scene.add(m);
    return m;
  };
  const mkBall = (mat: THREE.Material, r: number) => {
    const m = new THREE.Mesh(SPH, mat);
    m.scale.setScalar(r);
    scene.add(m);
    return m;
  };
  const _d = new THREE.Vector3();
  const place = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    _d.subVectors(b, a);
    const len = _d.length();
    m.position.copy(a).addScaledVector(_d, 0.5);
    if (len > 1e-6) m.quaternion.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
    m.scale.set(m.userData.r as number, Math.max(len, 1e-4), m.userData.r as number);
  };

  const legs = [0, 1].map(() => ({
    hip: mkBall(M.pants, 0.072),
    thigh: mkSeg(M.pants, 0.068),
    knee: mkBall(M.pants, 0.062),
    shin: mkSeg(M.pants, 0.056),
    ankle: mkBall(M.sock, 0.044),
    foot: mkSeg(M.shoe, 0.046),
    heel: mkBall(M.shoe, 0.048),
    toe: mkBall(M.shoe, 0.046),
  }));
  const arms = [0, 1].map(() => ({
    shoulder: mkBall(M.shirt, 0.064),
    sleeve: mkSeg(M.shirt, 0.06),
    upper: mkSeg(M.skin, 0.044),
    elbow: mkBall(M.skin, 0.043),
    fore: mkSeg(M.skin, 0.039),
    hand: mkBall(M.skin, 0.047),
  }));
  const pelvis = new THREE.Mesh(SPH, M.pants);
  pelvis.scale.set(0.155, 0.1, 0.115);
  scene.add(pelvis);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.14, 1, 24), M.shirt);
  scene.add(torso);
  const shoulderCap = new THREE.Mesh(SPH, M.shirt);
  scene.add(shoulderCap);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.014, 8, 24), M.trim);
  scene.add(collar);
  const neck = mkSeg(M.skin, 0.047);
  const head = new THREE.Group();
  scene.add(head);
  const skull = new THREE.Mesh(SPH, M.skin);
  skull.scale.setScalar(0.112);
  head.add(skull);
  const hair = new THREE.Mesh(SPH, M.hair);
  hair.scale.setScalar(0.12);
  hair.position.set(0, 0.016, -0.02);
  head.add(hair);
  [1, -1].forEach((s) => {
    const e = new THREE.Mesh(SPH, M.eye);
    e.scale.set(0.012, 0.016, 0.008);
    e.position.set(s * 0.04, 0.008, 0.105);
    head.add(e);
  });

  // 鼓手道具（当 avatar 含 drummer 时附挂行进小鼓）
  let snareDrum: THREE.Mesh | null = null;
  if (timeline.avatar.includes('drum')) {
    snareDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.16, 20), M.white);
    scene.add(snareDrum);
  }

  const qX90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const qT = new THREE.Quaternion();
  const qH = new THREE.Quaternion();
  const qL = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const t3 = new THREE.Vector3();
  const tA = new THREE.Vector3();
  const tB = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const pl = new THREE.Vector3();

  const J = {
    P: new THREE.Vector3(),
    W: new THREE.Vector3(),
    N: new THREE.Vector3(),
    Hc: new THREE.Vector3(),
    hip: [new THREE.Vector3(), new THREE.Vector3()],
    knee: [new THREE.Vector3(), new THREE.Vector3()],
    ankle: [new THREE.Vector3(), new THREE.Vector3()],
    toe: [new THREE.Vector3(), new THREE.Vector3()],
    heel: [new THREE.Vector3(), new THREE.Vector3()],
    sh: [new THREE.Vector3(), new THREE.Vector3()],
    el: [new THREE.Vector3(), new THREE.Vector3()],
    wr: [new THREE.Vector3(), new THREE.Vector3()],
    hand: [new THREE.Vector3(), new THREE.Vector3()],
  };

  const toWorld = (x: number, y: number, z: number, out: THREE.Vector3) =>
    out.set(x, y, z).applyQuaternion(qT).add(J.W);

  const ik = (
    root: THREE.Vector3,
    target: THREE.Vector3,
    a: number,
    b: number,
    pole: THREE.Vector3,
    outJ: THREE.Vector3,
    outE: THREE.Vector3,
  ) => {
    const d = t1.subVectors(target, root);
    const dist = d.length();
    const dc = Math.min(Math.max(dist, Math.abs(a - b) + 1e-4), a + b - 1e-4);
    if (dist < 1e-6) d.set(0, -1, 0);
    else d.multiplyScalar(1 / dist);
    const cosA = (a * a + dc * dc - b * b) / (2 * a * dc);
    const along = a * cosA;
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    const perp = t2.copy(pole).addScaledVector(d, -pole.dot(d));
    if (perp.lengthSq() < 1e-8) perp.set(1, 0, 0).addScaledVector(d, -d.x);
    perp.normalize();
    outJ.copy(root).addScaledVector(d, along).addScaledVector(perp, h);
    outE.copy(root).addScaledVector(d, dc);
  };

  const solveAtBeat = (beat: number) => {
    const idx = Math.min(timeline.sheet.beats.length - 1, Math.max(0, Math.floor(beat)));
    const b = timeline.sheet.beats[idx];
    const dir = b?.dir;
    const isPrep = b?.type === 'prep';
    const phase = (beat % 2) * Math.PI;
    const sinStep = Math.sin(phase);
    const liftL = isPrep ? 0 : Math.max(0, sinStep);
    const liftR = isPrep ? 0 : Math.max(0, -sinStep);
    const bob = isPrep ? 0 : 0.03 * Math.abs(sinStep);

    let hp = 0;
    let hr = 0;
    if (dir === 'front')
      hp = 0.45 * easeSmooth(beat % 8 < 4 ? (beat % 8) / 2 : (8 - (beat % 8)) / 2);
    if (dir === 'back')
      hp = -0.4 * easeSmooth(beat % 8 < 4 ? (beat % 8) / 2 : (8 - (beat % 8)) / 2);
    if (dir === 'left') hr = 0.4 * easeSmooth(beat % 8 < 4 ? (beat % 8) / 2 : (8 - (beat % 8)) / 2);
    if (dir === 'right')
      hr = -0.4 * easeSmooth(beat % 8 < 4 ? (beat % 8) / 2 : (8 - (beat % 8)) / 2);

    J.P.set(0, 0.93 + bob, 0);
    J.W.set(0, J.P.y + 0.07, 0);
    qT.setFromEuler(eul.set(0, 0, 0, 'XYZ'));
    toWorld(0, 0.42, 0, J.N);
    qL.setFromEuler(eul.set(hp, 0, -hr, 'XYZ'));
    qH.copy(qT).multiply(qL);
    J.Hc.set(0, 0.13, 0.005).applyQuaternion(qH).add(J.N);

    const sides = [1, -1];
    for (let i = 0; i < 2; i += 1) {
      const s = sides[i]!;
      const hip = J.hip[i]!.set(s * 0.085, J.P.y - 0.05, 0);
      const lift = s > 0 ? liftL : liftR;
      const ankle = J.ankle[i]!.set(s * 0.09, 0.075 + lift * 0.16, lift * 0.05);
      const toe = J.toe[i]!.set(s * 0.09, 0.04 + lift * 0.11, 0.13 + lift * 0.05);
      ik(hip, ankle, 0.41, 0.4, t3.set(0, 0, 1), J.knee[i]!, ankle);
      J.heel[i]!.subVectors(toe, ankle).multiplyScalar(-0.3).add(ankle);
      J.heel[i]!.y -= 0.025;

      const S = toWorld(s * 0.175, 0.37, 0, J.sh[i]!);
      if (snareDrum) {
        // 鼓手敲击手势：随拍点左右手交替轻敲
        const hit = (s > 0 ? liftL : liftR) * 0.08;
        toWorld(s * 0.08, 0.05 + hit, 0.34, tgt);
        pl.set(s * 0.9, -0.2, -0.4).normalize();
      } else {
        const swing = (s > 0 ? -sinStep : sinStep) * (isPrep ? 0 : 0.32);
        tgt
          .set(s * 0.08, -Math.cos(swing), Math.sin(swing))
          .normalize()
          .multiplyScalar(0.54)
          .add(S);
        pl.set(s * 0.3, 0, -1).normalize();
      }
      ik(S, tgt, 0.29, 0.26, pl, J.el[i]!, J.wr[i]!);
      J.hand[i]!.subVectors(J.wr[i]!, J.el[i]!).normalize().multiplyScalar(0.035).add(J.wr[i]!);
    }

    pelvis.position.copy(J.P);
    toWorld(0, -0.04, 0, tA);
    toWorld(0, 0.4, 0, tB);
    torso.position.addVectors(tA, tB).multiplyScalar(0.5);
    torso.quaternion.copy(qT);
    torso.scale.set(1, 0.44, 0.68);
    toWorld(0, 0.385, 0, shoulderCap.position);
    shoulderCap.quaternion.copy(qT);
    shoulderCap.scale.set(0.185, 0.07, 0.125);
    toWorld(0, 0.405, 0.004, collar.position);
    collar.quaternion.copy(qT).multiply(qX90);
    toWorld(0, 0.37, 0, tA);
    tB.set(0, -0.085, 0).applyQuaternion(qH).add(J.Hc);
    place(neck, tA, tB);
    head.position.copy(J.Hc);
    head.quaternion.copy(qH);
    if (snareDrum) {
      toWorld(0, 0.01, 0.34, snareDrum.position);
    }
    for (let i = 0; i < 2; i += 1) {
      const L = legs[i]!;
      const A = arms[i]!;
      L.hip.position.copy(J.hip[i]!);
      place(L.thigh, J.hip[i]!, J.knee[i]!);
      L.knee.position.copy(J.knee[i]!);
      place(L.shin, J.knee[i]!, J.ankle[i]!);
      L.ankle.position.copy(J.ankle[i]!);
      place(L.foot, J.heel[i]!, J.toe[i]!);
      L.heel.position.copy(J.heel[i]!);
      L.toe.position.copy(J.toe[i]!);
      A.shoulder.position.copy(J.sh[i]!);
      place(A.sleeve, J.sh[i]!, tA.lerpVectors(J.sh[i]!, J.el[i]!, 0.42));
      place(A.upper, J.sh[i]!, J.el[i]!);
      A.elbow.position.copy(J.el[i]!);
      place(A.fore, J.el[i]!, J.wr[i]!);
      A.hand.position.copy(J.hand[i]!);
    }
    shadow.position.set(J.P.x, 0.006, J.P.z);
  };

  let currentBeat = 0;
  let camMode: AvatarCameraMode = 'story';
  let storyPreset = 'front';
  const sphA = new THREE.Spherical();
  const sphB = new THREE.Spherical();
  const sphC = new THREE.Spherical();
  const rel = new THREE.Vector3();
  let camEase: {
    r0: number;
    r1: number;
    p0: number;
    p1: number;
    a0: number;
    da: number;
    k: number;
  } | null = null;

  const goTo = (preset: string) => {
    const p = PRESETS[preset] ?? PRESETS.front;
    sphA.setFromVector3(rel.subVectors(camera.position, TARGET));
    sphB.setFromVector3(rel.set(p[0], p[1], p[2]).sub(TARGET));
    const dth = sphB.theta - sphA.theta;
    camEase = {
      r0: sphA.radius,
      r1: sphB.radius,
      p0: sphA.phi,
      p1: sphB.phi,
      a0: sphA.theta,
      da: Math.atan2(Math.sin(dth), Math.cos(dth)),
      k: 0,
    };
  };

  const presetForBeat = (beat: number): string => {
    const idx = Math.min(timeline.sheet.beats.length - 1, Math.max(0, Math.floor(beat)));
    const cam = timeline.sheet.beats[idx]?.camera;
    return cam && PRESETS[cam] ? cam : 'front';
  };

  const setCamera = (mode: AvatarCameraMode) => {
    camMode = mode;
    const mirrored = mode === 'mirror';
    renderer.domElement.style.transform = mirrored ? 'scaleX(-1)' : '';
    controls.enabled = !mirrored;
    if (mode === 'story') {
      storyPreset = presetForBeat(currentBeat);
      goTo(storyPreset);
    } else if (mode !== 'free') {
      goTo(mirrored ? 'front' : mode);
    }
  };

  let raf = 0;
  let last = performance.now();
  let disposed = false;
  let interacting = false;

  const schedule = () => {
    if (disposed || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  controls.addEventListener('start', () => {
    interacting = true;
    if (camMode !== 'free') {
      camMode = 'free';
      camEase = null;
      onCameraFree?.();
    }
    schedule();
  });
  controls.addEventListener('change', () => {
    schedule();
  });
  controls.addEventListener('end', () => {
    interacting = false;
    schedule();
  });

  const resize = () => {
    const w = Math.max(container.clientWidth, 240);
    const h = Math.max(container.clientHeight, 240);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    schedule();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  const frame = (now: number) => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    solveAtBeat(currentBeat);
    if (camMode === 'story') {
      const want = presetForBeat(currentBeat);
      if (want !== storyPreset) {
        storyPreset = want;
        goTo(want);
      }
    }
    let keepAnimating = interacting;
    if (camEase) {
      camEase.k = Math.min(1, camEase.k + dt / 0.55);
      const k =
        camEase.k < 0.5
          ? 4 * camEase.k * camEase.k * camEase.k
          : 1 - Math.pow(-2 * camEase.k + 2, 3) / 2;
      sphC.set(
        camEase.r0 + (camEase.r1 - camEase.r0) * k,
        camEase.p0 + (camEase.p1 - camEase.p0) * k,
        camEase.a0 + camEase.da * k,
      );
      camera.position.setFromSpherical(sphC).add(TARGET);
      camera.lookAt(TARGET);
      if (camEase.k >= 1) camEase = null;
      else keepAnimating = true;
    } else if (controls.enabled) {
      if (controls.update()) keepAnimating = true;
    } else {
      camera.lookAt(TARGET);
    }
    renderer.render(scene, camera);
    if (keepAnimating) schedule();
  };
  schedule();

  return {
    setBeat: (beat: number) => {
      currentBeat = Math.max(0, beat);
      schedule();
    },
    setCamera: (mode: AvatarCameraMode) => {
      setCamera(mode);
      schedule();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      controls.dispose();
      disposeScene(renderer, scene);
    },
  };
}

/**
 * 多人 3D 队形舞台（参考 06 演示：场地与码线 + 声部道具 + 我的位置光环与跟随镜头）
 */
export function createDrillStage(
  container: HTMLElement,
  timeline: TimelineV1,
  onCameraFree?: () => void,
): DrillStageController {
  const width = Math.max(container.clientWidth, 240);
  const height = Math.max(container.clientHeight, 240);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', '3D 队形表演场，可拖动旋转视角');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd5e8f2);
  const fw = timeline.field.width;
  const fd = timeline.field.depth;
  const span = Math.max(fw, fd);

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 300);
  const PRESETS: Record<string, [number, number, number]> = {
    stands: [0, span * 0.55, span * 0.95],
    top: [0, span * 1.45, 0.01],
    side: [span * 1.05, span * 0.35, 0],
  };
  camera.position.set(...PRESETS.stands);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 4;
  controls.maxDistance = span * 2.5;
  controls.maxPolarAngle = Math.PI * 0.48;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6f8f6f, 0.72));
  const sun = new THREE.DirectionalLight(0xffffff, 0.48);
  sun.position.set(12, 30, 18);
  scene.add(sun);

  const addPlane = (w: number, d: number, color: number, y: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshLambertMaterial({ color }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    scene.add(m);
  };
  addPlane(fw * 2, fd * 2, 0x3f8a4f, 0);
  addPlane(fw, fd, 0x4fa35f, 0.01);

  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff });
  const addLine = (pts: [number, number][]) => {
    const g = new THREE.BufferGeometry().setFromPoints(
      pts.map(([x, z]) => new THREE.Vector3(x, 0.03, z)),
    );
    scene.add(new THREE.Line(g, lineMat));
  };
  const halfW = fw / 2;
  const halfD = fd / 2;
  const stepX = fw >= 30 ? 5 : 4;
  for (let x = -halfW; x <= halfW + 0.01; x += stepX) {
    addLine([
      [x, -halfD],
      [x, halfD],
    ]);
  }
  addLine([
    [-halfW, -halfD],
    [halfW, -halfD],
  ]);
  addLine([
    [-halfW, halfD],
    [halfW, halfD],
  ]);

  const matSkin = new THREE.MeshLambertMaterial({ color: 0xf1c9a5 });
  const matDark = new THREE.MeshLambertMaterial({ color: 0x23263a });
  const matWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const matBrass = new THREE.MeshLambertMaterial({ color: 0xd9a400, side: THREE.DoubleSide });
  const geoBody = new THREE.CylinderGeometry(0.26, 0.32, 1.05, 12);
  const geoHead = new THREE.SphereGeometry(0.21, 12, 10);
  const geoHat = new THREE.CylinderGeometry(0.16, 0.19, 0.3, 12);
  const geoLeg = new THREE.CylinderGeometry(0.09, 0.09, 0.48, 8);

  const actors = timeline.performers.map((pf, idx) => {
    const g = new THREE.Group();
    const color = SECTION_COLOR[pf.section] ?? 0x2c6fa8;
    const body = new THREE.Mesh(geoBody, new THREE.MeshLambertMaterial({ color }));
    body.position.y = 0.96;
    g.add(body);
    const head = new THREE.Mesh(geoHead, matSkin);
    head.position.y = 1.7;
    g.add(head);
    const hat = new THREE.Mesh(geoHat, matDark);
    hat.position.y = 1.98;
    g.add(hat);
    const legL = new THREE.Mesh(geoLeg, matDark);
    legL.position.set(-0.12, 0.24, 0);
    const legR = new THREE.Mesh(geoLeg, matDark);
    legR.position.set(0.12, 0.24, 0);
    g.add(legL);
    g.add(legR);

    if (pf.section === 'PERCUSSION') {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 16), matWhite);
      drum.position.set(0, 0.92, 0.4);
      g.add(drum);
    } else if (pf.section === 'BRASS') {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.58, 8), matBrass);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, 1.38, 0.45);
      g.add(tube);
    } else if (pf.section === 'GUARD') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), matWhite);
      pole.position.set(0.36, 1.4, 0.1);
      g.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.8, 0.55),
        new THREE.MeshLambertMaterial({
          color: idx % 2 ? 0xf2b33d : 0xd9452f,
          side: THREE.DoubleSide,
        }),
      );
      flag.position.set(0.76, 2.15, 0.1);
      g.add(flag);
    }
    scene.add(g);
    return { pf, mesh: g, legs: [legL, legR] as const };
  });

  // “我的位置”地面光环 + 头顶标记
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.78, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);

  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const cx = cv.getContext('2d');
  if (cx) {
    cx.fillStyle = '#ffffff';
    cx.beginPath();
    cx.arc(64, 64, 56, 0, Math.PI * 2);
    cx.fill();
    cx.fillStyle = '#c83e2b';
    cx.font = 'bold 64px sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText('我', 64, 68);
  }
  const meSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }),
  );
  meSprite.scale.set(0.95, 0.95, 0.95);
  scene.add(meSprite);

  let currentBeat = 0;
  let mySpot = 0;
  let camMode: DrillCameraMode = 'stands';
  let camFrom = camera.position.clone();
  let camTo = camera.position.clone();
  let camK = 1;

  const setCamera = (mode: DrillCameraMode) => {
    camMode = mode;
    controls.enabled = mode !== 'me';
    if (mode !== 'me' && mode !== 'free' && PRESETS[mode]) {
      camFrom = camera.position.clone();
      camTo = new THREE.Vector3(...PRESETS[mode]);
      camK = 0;
      controls.target.set(0, 0, 0);
    }
  };

  let raf = 0;
  let last = performance.now();
  let disposed = false;
  let interacting = false;

  const schedule = () => {
    if (disposed || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  controls.addEventListener('start', () => {
    interacting = true;
    camK = 1;
    camMode = 'free';
    onCameraFree?.();
    schedule();
  });
  controls.addEventListener('change', () => {
    schedule();
  });
  controls.addEventListener('end', () => {
    interacting = false;
    schedule();
  });

  const resize = () => {
    const w = Math.max(container.clientWidth, 240);
    const h = Math.max(container.clientHeight, 240);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    schedule();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  const frame = (now: number) => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    actors.forEach((a) => {
      const s = samplePerformerAt(a.pf, timeline.sets, currentBeat);
      const bob = 0.08 * Math.abs(Math.sin(Math.PI * currentBeat));
      a.mesh.position.set(s.x, bob, s.z);
      a.mesh.rotation.y = s.heading;
      const amp = s.moving ? 0.5 : 0.25;
      a.legs[0].rotation.x = amp * Math.sin(Math.PI * currentBeat);
      a.legs[1].rotation.x = -amp * Math.sin(Math.PI * currentBeat);
    });

    let keepAnimating = interacting;
    const focus = actors[Math.min(Math.max(0, mySpot), actors.length - 1)];
    if (focus) {
      const p = focus.mesh.position;
      ring.visible = true;
      meSprite.visible = true;
      ring.position.set(p.x, 0.04, p.z);
      meSprite.position.set(p.x, 2.85 + p.y, p.z);
      if (camMode === 'me') {
        const h = focus.mesh.rotation.y;
        const fx = Math.sin(h);
        const fz = Math.cos(h);
        const desired = new THREE.Vector3(p.x - fx * 4.5, 3.0, p.z - fz * 4.5);
        camera.position.lerp(desired, 0.14);
        camera.lookAt(p.x + fx * 5, 1.15, p.z + fz * 5);
        if (camera.position.distanceTo(desired) > 0.02) keepAnimating = true;
      }
    } else {
      ring.visible = false;
      meSprite.visible = false;
    }

    if (camMode !== 'me') {
      if (camK < 1) {
        camK = Math.min(1, camK + dt / 0.55);
        camera.position.lerpVectors(camFrom, camTo, 1 - Math.pow(1 - camK, 3));
        if (camK < 1) keepAnimating = true;
      }
      if (controls.update()) keepAnimating = true;
    }
    renderer.render(scene, camera);
    if (keepAnimating) schedule();
  };
  schedule();

  return {
    setBeat: (beat: number) => {
      currentBeat = Math.max(0, beat);
      schedule();
    },
    setCamera: (mode: DrillCameraMode) => {
      setCamera(mode);
      schedule();
    },
    setMySpot: (index: number) => {
      mySpot = index;
      schedule();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      controls.dispose();
      disposeScene(renderer, scene);
    },
  };
}
