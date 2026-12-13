import * as THREE from 'three';
import type { StageDetail, StagePose, StageRole } from './stage-role';
import { Parts, up } from './stage-equipment-shape';
import { createFlag } from './stage-equipment-flag';

interface Equipment {
  root: THREE.Group;
  pose: (frame: StagePose, left: THREE.Vector3, right: THREE.Vector3) => void;
}

const gold = 0xffbc43,
  bright = 0xffe699,
  silver = 0xd7e2f1;
const navy = 0x122039,
  ivory = 0xfff6db,
  black = 0x161923;
const pi = Math.PI;

/** 琴槌、鼓棒的原点都在掌心，+Y 指向棒头。 */
function beater(detail: StageDetail, pit: boolean) {
  const p = new Parts(detail);
  p.rod([0, -0.107, 0], [0, 0.247, 0], 0.0095, 0xfcc884, 0.007);
  p.rod([0, -0.079, 0], [0, 0.057, 0], 0.0105, ivory);
  p.rod([0, -0.086, 0], [0, -0.078, 0], 0.011, navy);
  if (pit) {
    p.rod([0, 0.215, 0], [0, 0.25, 0], 0.009, gold);
    p.ball([0, 0.247, 0], 0.027, 0x17adba);
    p.rod([0, 0.244, 0], [0, 0.25, 0], 0.0275, 0x105768);
  } else {
    p.rod([0, 0.247, 0], [0, 0.273, 0], 0.007, 0xf3b472, 0.0045);
    p.ball([0, 0.273, 0], 0.009, ivory);
  }
  return p.mesh(pit ? 'marimba-mallet' : 'snare-stick');
}

function snare(detail: StageDetail) {
  const p = new Parts(detail);
  const slices = p.close ? 48 : 16;
  const drum = (bottom: number, top: number, radius: number, color: number) =>
    p.rod([0, bottom, 0.383], [0, top, 0.383], radius, color, radius, slices);
  drum(0.86, 1.094, 0.175, 0xb82921);
  for (const y of [0.882, 1.064]) {
    drum(y, y + 0.017, 0.176, navy);
    drum(y + 0.005, y + 0.012, 0.177, gold);
  }
  drum(1.095, 1.105, 0.178, 0xf2f1e3);
  const shell = p.mesh('snare-lacquer');
  drum(0.848, 0.872, 0.186, silver);
  drum(0.872, 0.88, 0.18, black);
  drum(1.083, 1.095, 0.185, silver);
  p.add(
    new THREE.TorusGeometry(0.182, 0.008, 8, slices).rotateX(pi / 2).translate(0, 1.104, 0.383),
    silver,
  );
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) * pi) / 5,
      x = 0.184 * Math.sin(a),
      z = 0.383 + 0.184 * Math.cos(a);
    p.rod([x, 0.857, z], [x, 1.11, z], 0.0058, silver);
    for (const y of [0.877, 1.036]) p.rod([x, y, z], [x, y + 0.045, z], 0.01, bright);
    if (p.close) p.rod([x, 1.104, z], [x, 1.118, z], 0.009, silver, 0.009, 6);
  }
  p.rod([0, 0.977, 0.554], [0, 0.977, 0.565], 0.036, gold);
  p.rod([0, 0.977, 0.565], [0, 0.977, 0.567], 0.029, navy);
  p.add(
    new THREE.BoxGeometry(0.023, 0.023, 0.003).rotateZ(pi / 4).translate(0, 0.977, 0.567),
    bright,
  );
  for (const s of [-1, 1]) {
    p.bend(
      [
        [s * 0.122, 1.46, -0.034],
        [s * 0.122, 1.499, 0.043],
        [s * 0.095, 1.335, 0.155],
        [s * 0.065, 1.05, 0.152],
        [s * 0.075, 0.965, 0.23],
      ],
      0.019,
      silver,
    );
    p.box([s * 0.075, 0.988, 0.22], [0.04, 0.09, 0.045], navy);
  }
  p.box([0, 1.156, 0.158], [0.18, 0.076, 0.03], silver);
  p.box([0, 1.156, 0.175], [0.12, 0.04, 0.006], navy);
  const root = new THREE.Group();
  root.add(shell, p.mesh('snare-hardware', 0.45));
  return root;
}

