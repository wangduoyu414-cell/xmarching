import * as THREE from 'three';

type Paint = CanvasRenderingContext2D;
type Cleanup = () => void;

/** All floor markings use the same coordinates as the performers. The top of the map is -Z. */
function floor(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  width: number,
  depth: number,
  paint: (ctx: Paint, scale: number) => void,
  extend = 1,
) {
  const canvas = document.createElement('canvas');
  const limit = Math.min(2048, renderer.capabilities.maxTextureSize);
  const scale = limit / Math.max(width, depth);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(depth * scale));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(canvas.width / width, canvas.height / depth);
    paint(ctx, scale);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  // Stretch the solid outer edge of the map under the horizon, with no second coplanar mesh.
  map.repeat.setScalar(extend);
  map.offset.setScalar((1 - extend) / 2);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(width * extend, depth * extend),
    renderer.shadowMap.enabled
      ? new THREE.MeshLambertMaterial({ map })
      : new THREE.MeshBasicMaterial({ map, toneMapped: false }),
  );
  plane.receiveShadow = renderer.shadowMap.enabled;
  plane.rotation.x = -Math.PI / 2;
  scene.add(plane);
  return () => map.dispose();
}

/** A small reflection panorama. Three builds the filtered mip levels only for PBR materials. */
function daylight(scene: THREE.Scene, renderer: THREE.WebGLRenderer, outdoors: boolean): Cleanup {
  const { enabled, type } = renderer.shadowMap;
  const key = new THREE.DirectionalLight(0xfff1d9, outdoors ? 2.2 : 1.95);
  key.position.set(-4, outdoors ? 8 : 6.5, 5);
  if (!outdoors) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera = new THREE.OrthographicCamera(-2.15, 2.15, 2.15, -2.15, 4, 14);
    key.shadow.radius = 5;
    key.shadow.intensity = 0.76;
    key.shadow.normalBias = 0.004;
  }
  const rim = new THREE.DirectionalLight(0xdeefff, outdoors ? 0.8 : 1.1);
  rim.position.set(3, 2, -4);
  scene.add(key, rim, new THREE.HemisphereLight(0xf2f8ff, outdoors ? 0xb3c6ad : 0xe3cfba, 1.58));

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const wash = ctx.createLinearGradient(0, 0, 0, 128);
    wash.addColorStop(0, outdoors ? '#7095ba' : '#65717f');
    wash.addColorStop(0.44, outdoors ? '#d9f1ff' : '#a6b6bc');
    wash.addColorStop(0.5, '#243c46');
    wash.addColorStop(0.56, outdoors ? '#436a52' : '#927458');
    wash.addColorStop(1, outdoors ? '#6e885a' : '#c3a881');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#fff8e4';
    ctx.fillRect(142, 24, 36, 25);
    if (!outdoors) {
      ctx.fillStyle = '#f5fdff';
      for (const x of [15, 29, 43, 87, 219, 233]) ctx.fillRect(x, 32, 12, 36);
    }
  }
  const environment = new THREE.CanvasTexture(canvas);
  environment.mapping = THREE.EquirectangularReflectionMapping;
  environment.colorSpace = THREE.SRGBColorSpace;
  scene.environment = environment;
  scene.environmentIntensity = outdoors ? 0.43 : 0.55;
  return () => {
    scene.environment = null;
    environment.dispose();
    key.shadow.dispose();
    renderer.shadowMap.enabled = enabled;
    renderer.shadowMap.type = type;
  };
}

/** One draw per material, even for the window mullions and the rows of seating. */
class Blocks {
  private blocks: { matrix: THREE.Matrix4; color: number }[] = [];
  rotation = 0;

  add(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const matrix = new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z);
    matrix.premultiply(new THREE.Matrix4().makeRotationY(this.rotation));
    this.blocks.push({ matrix, color });
  }

  build(scene: THREE.Scene, material: THREE.Material) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, this.blocks.length);
    this.blocks.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new THREE.Color(color));
    });
    scene.add(mesh);
    return mesh;
  }
}

