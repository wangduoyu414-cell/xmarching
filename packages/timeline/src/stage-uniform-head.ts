import type { StageRole } from './stage-role';
import { Section, type Ring, type Point } from './stage-uniform-shape';

const hair = 0x251b20,
  ink = 0x141b29,
  ivory = 0xfff6df;

// The mouth is the reference for both wind instruments. Keep it at z=.119.
function face(s: Section, skin: number, guard: boolean) {
  const jaw: Ring[] = [
    [1.551, 0.025, 0.045, 0.039],
    [1.561, 0.046, 0.072, 0.03],
    [1.585, 0.065, 0.091, 0.02],
    [1.609, 0.076, 0.1, 0.015],
    [1.638, 0.084, 0.108, 0.004],
    [1.66, 0.085, 0.11, 0],
    [1.69, 0.086, 0.107, 0],
    [1.727, 0.075, 0.089],
    [1.75, 0.047, 0.064],
    [1.76, 0.02, 0.033],
  ];
  const contour: Ring[] = [];
  for (const [i, r] of jaw.entries()) {
    if (i && s.studio) {
      const prev = jaw[i - 1];
      contour.push([
        (r[0] + prev[0]) / 2,
        (r[1] + prev[1]) / 2,
        (r[2] + prev[2]) / 2,
        ((r[3] ?? 0) + (prev[3] ?? 0)) / 2,
      ]);
    }
    contour.push(r);
  }
  s.loft(
    skin,
    s.studio ? contour : jaw.filter((_, i) => i % 2 === 0),
    s.studio ? 64 : 9,
    'matte',
    true,
    ([x, y, z]) => {
      if (z < 0.055) return [x, y, z];
      const bulge = (dx: number, dy: number, w: number, h: number) =>
        Math.exp(-(((Math.abs(x) - dx) / w) ** 2 + ((y - dy) / h) ** 2));
      return [
        x,
        y,
        z +
          0.008 * bulge(0.041, 1.632, 0.022, 0.018) -
          0.004 * bulge(0.034, 1.655, 0.02, 0.011) +
          0.017 * bulge(0, 1.632, 0.012, 0.02) +
          0.006 * bulge(0, 1.656, 0.009, 0.021),
      ];
    },
  );
  // Nape and sides. The sloped hairline leaves the temples exposed.
  s.surface(
    hair,
    s.studio ? 36 : 9,
    s.studio ? 10 : 3,
    (u, v) => {
      const a = u * 2 * Math.PI;
      const t = (1 - v) * (1.1 + 0.61 * (1 - Math.cos(a)));
      const taper = Math.max(0, t - 1.93);
      return [
        (0.094 - 0.013 * Math.max(0, 1 - v * 7)) * Math.sin(a) * Math.sin(t),
        1.656 + 0.119 * Math.cos(t),
        -0.002 + (0.121 - 0.109 * taper) * Math.cos(a) * Math.sin(t),
      ];
    },
    'matte',
    true,
  );
  if (!s.studio) {
    for (const d of [-1, 1]) {
      s.surface(hair, 2, 1, (u, v) => {
        const x = 0.034 + 0.021 * (u - 0.5);
        return [
          d * x,
          1.655 + d * 0.006 * (v - 0.5) - 0.004 * Math.abs(u - 0.5),
          0.109 - 0.51 * (x - 0.02),
        ];
      });
    }
    s.surface(0x753b34, 2, 1, (u, v) => [
      (u - 0.5) * 0.03,
      1.603 + 0.003 * v,
      0.117 - 0.005 * Math.abs(u - 0.5),
    ]);
    return;
  }
  for (const d of [-1, 1]) {
    s.oval(skin, [d * 0.082, 1.629, -0.005], [0.013, 0.025, 0.016]);
    s.oval(0x995f4b, [d * 0.092, 1.63, -0.002], [0.003, 0.015, 0.008]);
    s.oval(hair, [d * 0.081, 1.66, 0.018], [0.007, 0.026, 0.016]);
    if (guard) s.oval(ivory, [d * 0.091, 1.611, 0.003], [0.004, 0.005, 0.004], 'metal');
    // Eyes follow the cheek contour. Short upper lids and a catchlight give a calm gaze.
    const lid = (x: number, y: number): Point => [d * x, 1.654 + y, 0.112 - 8.2 * x * x];
    s.surface(0xf0ded0, 12, 4, (u, v) => {
      const t = u * 2 - 1;
      const x = 0.034 + 0.014 * t;
      const y = 0.001 * t + d * 0.005 * (v * 2 - 1) * (1 - t * t);
      return lid(x, y);
    });
    s.oval(0x3c2923, [d * 0.034, 1.654, 0.1035], [0.0056, 0.005, 0.0034]);
    s.oval(0x241a19, [d * 0.034, 1.654, 0.1061], [0.0032, 0.0038, 0.0015]);
    s.oval(0xffffff, [d * 0.034 - 0.0016, 1.656, 0.1076], [0.0011, 0.0011, 0.0007]);
    s.cord(hair, 0.00135, [
      lid(0.02, -0.001),
      lid(0.031, 0.005),
      lid(0.041, 0.0045),
      lid(0.049, 0.001),
    ]);
    s.cord(hair, 0.0025, [
      [d * 0.018, 1.67, 0.108],
      [d * 0.035, 1.673, 0.102],
      [d * 0.045, 1.673, 0.097],
      [d * 0.055, 1.669, 0.087],
    ]);
    s.oval(skin, [d * 0.007, 1.625, 0.118], [0.006, 0.0048, 0.005]);
    s.oval(0x724133, [d * 0.0065, 1.623, 0.121], [0.0025, 0.0014, 0.002]);
  }
  s.oval(skin, [0, 1.63, 0.124], [0.008, 0.007, 0.006]);
  s.oval(guard ? 0xad504a : 0xb16756, [0, 1.602, 0.1148], [0.015, 0.0038, 0.0041]);
  s.cord(0x713b31, 0.00125, [
    [-0.019, 1.606, 0.112],
    [-0.009, 1.605, 0.118],
    [0, 1.6045, 0.119],
    [0.009, 1.605, 0.118],
    [0.019, 1.606, 0.112],
  ]);
}

