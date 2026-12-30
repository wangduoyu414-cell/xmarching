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
import { stagePose, stageRole, stageLabel } from './stage-role';
import { createStudioVenue, createFieldVenue } from './stage-venue';
import { createBand, createPerformer, releaseObjects } from './stage-actors';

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

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function stagePixelRatio(
  width: number,
  height: number,
  pixelRatio: number,
  performers: number,
) {
  const pixelBudget = performers > 64 ? 1280 * 720 : 1920 * 1080;
  const ratio = Math.sqrt(pixelBudget / Math.max(1, width * height));
  return Math.min(pixelRatio || 1, 2, Math.max(1, ratio));
}

function stageBuffer(
  renderer: THREE.WebGLRenderer,
  width: number,
  height: number,
  performers: number,
) {
  const ratio = stagePixelRatio(width, height, window.devicePixelRatio, performers);
  const canvas = renderer.domElement;
  if (
    canvas.width === Math.floor(width * ratio) &&
    canvas.height === Math.floor(height * ratio) &&
    renderer.getPixelRatio() === ratio
  )
    return;
  renderer.setDrawingBufferSize(width, height, ratio);
}

function disposeScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  releaseObjects(scene);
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
  stageBuffer(renderer, width, height, 1);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('role', 'img');
  const role = stageRole(timeline.avatar);
  renderer.domElement.setAttribute('aria-label', stageLabel(role) + '示范，拖动旋转视角');
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 60);
  const flag = role === 'GUARD';
  const TARGET = new THREE.Vector3(0, flag ? 1.38 : 1.14, 0);
  function presets(aspect: number): Record<string, [number, number, number]> {
    const radius = Math.max(
      flag ? 4.36 : role === 'PIT' ? 4.16 : 3.66,
      (flag ? 4.7 : role === 'PIT' ? 3.3 : 2.45) / Math.max(0.5, aspect),
    );
    return {
      // A straight-on brass bell obscures both the embouchure and hands.
      portrait: [-0.52 * radius, TARGET.y + 0.38, 0.86 * radius],
      overhead: [-0.28 * radius, TARGET.y + 1.2, 0.96 * radius],
      front: [0, TARGET.y + 0.08, radius],
      side: [-radius, TARGET.y + 0.08, 0],
      angle: [0.62 * radius, TARGET.y + 0.32, 0.79 * radius],
      top: [0, TARGET.y + radius, 0.12],
    };
  }
  let PRESETS = presets(camera.aspect);
  const defaultPreset = role === 'BRASS' ? 'portrait' : role === 'PIT' ? 'overhead' : 'front';
  camera.position.set(...PRESETS[defaultPreset]);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = !reduced?.matches;
  controls.dampingFactor = 0.12;
  controls.minDistance = 1.8;
  controls.maxDistance = 9.25;
  controls.maxPolarAngle = Math.PI * 0.5;
  controls.target.copy(TARGET);
  controls.update();

  const clearVenue = createStudioVenue(scene, renderer);
  const figure = createPerformer(role, 'studio', timeline.uniformColor);
  figure.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true;
  });
  scene.add(figure.root);
  const shadows = footShadows(scene, 1.12);
  const shadow = shadows.add();
  shadow.scale.set(1, 1, 0.66);
  shadow.position.set(-0.065, 0.006, -0.055);
  for (const sign of [-1, 1]) {
    const contact = shadows.add();
    contact.position.set(0.1 * sign, 0.008, 0.05);
    contact.scale.set(0.21, 1, 0.38);
  }
  function solveAtBeat(beat: number) {
    const b = timeline.sheet.beats[Math.min(timeline.sheet.beats.length - 1, Math.floor(beat))];
    const at = Math.min(beat, timeline.totalBeats - 0.001);
    const action = timeline.performers[0]?.actions.find((a) => at >= a.from && at < a.to);
    const clip = action?.clip ?? b?.move ?? b?.type ?? 'march_in_place';
    figure.pose(
      stagePose(
        beat,
        false,
        clip,
        b?.dir ?? '',
        b?.type === 'prep',
        !!reduced?.matches,
        role,
        b,
        action?.from,
      ),
    );
  }

  let currentBeat = 0;
  let camMode: AvatarCameraMode = 'story';
  let storyPreset = defaultPreset;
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
    return cam && Object.hasOwn(PRESETS, cam) ? cam : defaultPreset;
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
    stageBuffer(renderer, w, h, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    PRESETS = presets(camera.aspect);
    if (camMode !== 'free') {
      const preset = camMode === 'story' ? storyPreset : camMode === 'mirror' ? 'front' : camMode;
      camera.position.set(...(PRESETS[preset] ?? PRESETS.front));
      camEase = null;
      camera.lookAt(TARGET);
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
      clearVenue();
      shadows.dispose();
      ro?.disconnect();
      controls.dispose();
      disposeScene(renderer, scene);
    },
  };
}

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
    add(attach = true) {
      const mesh = new THREE.Mesh(plane, material);
      if (attach) scene.add(mesh);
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
  stageBuffer(renderer, width, height, timeline.performers.length);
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

  const clearVenue = createFieldVenue(scene, renderer, fw, fd, timeline.field.unit);
  const shadows = footShadows(scene, 1.16);
  const { actors, update: updateBand } = createBand(scene, timeline, shadows.add(false));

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
    stageBuffer(renderer, w, h, timeline.performers.length);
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

    updateBand(
      currentBeat,
      camMode === 'me' ? mySpot : null,
      !!reduced?.matches,
      camMode === 'top' || camMode === 'stands' || camMode === 'side',
    );

    let keepAnimating = false;
    const focus = mySpot == null ? undefined : actors[mySpot];
    ring.visible = meSprite.visible = !!focus;
    if (focus) {
      const p = focus.mesh.position;
      ring.position.set(p.x, 0.04, p.z);
      meSprite.position.set(p.x, focus.role === 'GUARD' ? 2.68 : 2.18, p.z);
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
      clearVenue();
      shadows.dispose();
      texture.dispose();
      ro?.disconnect();
      controls.dispose();
      disposeScene(renderer, scene);
    },
  };
}