function seededRandom() {
  let seed = 39;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Leave clearance for the widest portrait camera and its 9.25 m orbit.
const roomScale = 1.3;

function parquet(ctx: Paint) {
  ctx.save();
  ctx.scale(roomScale, roomScale);
  const random = seededRandom();
  ctx.fillStyle = '#a1886c';
  ctx.fillRect(-8, -8, 16, 16);
  for (let z = -8; z < 8; z += 0.16) {
    for (let x = -8 - 2 * random(); x < 8;) {
      const length = 1.2 + random() * 1.45;
      const t = random() * 15;
      ctx.fillStyle = `rgb(${216 + t}, ${187 + t}, ${151 + t})`;
      ctx.fillRect(x, z, length - 0.004, 0.155);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(153,91,52,.08)' : 'rgba(255,253,226,.2)';
        ctx.fillRect(x + random() * 0.4, z + random() * 0.145, random() * (length - 0.4), 0.009);
      }
      x += length;
    }
  }
  // Side light and the soft edges of the projected window frames.
  ctx.save();
  ctx.transform(1, -0.35, 0, 1, 0, 0);
  const light = ctx.createLinearGradient(-8, 0, 4, 0);
  light.addColorStop(0, 'rgba(255,251,225,.64)');
  light.addColorStop(0.65, 'rgba(255,251,225,.28)');
  light.addColorStop(1, 'rgba(255,251,225,0)');
  ctx.fillStyle = light;
  for (let i = -4; i <= 3; i++) {
    for (let blur = 0; blur < 6; blur++) {
      ctx.globalAlpha = 0.22;
      ctx.fillRect(-8, i * 2 + blur * 0.055, 12, 1.64 - blur * 0.11);
    }
  }
  ctx.restore();
  for (let i = 0; i < 4; i++) {
    const shade = ctx.createLinearGradient(0, -8, 0, -3);
    shade.addColorStop(0, 'rgba(36,49,45,.52)');
    shade.addColorStop(0.1, 'rgba(36,49,45,.17)');
    shade.addColorStop(1, 'rgba(36,49,45,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-8, -8, 16, 5);
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
  // Inlaid count marks. Only the forward bearing (+Z) has a filled chevron.
  const enamel = '#336964';
  const brass = '#ba8237';
  for (const [r, color] of [
    [1.23, enamel],
    [1.28, brass],
  ] as const) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = r === 1.23 ? 0.026 : 0.012;
    ctx.stroke();
  }
  for (let i = 0; i < 32; i++) {
    const beat = i % 4 === 0;
    ctx.fillStyle = beat ? enamel : brass;
    ctx.fillRect(beat ? -0.02 : -0.009, 1.19, beat ? 0.04 : 0.018, beat ? -0.125 : -0.055);
    ctx.rotate(Math.PI / 16);
  }
  ctx.fillStyle = enamel;
  ctx.beginPath();
  ctx.moveTo(-0.11, 0.8);
  ctx.lineTo(0, 0.95);
  ctx.lineTo(0.11, 0.8);
  ctx.lineTo(0, 0.85);
  ctx.fill();
}

export function createStudioVenue(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Cleanup {
  scene.background = new THREE.Color(0xf1f4ee);
  scene.fog = new THREE.Fog(0xeff3ec, 7, 29);
  const lights = daylight(scene, renderer, false);
  const wood = floor(scene, renderer, 16 * roomScale, 16 * roomScale, parquet);
  const trim = new Blocks();
  const windows = new Blocks();
  for (let wall = 0; wall < 4; wall++) {
    windows.rotation = trim.rotation = (wall * Math.PI) / 2;
    trim.add(0, 4, -8.07, 16, 8, 0.14, 0xd3d9cc);
    trim.add(0, 0.32, -7.96, 16, 0.64, 0.09, 0x41706e);
    trim.add(0, 0.065, -7.89, 16, 0.13, 0.07, 0x234349);
    trim.add(0, 0.65, -7.91, 16, 0.04, 0.17, 0xc59a5c);
    trim.add(0, 4.83, -7.85, 16, 0.16, 0.34, 0xfef6df);
    for (let bay = -3; bay <= 3; bay++) {
      const x = bay * 2.2;
      if (wall % 2 || Math.abs(bay) === 2) {
        windows.add(x, 2.81, -7.94, 2.09, 3.67, 0.075, 0xffffff);
        trim.add(x, 2.81, -7.87, 0.051, 3.7, 0.13, 0xf0f1e9);
        trim.add(x, 3.75, -7.87, 2.12, 0.06, 0.13, 0xf0f1e9);
        trim.add(x, 0.95, -7.81, 2.17, 0.09, 0.32, 0xeae2cd);
      } else {
        trim.add(x, 2.72, -7.96, 2.17, 3.96, 0.13, 0xe9eadc);
        if (bay) {
          const side = Math.sign(bay);
          for (let j = 0; j < 7; j++) {
            trim.add(x + side * (1 - j * 0.119), 2.72, -7.85, 0.078, 3.96, 0.12, 0xcba77d);
          }
        }
      }
      if (wall % 2) {
        trim.add(x, 1.07, -7.52, 2.2, 0.055, 0.06, 0xdab487);
        trim.add(x, 1.02, -7.73, 0.042, 0.055, 0.46, 0x496267);
      }
    }
  }
  const joinery = trim.build(scene, new THREE.MeshLambertMaterial());
  const panes = document.createElement('canvas');
  panes.width = 4;
  panes.height = 128;
  const ctx = panes.getContext('2d');
  if (ctx) {
    const haze = ctx.createLinearGradient(0, 0, 0, 128);
    haze.addColorStop(0, '#c2e1ef');
    haze.addColorStop(0.63, '#fffffb');
    haze.addColorStop(0.85, '#edf5e0');
    haze.addColorStop(1, '#abcabe');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, 4, 128);
  }
  const glaze = new THREE.CanvasTexture(panes);
  glaze.colorSpace = THREE.SRGBColorSpace;
  const glass = windows.build(
    scene,
    new THREE.MeshBasicMaterial({ map: glaze, toneMapped: false }),
  );
  joinery.scale.set(roomScale, 1, roomScale);
  glass.scale.copy(joinery.scale);
  return () => {
    lights();
    wood();
    glaze.dispose();
  };
}

const apron = 16;
const standOffset = 9;

function athleticsTrack(ctx: Paint, width: number, depth: number) {
  const outline = (margin: number) => {
    ctx.beginPath();
    ctx.roundRect(
      -width / 2 - margin,
      -depth / 2 - margin,
      width + 2 * margin,
      depth + 2 * margin,
      margin,
    );
  };
  ctx.fillStyle = '#416c57';
  ctx.fillRect(-width / 2 - apron, -depth / 2 - apron, width + 2 * apron, depth + 2 * apron);
  const frontage = THREE.MathUtils.clamp(width, 14, 54);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    const z = depth / 2 + standOffset;
    const length = side === 1 ? 5.6 : 3;
    ctx.fillStyle = '#375b4d';
    ctx.fillRect(-frontage / 2 - 1.3, z - 1.1, frontage + 3.5, length + 1.6);
    ctx.fillStyle = '#9ba595';
    ctx.fillRect(-frontage / 2 - 1.1, z - 1.24, frontage + 2.2, length + 1.24);
    ctx.fillStyle = '#65796c';
    ctx.fillRect(-frontage / 2 - 0.15, z - 0.55, frontage + 0.4, length + 0.15);
    ctx.restore();
  }
  for (const [margin, color] of [
    [7.8, '#385b4d'],
    [7.55, '#afa99a'],
    [7.3, '#975f52'],
    [3.5, '#d1c6af'],
    [3.35, '#376b50'],
  ] as const) {
    outline(margin);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,243,221,.79)';
  ctx.lineWidth = 0.055;
  for (let lane = 0; lane <= 3; lane++) {
    outline(3.56 + 1.22 * lane);
    ctx.stroke();
  }
  ctx.fillStyle = '#f8e8ce';
  for (const end of [-1, 1]) {
    ctx.fillRect((end * width) / 2 - 0.035, -depth / 2 - 7.22, 0.07, 3.66);
    ctx.fillRect((end * width) / 2 - 0.035, depth / 2 + 3.56, 0.07, 3.66);
  }
}

