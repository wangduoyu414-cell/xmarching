/**
 * Three.js 3D 舞台引擎（WP1.9 / FR-56）：
 * - createAvatarStage：单人虚拟示范员（2-bone IK + 球面机位插值 + 镜像）
 * - createDrillStage：多人 3D 队形场地（按 XM_TIMELINE_V1 sets/positions 逐拍插值 + 我的位置跟踪）
 *
 * 仅在客户端动态加载，不依赖外部模型 CDN，卸载时彻底释放 WebGL 资源。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createSeatTrack, samplePerformerAt, type SeatStep, type TimelineV1 } from './index';
import { pickSeat, topCameraFrame } from './stage-target';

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
  setMySpot: (index: number | null, label?: string) => void;
  setPlaying: (playing: boolean) => void;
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
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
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
  scene.background = new THREE.Color(0xf2f5ef);
  scene.fog = new THREE.Fog(0xf2f5ef, 7.5, 11);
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
  controls.enableDamping = !reduced?.matches;
  controls.dampingFactor = 0.12;
  controls.minDistance = 1.8;
  controls.maxDistance = 6.5;
  controls.maxPolarAngle = Math.PI * 0.5;
  controls.target.copy(TARGET);
  controls.update();

  scene.add(new THREE.HemisphereLight(0xf9fbff, 0xb9c7bf, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4dc, 1.65);
  sun.position.set(2.5, 4, 3.5);
  scene.add(sun);

  const addFlat = (geo: THREE.BufferGeometry, color: number, y: number) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    scene.add(mesh);
  };
  addFlat(new THREE.CircleGeometry(12, 64), 0xc9d8d3, 0);
  addFlat(new THREE.CircleGeometry(1.35, 64), 0x397f5f, 0.002);
  addFlat(new THREE.RingGeometry(1.33, 1.35, 64), 0xfffbec, 0.003);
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
  const shadows = footShadows(scene, 1.05);
  const shadow = shadows.add();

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
      camEase.k = reduced?.matches ? 1 : Math.min(1, camEase.k + dt / 0.55);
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
      shadows.dispose();
      ro?.disconnect();
      controls.dispose();
      disposeScene(renderer, scene);
    },
  };
}

/** 把草带、参考线和两侧单位刻度一次性画在同一张场地贴图上。 */
function fieldTexture(width: number, depth: number) {
  const canvas = document.createElement('canvas');
  const span = Math.max(width, depth);
  const w = (canvas.width = Math.max(128, Math.round((1536 * width) / span)));
  const h = (canvas.height = Math.max(128, Math.round((1536 * depth) / span)));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const tick = Math.max(1, Math.ceil(span / 160));
  const major = width >= 30 ? 5 : 4;
  const band = (major * tick * w) / width;
  for (let i = 0; i * band < w; i++) {
    ctx.fillStyle = i % 2 ? '#357a59' : '#408660';
    ctx.fillRect(i * band, 0, band + 1, h);
  }
  const light = ctx.createLinearGradient(0, 0, w * 0.45, h);
  light.addColorStop(0, 'rgba(244,242,166,.13)');
  light.addColorStop(0.55, 'rgba(225,245,214,.02)');
  light.addColorStop(1, 'rgba(5,43,57,.2)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(241,250,230,.6)';
  for (let x = band; x < w; x += band) ctx.fillRect(x - 1.5, 0, 3, h);

  ctx.fillStyle = ctx.strokeStyle = '#edf5dc';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, w, h);
  const len = Math.min(w, h) * 0.025;
  for (let i = 1; i * tick < width; i++) {
    const x = (i * tick * w) / width;
    const size = i % major ? len : len * 1.65;
    ctx.fillRect(x - 2, 0, 4, size);
    ctx.fillRect(x - 2, h - size, 4, size);
  }
  for (let i = 1; i * tick < depth; i++) {
    const y = (i * tick * h) / depth;
    const size = i % major ? len : len * 1.65;
    ctx.fillRect(0, y - 2, size, 4);
    ctx.fillRect(w - size, y - 2, size, 4);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** 所有队员共用一张小贴图，落在固定地平面上，不随抬腿起伏。 */
function footShadows(scene: THREE.Scene, size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(5,18,24,.66)');
    gradient.addColorStop(0.44, 'rgba(5,18,24,.35)');
    gradient.addColorStop(1, 'rgba(5,18,24,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }
  const map = new THREE.CanvasTexture(canvas);
  const plane = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  return {
    add() {
      const mesh = new THREE.Mesh(plane, material);
      scene.add(mesh);
      return mesh;
    },
    dispose: () => map.dispose(),
  };
}

/** 多人 3D 队形舞台。 */
export function createDrillStage(
  container: HTMLElement,
  timeline: TimelineV1,
  onCameraFree?: () => void,
  onSpotPick?: (index: number) => void,
): DrillStageController {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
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

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, Math.max(300, span * 8));
  let topFrame = topCameraFrame(timeline.field, width, height, camera.fov);
  let followDistance = width >= 540 ? 5.1 : 6;
  const presets = (w: number, h: number) => {
    // 看台和侧面取景均留出近端两角，竖屏适当抬高视点。
    const angle = Math.atan(0.68 + 0.22 * clamp01(1.65 - w / h));
    const sin = Math.sin(angle),
      cos = Math.cos(angle);
    const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const fit = (across: number, deep: number) =>
      Math.max(
        5,
        span,
        (deep * cos) / 2 + scale * Math.max(across / (w - 40), (deep * sin) / (h - 100)),
      );
    const stands = fit(fw, fd),
      side = fit(fd, fw);
    return {
      stands: new THREE.Vector3(0, stands * sin, stands * cos),
      top: new THREE.Vector3(0, topFrame.distance, topFrame.targetZ + 0.01),
      side: new THREE.Vector3(side * cos, side * sin, 0),
    };
  };
  let views = presets(width, height);
  camera.position.copy(views.stands);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = !reduced?.matches;
  controls.dampingFactor = 0.12;
  controls.minDistance = 4;
  controls.maxDistance = Math.max(span * 2.5, topFrame.distance);
  controls.maxPolarAngle = Math.PI * 0.48;

  scene.add(new THREE.HemisphereLight(0xf9fbff, 0x92bca0, 1.7));
  const sun = new THREE.DirectionalLight(0xfff6df, 1.6);
  sun.position.set(12, 30, 18);
  scene.add(sun);

  const turf = fieldTexture(fw, fd);
  const addPlane = (w: number, d: number, mat: THREE.MeshBasicMaterialParameters, y: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial(mat));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    scene.add(m);
  };
  // 外围草坪覆盖宽屏俯视与变焦视野，场内尺寸与白线仍按课件绘制。
  addPlane(span * 7, span * 7, { color: 0x20533f }, 0);
  addPlane(fw, fd, turf ? { map: turf } : { color: 0x408660 }, 0.01);

  const shadows = footShadows(scene, 1.4);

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
    const contact = shadows.add();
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
    return { pf, mesh: g, contact, legs: [legL, legR] as const };
  });

  // 白圈跟随队员。实心点和空心圈分别标出本拍末、下一拍末，转向时必须分两段画。
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.78, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);
  const guide = (color: number, hollow: boolean) => {
    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const dot = new THREE.Mesh(new THREE.RingGeometry(hollow ? 0.55 : 0, 1, 24), material);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
    dot.rotation.x = -Math.PI / 2;
    scene.add(line, dot);
    return (step?: SeatStep) => {
      line.visible = dot.visible = false;
      if (!step?.start || !step.end || !step.distance) return;
      const { start, end, distance } = step;
      const radius = Math.min(0.26, distance * 0.32);
      line.visible = dot.visible = true;
      const y = hollow ? 0.055 : 0.06;
      dot.position.set(end.x, y, end.z);
      dot.scale.setScalar(radius);
      line.position.set((start.x + end.x) / 2, y, (start.z + end.z) / 2);
      line.scale.set(distance, 1, radius * 0.46);
      line.rotation.y = -Math.atan2(end.z - start.z, end.x - start.x);
    };
  };
  const currentGuide = guide(0xf5b731, false);
  const nextGuide = guide(0x122b45, true);

  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const cx = cv.getContext('2d');
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  const meSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    }),
  );
  meSprite.center.set(0.5, -0.42);
  meSprite.renderOrder = 1;
  scene.add(meSprite);
  const labelSpot = (text: string) => {
    if (!cx) return;
    cx.font = 'bold 40px sans-serif';
    const width = Math.min(cv.width, Math.ceil(cx.measureText(text).width) + 30);
    cx.clearRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#ffffff';
    cx.fillRect((cv.width - width) / 2, 0, width, cv.height);
    cx.fillStyle = '#122b45';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText(text, 128, 34, width - 20);
    texture.needsUpdate = true;
  };
  const sizeLabel = (h: number) => {
    const scale = (20 * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h;
    meSprite.scale.set(scale * 4, scale, 1);
  };
  sizeLabel(height);

  let currentBeat = 0;
  let mySpot: number | null = null;
  let track: ReturnType<typeof createSeatTrack> | undefined;
  const updateGuides = () => {
    const count = Math.floor(currentBeat) + 1;
    currentGuide(count <= timeline.totalBeats ? track?.(count) : undefined);
    nextGuide(count < timeline.totalBeats ? track?.(count + 1) : undefined);
  };
  updateGuides();
  let playing = false;
  let followHeading: number | null = null;
  let camMode: DrillCameraMode = 'stands';
  let camFrom = camera.position.clone();
  let camTo = camera.position.clone();
  let camK = 1;

  const setCamera = (mode: DrillCameraMode) => {
    if (mode === 'me' && mySpot == null) return;
    const wasFollowing = camMode === 'me';
    camMode = mode;
    controls.enabled = mode !== 'me';
    renderer.domElement.style.cursor = controls.enabled ? 'grab' : 'default';
    if (mode !== 'me' && mode !== 'free') {
      camFrom = camera.position.clone();
      camTo = views[mode];
      camK = wasFollowing ? 1 : 0;
      if (wasFollowing) camera.position.copy(camTo);
      followHeading = null;
      controls.target.set(0, 0, mode === 'top' ? topFrame.targetZ : 0);
    }
  };

  let raf = 0;
  let last = performance.now();
  let disposed = false;
  let tap: PointerEvent | null = null;

  const schedule = () => {
    if (disposed || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  // OrbitControls 在按下时就派发 start。等拖动越过阈值再切到自由镜头。
  const freeCamera = () => {
    if (!controls.enabled || camMode === 'free') return;
    camK = 1;
    camMode = 'free';
    onCameraFree?.();
    schedule();
  };
  controls.addEventListener('start', () => {
    if (!tap) freeCamera();
  });
  controls.addEventListener('change', schedule);
  const canvas = renderer.domElement;
  const down = (event: PointerEvent) => {
    tap = controls.enabled && event.isPrimary && event.button === 0 ? event : null;
  };
  const moved = (event: PointerEvent) =>
    !tap ||
    tap.pointerId !== event.pointerId ||
    Math.hypot(tap.clientX - event.clientX, tap.clientY - event.clientY) > 6;
  const move = (event: PointerEvent) => {
    if (!tap) {
      if (controls.enabled && !event.buttons && event.pointerType === 'mouse')
        canvas.style.cursor = onSpotPick && spotAt(event) != null ? 'pointer' : 'grab';
      return;
    }
    if (!moved(event)) return event.stopPropagation();
    tap = null;
    canvas.style.cursor = 'grabbing';
    freeCamera();
  };
  const cancel = () => {
    tap = null;
    canvas.style.cursor = controls.enabled ? 'grab' : 'default';
  };
  const spotAt = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const cursor = new THREE.Vector3(event.clientX - rect.left, event.clientY - rect.top, 0);
    const project = (p: THREE.Vector3, dy: number) => {
      const v = p.clone();
      v.y += dy;
      v.project(camera);
      if (Math.abs(v.z) > 1) return null;
      return v.set(((v.x + 1) * rect.width) / 2, ((1 - v.y) * rect.height) / 2, 0);
    };
    const distances = actors.map(({ mesh }) => {
      const foot = project(mesh.position, 0.15);
      const head = project(mesh.position, 2.1);
      if (!head || !foot) return Infinity;
      if (foot.distanceToSquared(head) < 1) return foot.distanceTo(cursor);
      const closest = new THREE.Line3(foot, head).closestPointToPoint(
        cursor,
        true,
        new THREE.Vector3(),
      );
      return closest.distanceTo(cursor);
    });
    return pickSeat(distances);
  };
  const up = (event: PointerEvent) => {
    const isTap = !moved(event);
    cancel();
    if (!isTap || !onSpotPick || !controls.enabled) return;
    const picked = spotAt(event);
    if (picked != null) {
      canvas.style.cursor = 'pointer';
      onSpotPick(picked);
    }
  };
  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  canvas.addEventListener('pointerdown', down, options);
  canvas.addEventListener('pointermove', move, options);
  canvas.addEventListener('pointercancel', cancel, options);
  canvas.addEventListener('pointerup', up, options);

  const resize = () => {
    const w = Math.max(container.clientWidth, 240);
    const h = Math.max(container.clientHeight, 240);
    sizeLabel(h);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    topFrame = topCameraFrame(timeline.field, w, h, camera.fov);
    views = presets(w, h);
    controls.maxDistance = Math.max(span * 2.5, topFrame.distance);
    followDistance = w >= 540 ? 5.1 : 6;
    if (camMode !== 'me' && camMode !== 'free') {
      camK = 1;
      camera.position.copy(views[camMode]);
      controls.target.set(0, 0, camMode === 'top' ? topFrame.targetZ : 0);
    }
    schedule();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  const frame = (now: number) => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    const stride = reduced?.matches ? 0 : Math.sin(Math.PI * currentBeat);
    actors.forEach((a) => {
      const s = samplePerformerAt(a.pf, timeline.sets, currentBeat);
      a.mesh.position.set(s.x, 0.08 * Math.abs(stride), s.z);
      a.contact.position.set(s.x - 0.08, 0.02, s.z - 0.1);
      a.mesh.rotation.y = s.heading;
      const amp = s.moving ? 0.5 : 0.25;
      a.legs[0].rotation.x = amp * stride;
      a.legs[1].rotation.x = -amp * stride;
    });

    let keepAnimating = false;
    const focus = mySpot == null ? undefined : actors[mySpot];
    ring.visible = meSprite.visible = !!focus;
    if (focus) {
      const p = focus.mesh.position;
      ring.position.set(p.x, 0.04, p.z);
      meSprite.position.set(p.x, 2.2 + p.y, p.z);
      if (camMode === 'me') {
        // 整拍交界取即将行进的方向，终点保留进场方向。站位变动时相机与人同步。
        const step = Math.min(timeline.totalBeats - 0.001, currentBeat + 0.001);
        const sample = samplePerformerAt(focus.pf, timeline.sets, step);
        const heading = sample.moving ? sample.heading : (followHeading ?? sample.heading);
        if (followHeading == null || reduced?.matches || !playing) followHeading = heading;
        const delta = heading - followHeading;
        followHeading += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 12);
        const fx = Math.sin(followHeading),
          fz = Math.cos(followHeading);
        const close = followDistance < 6;
        const ahead = close ? 0.6 : 1.1;
        camera.position.set(
          p.x - fx * followDistance,
          close ? 3.15 : 3.5,
          p.z - fz * followDistance,
        );
        camera.lookAt(p.x + fx * ahead, 0.9, p.z + fz * ahead);
      }
    }

    if (camMode !== 'me') {
      if (camK < 1) {
        camK = reduced?.matches ? 1 : Math.min(1, camK + dt / 0.55);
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
      const previous = currentBeat;
      currentBeat = Math.min(timeline.totalBeats, Math.max(0, beat));
      if (currentBeat < previous || currentBeat - previous > 1 || !playing) followHeading = null;
      if (Math.floor(previous) !== Math.floor(currentBeat)) updateGuides();
      schedule();
    },
    setCamera: (mode: DrillCameraMode) => {
      setCamera(mode);
      schedule();
    },
    setMySpot: (index, label) => {
      mySpot = index != null && actors[index] ? index : null;
      track = mySpot == null ? undefined : createSeatTrack(timeline, actors[mySpot].pf);
      updateGuides();
      if (mySpot != null) labelSpot(label ?? actors[mySpot].pf.id);
      else if (camMode === 'me') setCamera('stands');
      followHeading = null;
      schedule();
    },
    setPlaying: (active) => {
      playing = active;
      schedule();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      events.abort();
      turf?.dispose();
      shadows.dispose();
      texture.dispose();
      ro?.disconnect();
      controls.dispose();
      disposeScene(renderer, scene);
    },
  };
}