function marimba(detail: StageDetail) {
  const p = new Parts(detail);
  for (const s of [-1, 1]) {
    const x = s * 0.52;
    p.box([x, 0.88, 0.51], [0.047, 0.091, 0.466], navy);
    p.box([x, 0.895, 0.51], [0.048, 0.011, 0.467], gold);
    p.rod([x, 0.1, 0.51], [x, 0.864, 0.51], 0.027, silver);
    p.box([x, 0.104, 0.51], [0.044, 0.045, 0.43], black);
    for (const z of [0.346, 0.674]) {
      p.rod([x - 0.019, 0.052, z], [x + 0.019, 0.052, z], 0.052, black);
      p.rod([x - 0.02, 0.052, z], [x + 0.02, 0.052, z], 0.026, silver);
    }
    p.rod([x, 0.258, 0.51], [x * 0.47, 0.355, 0.51], 0.013, silver);
  }
  p.box([0, 0.355, 0.51], [1.07, 0.04, 0.04], navy);
  for (const z of [0.31, 0.557, 0.708]) p.box([0, 0.892, z], [1.03, 0.054, 0.033], navy);
  for (const z of [0.347, 0.515]) p.box([0, 0.922, z], [1.03, 0.018, 0.018], black);
  for (const z of [0.563, 0.692]) p.box([0, 0.942, z], [1.03, 0.047, 0.018], black);
  p.box([0, 0.898, 0.726], [1.01, 0.013, 0.004], gold);
  p.box([0, 0.85, 0.727], [0.228, 0.062, 0.013], 0x197b82);
  for (let i = 0; i < 15; i++) {
    const x = (i - 7) * 0.066;
    // 后排半音键按钢琴黑键的二、三分组排列。
    p.box([x, 0.946, 0.429], [0.061, 0.032, 0.263 - 0.003 * i], i % 2 ? 0x98411e : 0xb6542b);
    if (i < 14 && i % 7 !== 2 && i % 7 !== 6)
      p.box([x + 0.033, 0.982, 0.621], [0.052, 0.037, 0.184 - 0.002 * i], 0x4b241b);
    if (p.close)
      for (const z of [0.36, 0.505]) p.box([x, 0.963, z], [0.006, 0.002, 0.006], 0x502313);
  }
  const root = new THREE.Group();
  root.add(p.mesh('marimba-bars-and-cart'));
  for (let i = 0; i < 15; i++) {
    const x = (i - 7) * 0.066,
      end = 0.425 + 0.021 * i;
    p.rod([x, end, 0.466], [x, 0.924, 0.466], 0.028, 0xd8983b);
    p.rod([x, end, 0.466], [x, end + 0.024, 0.466], 0.03, bright);
  }
  root.add(p.mesh('marimba-resonators', 0.38));
  return root;
}

function percussion(detail: StageDetail, pit: boolean): Equipment {
  const root = new THREE.Group();
  const body = pit ? marimba(detail) : snare(detail);
  const sticks = [beater(detail, pit), beater(detail, pit)];
  const axis = new THREE.Vector3();
  root.add(body, ...sticks);
  return {
    root,
    pose(f, l, r) {
      // 前场琴架着地，小鼓随胸托起伏。棒头落点固定在鼓皮或自然音键上。
      body.position.y = pit ? 0 : f.lift;
      const hold = f.prep || f.reduced;
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? 1 : -1;
        const hand = i === 0 ? l : r;
        const stroke = hold ? 0.34 : (1 + s * Math.cos(pi * f.beat)) * 0.5;
        const height = pit ? 1.067 : 1.187;
        const length = pit ? 0.247 : 0.273;
        const contact = pit ? 0.989 : 1.114 + f.lift;
        const note = hold ? 0 : 0.066 * Math.sin((f.beat * pi) / 4);
        hand.set(
          pit ? s * 0.132 + note : s * 0.212,
          height + f.lift + 0.05 * stroke,
          pit ? 0.222 : 0.255,
        );
        const angle =
          Math.asin((contact - height - f.lift) / length) + stroke * (pit ? 0.75 : 1.04);
        const lateral = pit ? 0 : -s * 0.729;
        axis.set(
          lateral * Math.cos(angle),
          Math.sin(angle),
          Math.sqrt(1 - lateral * lateral) * Math.cos(angle),
        );
        sticks[i].position.copy(hand);
        sticks[i].quaternion.setFromUnitVectors(up, axis);
      }
    },
  };
}