function turf(ctx: Paint, scale: number, width: number, depth: number, unit: string) {
  athleticsTrack(ctx, width, depth);
  const w = width / 2;
  const d = depth / 2;
  // Center the ruler like DrillEditor, including for fractional field sizes. Thin out ticks
  // only when their spacing would fall below eight texels on very large fields.
  const step = Math.max(1, Math.ceil(8 / scale));
  const major = 5 * step;
  const yard = /^(yd|yards?|码)$/i.test(unit) ? 1 : 0.9144;
  const line = Math.max(0.052, 1.7 / scale);
  const tick = Math.min(w * 0.1, d * 0.1, 0.29);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w, -d, width, depth);
  ctx.clip();
  for (let i = Math.floor(-w / major); i * major < w; i++) {
    ctx.fillStyle = i % 2 ? '#40865c' : '#529665';
    ctx.fillRect(i * major, -d, major + 1 / scale, depth);
  }
  const random = seededRandom();
  for (let i = 0; i < 18000; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(239,241,165,.08)' : 'rgba(11,56,37,.1)';
    ctx.fillRect((random() - 0.5) * width, (random() - 0.5) * depth, 1.7 / scale, 3.3 / scale);
  }
  const light = ctx.createLinearGradient(-w, -d, w, d);
  light.addColorStop(0, 'rgba(255,247,172,.14)');
  light.addColorStop(0.5, 'rgba(221,241,183,0)');
  light.addColorStop(1, 'rgba(3,52,59,.24)');
  ctx.fillStyle = light;
  ctx.fillRect(-w, -d, width, depth);

  for (let x = Math.ceil(-w / step) * step; x <= w; x += step) {
    const isMajor = x % major === 0;
    if (isMajor) {
      ctx.fillStyle = x === 0 ? 'rgba(253,252,233,.86)' : 'rgba(253,252,233,.61)';
      ctx.fillRect(x - line / 2, -d, line, depth);
    }
    ctx.fillStyle = '#f2f5dc';
    const length = isMajor ? 2 * tick : tick;
    ctx.fillRect(x - line / 2, -d, line, length);
    ctx.fillRect(x - line / 2, d - length, line, length);
    // Five-yard hash marks, measured from midfield along Z.
    for (let z = major * yard; z < d; z += major * yard) {
      ctx.fillStyle = 'rgba(246,249,224,.68)';
      ctx.fillRect(x - line / 2, z - tick / 3, line, (tick * 2) / 3);
      ctx.fillRect(x - line / 2, -z - tick / 3, line, (tick * 2) / 3);
    }
  }
  for (let z = Math.ceil(-d / step) * step; z <= d; z += step) {
    ctx.fillStyle = '#f2f5dc';
    const length = z % major === 0 ? 2 * tick : tick;
    ctx.fillRect(-w, z - line / 2, length, line);
    ctx.fillRect(w - length, z - line / 2, length, line);
  }
  ctx.restore();
  ctx.strokeStyle = '#eff5e3';
  ctx.lineWidth = line * 1.9;
  ctx.strokeRect(-w, -d, width, depth);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 0.68px Arial, sans-serif';
  ctx.fillStyle = '#e5ecd7';
  for (let x = 0; x < w - 0.4; x += major) {
    ctx.fillText(String(x), x, d + 0.72);
    if (x) ctx.fillText(String(-x), -x, d + 0.72);
  }
  // The stands are always at +Z. Keep the directional marks outside the drill rectangle.
  ctx.fillStyle = '#f4c262';
  for (const x of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x - 0.26, d + 0.58);
    ctx.lineTo(x + 0.26, d + 0.58);
    ctx.lineTo(x, d + 0.98);
    ctx.fill();
  }
}