function plume(s: Section, color: number, h: number) {
  const origin = 1.864;
  const feather: Ring[] = [
    [origin, 0.011, 0.012, 0.083],
    [origin + h * 0.22, 0.027, 0.029, 0.067],
    [origin + h * 0.68, 0.043, 0.051, 0.016],
    [origin + h * 0.88, 0.034, 0.043, -0.03],
    [origin + h, 0.006, 0.011, -0.079],
  ];
  s.loft(color, feather, s.studio ? 18 : 6, 'matte', true, ([x, y, z], a) => {
    const r = 1 + 0.07 * Math.cos(7 * a);
    return [x * r, y, z];
  });
  if (!s.studio) return;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const t = i / 11;
      const y = origin + h * t * 0.78;
      const z = 0.087 - 0.109 * t * t;
      const w = 0.024 + 0.022 * Math.sin(t * 2.75);
      s.cord(color, 0.003, [
        [0, y, z],
        [side * w * 0.78, y + h * 0.1, z + 0.015],
        [side * w, y + h * 0.19, z - 0.013],
        [side * w * 0.9, y + h * 0.22, z - 0.045],
      ]);
    }
  }
}

export function makeHead(s: Section, role: StageRole, color: number, skin: number, trim: number) {
  const guard = role === 'GUARD',
    pit = role === 'PIT',
    major = role === 'CONDUCTOR';
  face(s, skin, guard);
  if (guard || pit) {
    if (guard) {
      s.oval(hair, [0, 1.707, -0.107], [0.059, 0.054, 0.057]);
      s.loft(
        color,
        [
          [1.69, 0.095, 0.121, -0.003],
          [1.714, 0.092, 0.117, -0.003],
        ],
        undefined,
        'matte',
        false,
      );
      s.oval(trim, [0.059, 1.707, 0.091], [0.013, 0.013, 0.011], 'metal');
    }
    s.oval(hair, [0, 1.721, 0], [0.089, 0.059, 0.103]);
    if (s.studio) {
      for (let i = 0; i < 10; i++) {
        const t = i / 10;
        s.cord(i % 3 === 0 ? 0x342529 : hair, 0.008, [
          [-0.068 + 0.127 * t, 1.716 + 0.01 * t, 0.059 + 0.04 * Math.sin(t * 3)],
          [-0.055 + 0.122 * t, 1.748 + 0.009 * Math.sin(t * 3), 0.04 + 0.038 * Math.sin(t * 3)],
          [-0.045 + 0.095 * t, 1.765 + 0.014 * Math.sin(t * 3), 0.023],
          [0.01 + 0.026 * t, 1.763, -0.059],
          [0.022, 1.71, -0.114],
        ]);
      }
    }
    return;
  }
  const cap = major ? 0xfffaec : ink;
  const height = major ? 1.812 : 1.866;
  // Broad conductor's peaked cap, high shako for the marching sections.
  s.loft(cap, [
    [1.682, 0.098, 0.12],
    [1.724, 0.105, 0.126],
    [height - 0.018, major ? 0.134 : 0.113, 0.137, major ? 0.018 : 0],
    [height, major ? 0.129 : 0.114, 0.136, major ? 0.021 : 0],
  ]);
  s.loft(
    major ? ink : color,
    [
      [1.691, 0.101, 0.123],
      [1.731, 0.109, 0.13],
    ],
    undefined,
    'matte',
    false,
  );
  s.loft(
    major ? ink : trim,
    [
      [height - 0.014, major ? 0.136 : 0.116, 0.14, major ? 0.02 : 0],
      [height - 0.006, major ? 0.135 : 0.116, 0.139, major ? 0.02 : 0],
    ],
    undefined,
    'metal',
    false,
  );
  s.loft(
    ink,
    [
      [1.678, 0.092, 0.056, 0.111],
      [1.684, 0.096, 0.057, 0.11],
      [1.694, 0.098, 0.051, 0.083],
    ],
    undefined,
    'leather',
  );
  s.oval(trim, [0, 1.737, 0.128], [0.022, 0.027, 0.006], 'metal');
  if (!major)
    plume(
      s,
      role === 'BRASS' || role === 'WOODWIND' ? ivory : color,
      role === 'PERCUSSION' ? 0.172 : 0.204,
    );
  if (!s.studio) return;
  s.oval(ink, [0, 1.737, 0.134], [0.016, 0.021, 0.003]);
  s.oval(trim, [0, 1.737, 0.138], [0.006, 0.014, 0.002], 'metal');
  if (!major) {
    s.loft(
      trim,
      [
        [1.84, 0.012, 0.015, 0.09],
        [1.885, 0.017, 0.02, 0.09],
      ],
      16,
      'metal',
    );
    s.cord(
      trim,
      0.003,
      [
        [0, 1.754, 0.13],
        [0, 1.8, 0.134],
        [0, 1.857, 0.14],
      ],
      'metal',
    );
  }
  for (const d of [-1, 1]) {
    s.oval(trim, [0.101 * d, 1.702, 0.038], [0.008, 0.01, 0.009], 'metal');
    for (const dy of [0, 0.006])
      s.cord(
        trim,
        0.003,
        [
          [0, 1.698 + dy, 0.13],
          [0.064 * d, 1.699 + dy, 0.102],
          [0.099 * d, 1.701 + dy, 0.041],
        ],
        'metal',
      );
    if (!major)
      s.cord(
        trim,
        0.003,
        [
          [0, 1.742, 0.131],
          [0.068 * d, 1.76, 0.104],
          [0.103 * d, 1.804, 0.057],
          [0.111 * d, 1.845, 0],
        ],
        'metal',
      );
  }
}