/** 嘴管和号口并行，主调音弯管回到阀组，第二道回弯通向喇叭口。 */
function brass(detail: StageDetail) {
  const p = new Parts(detail);
  p.bell(
    [0, 0, 0],
    [
      [0, 0.021],
      [0.007, 0.023],
      [0.022, 0.014],
      [0.057, 0.009],
    ],
    silver,
  );
  p.rod([0, 0, 0.055], [0, 0, 0.373], 0.011, gold);
  p.bend(
    [
      [0, 0, 0.37],
      [0, 0, 0.411],
      [0, -0.021, 0.451],
      [0, -0.06, 0.463],
      [0, -0.104, 0.439],
      [0, -0.112, 0.377],
      [0, -0.112, 0.25],
    ],
    0.013,
    gold,
  );
  p.bend(
    [
      [0.006, -0.093, 0.17],
      [0.03, -0.093, 0.101],
      [0.054, -0.073, 0.069],
      [0.064, -0.023, 0.069],
      [0.065, 0.011, 0.101],
      [0.065, 0.012, 0.16],
    ],
    0.014,
    gold,
  );
  for (let i = 0; i < 3; i++) {
    const z = 0.164 + i * 0.045;
    p.rod([0, -0.132, z], [0, 0.012, z], 0.019, gold);
    p.rod([0, -0.137, z], [0, -0.125, z], 0.02, bright);
    if (p.close) p.rod([0, 0.004, z], [0, 0.014, z], 0.021, bright);
  }
  p.bend(
    [
      [0, -0.083, 0.211],
      [-0.045, -0.083, 0.213],
      [-0.064, -0.083, 0.26],
      [-0.063, -0.083, 0.335],
      [-0.039, -0.083, 0.351],
      [-0.018, -0.083, 0.309],
      [0, -0.083, 0.254],
    ],
    0.009,
    bright,
  );
  p.rod([0, 0, 0.335], [0.065, 0.012, 0.335], 0.005, bright);
  const center: [number, number, number] = [0.065, 0.012, 0];
  p.bell(
    center,
    [
      [0.158, 0.014],
      [0.32, 0.018],
      [0.411, 0.024],
      [0.47, 0.032],
      [0.509, 0.044],
      [0.54, 0.063],
      [0.558, 0.087],
      [0.566, 0.109],
    ],
    gold,
  );
  p.bell(
    center,
    [
      [0.566, 0.109],
      [0.562, 0.083],
      [0.544, 0.059],
      [0.512, 0.04],
    ],
    bright,
  );
  p.bell(
    center,
    [
      [0.512, 0.04],
      [0.472, 0.028],
      [0.413, 0.02],
    ],
    0xbd681b,
  );
  p.bell(
    center,
    [
      [0.413, 0.02],
      [0.322, 0.014],
      [0.32, 0],
    ],
    0x5b2f14,
  );
  p.add(
    new THREE.TorusGeometry(0.108, 0.005, 8, p.close ? 48 : 16).translate(0.065, 0.012, 0.566),
    bright,
  );
  return p.mesh('marching-horn', 0.47);
}

function clarinet(detail: StageDetail) {
  const p = new Parts(detail);
  p.bell(
    [0, 0, 0],
    [
      [0, 0.008],
      [0.052, 0.016],
      [0.071, 0.016],
      [0.074, 0.022],
      [0.135, 0.022],
      [0.14, 0.019],
      [0.526, 0.021],
      [0.573, 0.024],
      [0.604, 0.031],
      [0.64, 0.052],
      [0.646, 0.052],
      [0.646, 0.046],
      [0.61, 0.028],
      [0.573, 0.018],
      [0.56, 0],
    ],
    black,
  );
  for (const z of [0.061, 0.077, 0.136, 0.314, 0.526]) {
    const radius = 0.023;
    p.rod([0, 0, z - 0.004], [0, 0, z + 0.004], radius, silver, radius, p.close ? 24 : 10);
  }
  // 号口的镶边保持开口，避免把喇叭口封成实心圆。
  p.add(new THREE.TorusGeometry(0.05, 0.0038, 6, p.close ? 32 : 12).translate(0, 0, 0.645), silver);
  for (const s of [-1, 1])
    p.rod([s * 0.023, 0.006, 0.153], [s * 0.023, 0.006, 0.506], 0.0037, silver);
  for (const z of [0.171, 0.206, 0.241, 0.279, 0.343, 0.384, 0.421, 0.468, 0.494]) {
    p.rod([-0.023, 0.008, z], [0, 0.022, z], 0.004, silver);
    p.rod([0, 0.02, z], [0, 0.027, z], 0.012, silver);
    p.rod([0, 0.027, z], [0, 0.028, z], 0.006, black);
    if (p.close) p.ball([0.023, 0.006, z], 0.006, silver);
  }
  p.box([0, -0.012, 0.03], [0.012, 0.004, 0.056], 0xecc280);
  return p.mesh('clarinet', 0.29);
}