function bleachers(scene: THREE.Scene, width: number, depth: number, side: number) {
  const bank = new Blocks();
  bank.rotation = side === 1 ? Math.PI : 0;
  const frontage = THREE.MathUtils.clamp(width, 14, 54);
  const edge = depth / 2 + standOffset;
  const rows = side === 1 ? 6 : 3;
  const sections = Math.ceil(frontage / 7);
  const length = frontage / sections;
  for (let i = 0; i < rows; i++) {
    const y = i * 0.39 + 0.44;
    const z = -edge - i * 0.84;
    bank.add(0, y / 2, z, frontage, y, 0.84, 0xb1bab4);
    bank.add(0, y, z, frontage, 0.07, 0.85, 0xe7e5d6);
    for (let j = 0; j < sections; j++) {
      const x = (j + 0.5) * length - frontage / 2;
      bank.add(x, y + 0.19, z, length - 1.08, 0.33, 0.48, 0x214457);
      bank.add(x, y + 0.4, z, length - 1.02, 0.09, 0.54, i % 3 === 1 ? 0x689c9c : 0x397482);
    }
  }
  const rear = -edge - rows * 0.84;
  for (let j = 0; j <= sections; j++) {
    bank.add(j * length - frontage / 2, rows * 0.39 + 0.5, rear, 0.095, 1.18, 0.095, 0x4b676b);
  }
  bank.add(0, rows * 0.39 + 1.06, rear, frontage + 0.14, 0.1, 0.11, 0x456073);
  const stand = bank.build(scene, new THREE.MeshLambertMaterial());
  const count = stand.count;
  // Hide the near bank when a low free camera would see the field through its back.
  stand.onBeforeRender = (_renderer, _scene, camera) => {
    const z = side * camera.position.z;
    stand.count =
      z >= edge - 0.5 &&
      camera.position.y < ((rows * 0.39 + 1.2) * (z - depth / 2)) / (standOffset - 0.5)
        ? 0
        : count;
  };
}