function wind(detail: StageDetail, wood: boolean): Equipment {
  const root = new THREE.Group();
  const horn = wood ? clarinet(detail) : brass(detail);
  root.add(horn);
  const valves: THREE.Mesh[] = [];
  if (!wood) {
    const p = new Parts(detail);
    p.rod([0, 0.012, 0], [0, 0.047, 0], 0.008, silver);
    p.rod([0, 0.043, 0], [0, 0.052, 0], 0.015, ivory);
    const key = p.mesh('valve-button', 0.32);
    for (let i = 0; i < 3; i++) {
      const button = key.clone();
      button.position.z = 0.164 + i * 0.045;
      horn.add(button);
      valves.push(button);
    }
  }
  return {
    root,
    pose(f, l, r) {
      horn.position.set(0, 1.605 + f.lift, 0.119);
      // 抬号以嘴管为轴，一拍后保持演奏角度，跳到任意拍也能直接求姿态。
      const raise = !wood && f.clip === 'horn_up';
      const playing = f.prep
        ? 0
        : raise && !f.reduced
          ? THREE.MathUtils.smoothstep(f.clipProgress ?? f.beat, 0, 1)
          : 1;
      const sway = f.prep || f.reduced || raise ? 0 : Math.sin((f.beat * pi) / 2) * 0.028;
      horn.rotation.set((wood ? 0.911 : -0.066) + (1 - playing) * 0.21 + sway, sway * 0.7, 0);
      if (wood) {
        l.set(0.023, 0.014, 0.244);
        r.set(-0.023, 0.014, 0.404);
      } else {
        const press = f.reduced ? 0 : playing * Math.sin(pi * f.beat) ** 2;
        for (let i = 0; i < valves.length; i++)
          valves[i].position.y = Math.floor(f.beat) % 3 === i ? 0 : -0.015 * press;
        l.set(0.049, -0.058, 0.207);
        r.set(-0.023, 0.032 - 0.008 * press, 0.21);
      }
      l.applyQuaternion(horn.quaternion).add(horn.position);
      r.applyQuaternion(horn.quaternion).add(horn.position);
    },
  };
}

function conductor(detail: StageDetail): Equipment {
  const root = new THREE.Group();
  const p = new Parts(detail);
  p.rod([0, -0.07, 0], [0, 0.052, 0], 0.015, 0x77381a, 0.01);
  p.rod([0, 0.052, 0], [0, 0.071, 0], 0.011, gold);
  p.rod([0, 0.071, 0], [0, 0.388, 0], 0.0065, ivory, 0.0035);
  const baton = p.mesh('baton');
  root.add(baton);
  const axis = new THREE.Vector3();
  // 四拍子，下、内、外、上。每个落点之间安排一次回弹。
  const path = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.17, 1.155, 0.402),
      new THREE.Vector3(-0.124, 1.37, 0.353),
      new THREE.Vector3(0.018, 1.301, 0.39),
      new THREE.Vector3(-0.18, 1.44, 0.38),
      new THREE.Vector3(-0.504, 1.317, 0.32),
      new THREE.Vector3(-0.378, 1.497, 0.337),
      new THREE.Vector3(-0.235, 1.45, 0.377),
      new THREE.Vector3(-0.188, 1.625, 0.31),
    ],
    true,
  );
  return {
    root,
    pose(f, l, r) {
      const t = f.prep || f.reduced ? 2.44 : f.beat;
      path.getPoint((((t % 4) + 4) % 4) / 4, r);
      r.y += f.lift;
      l.set(
        0.308 + 0.075 * Math.cos((t * pi) / 2),
        1.378 + f.lift - 0.102 * Math.cos((t * pi) / 2),
        0.34 + 0.025 * Math.sin(t * pi),
      );
      baton.position.copy(r);
      axis.set((r.x + 0.186) * 1.86, (r.y - f.lift - 1.18) * 2.6, 0.761).normalize();
      baton.quaternion.setFromUnitVectors(up, axis);
    },
  };
}

function marcher(): Equipment {
  return {
    root: new THREE.Group(),
    pose(f, l, r) {
      const walking = f.moving || f.clip === 'march' || f.clip === 'march_back';
      const direction = f.dir === 'back' || f.clip === 'march_back' ? -1 : 1;
      const swing =
        f.prep || f.reduced
          ? 0
          : walking
            ? direction * Math.cos(pi * f.beat)
            : -Math.sin(pi * f.beat) * 0.67;
      const y = 0.875 + f.lift + 0.062 * swing * swing;
      l.set(0.268, y, 0.043 + 0.21 * swing);
      r.set(-0.268, y, 0.043 - 0.21 * swing);
    },
  };
}

export function createEquipment(role: StageRole, detail: StageDetail): Equipment {
  switch (role) {
    case 'PERCUSSION':
    case 'PIT':
      return percussion(detail, role === 'PIT');
    case 'BRASS':
    case 'WOODWIND':
      return wind(detail, role === 'WOODWIND');
    case 'GUARD':
      return createFlag(detail);
    case 'CONDUCTOR':
      return conductor(detail);
    case 'MARCHER':
      return marcher();
  }
}