/** The inward-facing panorama can only appear behind the drill, even outside its radius. */
function landscape(scene: THREE.Scene, span: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const random = seededRandom();
    ctx.fillStyle = '#d9eaf0';
    ctx.fillRect(0, 0, 1024, 128);
    for (let layer = 0; layer < 2; layer++) {
      ctx.fillStyle = layer ? '#8caeac' : '#abc6cb';
      ctx.beginPath();
      ctx.moveTo(0, 128);
      for (let x = 0; x <= 1024; x += 4) {
        const a = (x * Math.PI) / 512;
        ctx.lineTo(x, 43 + 24 * layer + 11 * Math.sin(a * 3 + layer) + 5 * Math.cos(8 * a));
      }
      ctx.lineTo(1024, 128);
      ctx.fill();
    }
    for (let i = 0; i < 260; i++) {
      const x = random() * 1024;
      const h = 10 + 21 * random();
      ctx.fillStyle = i % 2 ? '#668e79' : '#709682';
      ctx.beginPath();
      ctx.ellipse(x, 97, 4 + random() * 14, h, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    const trees = ctx.createLinearGradient(0, 68, 0, 128);
    trees.addColorStop(0, 'rgba(111,154,125,0)');
    trees.addColorStop(0.64, '#527a64');
    trees.addColorStop(1, '#416c57');
    ctx.fillStyle = trees;
    ctx.fillRect(0, 68, 1024, 60);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 3;
  const radius = Math.max(span * 1.3, span / 2 + 22);
  const height = 0.3 * radius;
  const horizon = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, 64, 1, true),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, toneMapped: false }),
  );
  horizon.position.y = height / 2 - 0.02;
  scene.add(horizon);
  return () => map.dispose();
}

export function createFieldVenue(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  width: number,
  depth: number,
  unit = 'm',
): Cleanup {
  const span = Math.max(20, width, depth);
  scene.background = new THREE.Color(0xd9eaf0);
  scene.fog = new THREE.Fog(0xd9eaf0, span * 2.7, span * 5.3);
  const lights = daylight(scene, renderer, true);
  const horizon = landscape(scene, span);
  const ground = floor(
    scene,
    renderer,
    width + 2 * apron,
    depth + 2 * apron,
    (ctx, scale) => turf(ctx, scale, width, depth, unit),
    (12 * span) / (Math.min(width, depth) + 2 * apron),
  );
  bleachers(scene, width, depth, 1);
  bleachers(scene, width, depth, -1);
  return () => {
    horizon();
    ground();
    lights();
  };
}
