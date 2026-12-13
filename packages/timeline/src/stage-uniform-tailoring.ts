import type { StageRole } from './stage-role';
import { Section, radial, type Ring, type Point } from './stage-uniform-shape';

const pants = 0x202c43,
  ink = 0x131c2c,
  ivory = 0xfffaec,
  boot = 0x141a26;
export type Palette = { role: StageRole; color: number; trim: number; skin: number };

export function tunic(s: Section, { role, color, trim, skin }: Palette) {
  const major = role === 'CONDUCTOR',
    guard = role === 'GUARD',
    pit = role === 'PIT';
  s.loft(guard ? 0x203b72 : pants, [
    [0.838, 0.091, 0.046, -0.01],
    [0.899, 0.162, 0.12, -0.009],
    [0.986, 0.149, 0.102],
  ]);
  s.loft(skin, [
    [1.422, 0.083, 0.079],
    [1.508, 0.052, 0.058],
    [1.555, 0.047, 0.055],
    [1.583, 0.044, 0.05],
    [1.606, 0.035, 0.038],
    [1.621, 0.021, 0.022],
  ]);
  const fit: Ring[] = [
    guard ? [0.987, 0.162, 0.118] : [0.936, 0.18, 0.133, -0.006],
    [1.02, 0.159, 0.119],
    [1.12, guard ? 0.131 : 0.151, 0.109],
    [1.25, 0.174, 0.121],
    [1.348, 0.196, 0.134],
    [1.418, 0.212, 0.119],
    [1.459, 0.213, 0.102],
    [1.479, 0.151, 0.084],
    [1.49, 0.063, 0.061],
  ];
  s.loft(major ? ivory : color, fit, s.studio ? 40 : 10);
  // Fit piping and sash to the jacket, including its back, along the same cross-sections.
  const point = (a: number, y: number, gap: number): Point => {
    const index = fit.findIndex((r) => r[0] >= y);
    const i = index === -1 ? fit.length - 1 : Math.max(1, index);
    const [ya, wa, da, za = 0] = fit[i - 1],
      [yb, wb, db, zb = 0] = fit[i];
    const t = (y - ya) / (yb - ya);
    return radial([y, wa + (wb - wa) * t + gap, da + (db - da) * t + gap, za + (zb - za) * t], a);
  };
  const ribbon = (
    tint: number,
    base: (a: number) => number,
    width: number,
    gap: number,
    metal = false,
  ) => {
    s.surface(
      tint,
      s.studio ? 56 : 12,
      s.studio ? 6 : 2,
      (u, v) => {
        const a = u * 2 * Math.PI;
        return point(a, base(a) + width * v, gap);
      },
      metal ? 'metal' : 'matte',
      true,
    );
  };
  const allowance = s.studio ? 0.002 : 0.009;
  if (guard) {
    // Bias-cut tails sweep back at the hips to clear both legs at a high step.
    const skirt = (u: number, v: number): Point => {
      const a = 2 * Math.PI * u;
      const back = Math.max(0, Math.min(1, 0.45 - Math.cos(a)));
      const drop = (1 - v) * (0.086 + back * back * (3 - 2 * back) * (0.21 - 0.118 * Math.sin(a)));
      return radial([1.021 - drop, 0.164 + drop * 0.23, 0.124 + drop * 0.24], a);
    };
    s.surface(color, s.studio ? 36 : 10, 3, skirt, 'matte', true);
    s.surface(
      0xb0defa,
      s.studio ? 36 : 10,
      1,
      (u, v) => {
        const [x, y, z] = skirt(u, 0.08 * v);
        return [x * 1.009, y, z * 1.009];
      },
      'matte',
      true,
    );
    if (s.studio) s.surface(color, 36, 3, (u, v) => skirt(1 - u, v), 'matte', true);
  }
  if (pit || role === 'PERCUSSION' || role === 'MARCHER') {
    const yoke = (a: number) => 1.38 - 0.117 * Math.max(0, Math.cos(a)) ** 4;
    ribbon(ink, yoke, pit ? 0.065 : 0.037, allowance);
    ribbon(pit ? color : ivory, (a) => yoke(a) - 0.016, 0.016, allowance);
  } else {
    const line = (a: number) => 1.205 + (role === 'WOODWIND' ? -1 : 1) * 0.161 * Math.sin(a);
    ribbon(major ? color : guard ? 0x86cfef : ink, line, guard ? 0.084 : 0.069, allowance);
    if (s.studio) {
      ribbon(trim, (a) => line(a) - 0.006, 0.006, allowance, true);
      ribbon(trim, (a) => line(a) + (guard ? 0.084 : 0.069), 0.005, allowance, true);
    }
  }
  s.loft(major ? color : ink, [
    [1.454, 0.089, 0.094],
    [guard || pit ? 1.493 : 1.526, 0.072, 0.077],
  ]);
  if (s.studio && !pit && !guard) {
    s.loft(
      trim,
      [
        [1.514, 0.079, 0.083],
        [1.52, 0.077, 0.081],
      ],
      32,
      'metal',
      false,
    );
    s.oval(trim, [0, 1.495, 0.086], [0.007, 0.007, 0.004], 'metal');
  }
  s.loft(
    major ? color : guard ? 0x23438f : ink,
    [
      [0.999, guard ? 0.18 : 0.171, guard ? 0.137 : 0.126],
      [1.062, 0.162, 0.121],
    ],
    s.studio ? 28 : 10,
    'leather',
    false,
  );
  if (!guard) {
    s.loft(
      trim,
      [
        [1.011, 0.035, 0.009, 0.125],
        [1.049, 0.035, 0.009, 0.125],
      ],
      8,
      'metal',
    );
    if (s.studio) {
      s.oval(ink, [0, 1.03, 0.133], [0.018, 0.015, 0.003]);
      s.oval(trim, [0, 1.03, 0.137], [0.011, 0.01, 0.002], 'metal');
      for (const d of [-1, 1]) {
        for (const a of [0.64, 1.81, 2.66]) {
          const from = point(a * d, 1, 0.011);
          const to = point(a * d, 1.063, 0.011);
          s.cord(pants, 0.009, [from, to]);
        }
      }
    }
  }
  if (!s.studio) return;
  if (!guard) ribbon(ink, () => 0.937, 0.009, 0.002);
  for (const d of [-1, 1]) {
    if (!guard && !pit) {
      s.oval(ink, [0.18 * d, 1.481, 0], [0.09, 0.016, 0.066], 'matte', -0.063 * d);
      s.oval(
        major ? trim : color,
        [0.18 * d, 1.492, 0],
        [0.088, 0.011, 0.064],
        'matte',
        -0.063 * d,
      );
      s.oval(trim, [0.121 * d, 1.505, 0], [0.011, 0.005, 0.011], 'metal');
      if (major)
        for (let i = -8; i <= 8; i++) {
          const a = i * 0.185;
          const x = d * (0.18 + 0.086 * Math.cos(a)),
            z = 0.064 * Math.sin(a);
          s.cord(
            trim,
            0.004,
            [
              [x, 1.49, z],
              [x * 1.045, 1.464, z * 1.17],
              [x * 1.078, 1.434, z * 1.27],
            ],
            'metal',
          );
        }
      for (let i = 0; i < 5; i++) {
        const y = 1.104 + i * 0.075;
        const [x, , z] = point(0.38 * d, y, 0.007);
        s.oval(trim, [x, y, z], [0.008, 0.008, 0.005], 'metal');
      }
    }
    if (!guard) {
      s.cord(
        pants,
        0.0016,
        [1.067, 1.12, 1.25, 1.34, 1.415, 1.459].map((y) => point(d * 2.59, y, 0.0015)),
      );
    }
  }
  if (major || role === 'BRASS') {
    for (let i = 0; i < 3; i++) {
      s.cord(
        trim,
        0.0035,
        [
          [0.198, 1.476, 0.051],
          [0.193, 1.407 - 0.015 * i, 0.087],
          [0.126, 1.356 - 0.015 * i, 0.117],
          [0.07, 1.403, 0.127],
        ],
        'metal',
      );
    }
  }
}

export function trousers(
  thigh: Section,
  shin: Section,
  shoe: Section,
  d: number,
  { role, color }: Palette,
) {
  const guard = role === 'GUARD',
    major = role === 'CONDUCTOR';
  const fabric = guard ? 0x203b72 : pants;
  const upper: Ring[] = [
    [-0.446, 0.047, 0.052],
    [-0.413, 0.071, 0.078],
    [-0.326, 0.073, 0.083, 0.004],
    [-0.17, 0.084, 0.098, 0.003],
    [0, 0.084, 0.102],
    [0.053, 0.042, 0.055],
  ];
  const lower: Ring[] = [
    [-0.414, 0.062, 0.067],
    [-0.382, 0.066, 0.073],
    [-0.363, 0.061, 0.068],
    [-0.286, 0.06, 0.071, -0.004],
    [-0.153, 0.066, 0.078, -0.012],
    [-0.064, 0.067, 0.074, -0.002],
    [0, 0.068, 0.077],
    [0.046, 0.045, 0.051],
  ];
  const n = thigh.studio ? 20 : 7;
  for (const [s, rows] of [
    [thigh, upper],
    [shin, lower],
  ] as const) {
    const profile = s.studio
      ? rows
      : rows.filter(
          (_, i) => i === 0 || i === rows.length - 1 || i === rows.length - 2 || i === 1 || i === 3,
        );
    s.loft(fabric, profile, n);
    if (!s.studio) continue;
    if (!guard) {
      s.surface(major ? ivory : color, 3, rows.length - 1, (u, v) => {
        const [y, w, h, z] = rows[Math.round(v * (rows.length - 1))];
        return radial([y, w + 0.0015, h + 0.0015, z], (d * Math.PI) / 2 + 0.24 * (u - 0.5));
      });
    }
    s.cord(
      0x32405b,
      0.0015,
      rows.slice(1, -1).map(([y, , h, z = 0]) => [0, y, h + z]),
    );
  }
  const sole: Ring[] = [
    [-0.077, 0.052, 0.123, 0.053],
    [-0.071, 0.057, 0.133, 0.058],
    [-0.055, 0.057, 0.134, 0.058],
  ];
  const upperShoe: Ring[] = [
    [-0.055, 0.056, 0.132, 0.058],
    [-0.029, 0.055, 0.128, 0.056],
    [-0.013, 0.053, 0.11, 0.045],
    [0.014, 0.05, 0.074, 0.01],
    [0.045, 0.047, 0.048],
    [0.061, 0.042, 0.04],
  ];
  shoe.loft(0x0d131b, shoe.studio ? sole : [sole[0], sole[2]], undefined, 'matte');
  shoe.loft(
    boot,
    shoe.studio ? upperShoe : upperShoe.filter((_, i) => i !== 1 && i !== 4),
    undefined,
    'leather',
  );
  if (shoe.studio) {
    shoe.loft(
      0x384155,
      [
        [-0.06, 0.058, 0.135, 0.058],
        [-0.056, 0.058, 0.135, 0.058],
      ],
      28,
      'leather',
      false,
    );
    for (let i = 0; i < 4; i++) {
      const y = 0.012 - i * 0.006,
        z = 0.091 + i * 0.012;
      shoe.cord(0x303948, 0.002, [
        [-0.027, y - 0.007, z],
        [0, y, z],
        [0.027, y - 0.007, z],
      ]);
    }
  }
}

export function sleeve(
  upper: Section,
  lower: Section,
  hand: Section,
  d: number,
  { role, color, trim, skin }: Palette,
) {
  const major = role === 'CONDUCTOR',
    pit = role === 'PIT',
    guard = role === 'GUARD';
  const cloth = major ? ivory : color;
  const arm: Ring[] = [
    [-0.365, 0.018, 0.018],
    [-0.35, 0.041, 0.041],
    [-0.315, 0.055, 0.056],
    [-0.202, 0.062, 0.065],
    [-0.084, 0.073, 0.079],
    [0, 0.069, 0.073],
    [0.039, 0.056, 0.058],
    [0.055, 0.024, 0.032],
  ];
  if (pit) {
    upper.loft(skin, arm.slice(0, 4));
    upper.loft(cloth, [[-0.219, 0.065, 0.069], ...arm.slice(3)]);
  } else upper.loft(cloth, arm);
  lower.loft(pit ? skin : cloth, [
    [-0.305, 0.032, 0.035],
    [-0.222, 0.041, 0.045],
    [-0.116, 0.054, 0.055],
    [0, 0.052, 0.054],
    [0.038, 0.035, 0.035],
    [0.048, 0.018, 0.018],
  ]);
  if (!pit) {
    lower.loft(
      major ? color : guard ? 0x86cfef : ink,
      [
        [-0.301, 0.045, 0.046],
        [-0.205, 0.053, 0.055],
      ],
      undefined,
      'matte',
    );
    if (lower.studio) {
      for (const y of [-0.29, -0.235, -0.22]) {
        const r = 0.046 + (y + 0.301) * 0.083;
        lower.loft(
          trim,
          [
            [y, r, r + 0.002],
            [y + 0.007, r + 0.001, r + 0.003],
          ],
          20,
          'metal',
          false,
        );
      }
      for (let i = 0; i < 3; i++)
        lower.oval(
          trim,
          [d * (0.048 + i * 0.0015), -0.277 + 0.017 * i, 0],
          [0.004, 0.006, 0.006],
          'metal',
        );
    }
  }
  if (upper.studio && !guard) {
    upper.loft(
      pit ? ink : trim,
      [
        [-0.171, 0.068, 0.072],
        [-0.16, 0.069, 0.073],
      ],
      20,
      pit ? 'matte' : 'metal',
      false,
    );
    upper.oval(ink, [d * 0.07, -0.101, 0], [0.008, 0.036, 0.028]);
    upper.oval(trim, [d * 0.077, -0.101, 0], [0.003, 0.022, 0.016], 'metal');
    upper.oval(color, [d * 0.08, -0.101, 0], [0.002, 0.017, 0.012]);
  }
  const glove = pit || guard ? skin : ivory;
  const relaxed = role === 'MARCHER' || (major && d > 0);
  hand.loft(glove, [
    [-0.033, 0.015, 0.031, 0, 0.011 * d],
    [-0.024, 0.022, 0.036, 0, 0.01 * d],
    [0, 0.027, 0.039, 0, 0.009 * d],
    [0.046, 0.027, 0.034],
    [0.08, 0.029, 0.034],
  ]);
  if (!hand.studio) return;
  for (let i = 0; i < 4; i++) {
    const z = 0.028 - i * 0.018;
    const length = [0.061, 0.068, 0.064, 0.052][i];
    const finger: Point[] = relaxed
      ? [
          [d * 0.013, -0.02, z],
          [d * 0.01, -0.038, z],
          [0, -length, z],
          [-d * 0.012, -length - 0.009, z],
        ]
      : [
          [d * 0.013, -0.019, z],
          [0, -0.034, z],
          [-d * 0.021, -0.027, z],
          [-d * 0.027, -0.006, z],
        ];
    hand.cord(glove, 0.009, finger);
    hand.oval(glove, finger[3], [0.0088, 0.009, 0.0088]);
  }
  hand.cord(glove, 0.013, [
    [0, 0.029, 0.023],
    [-d * 0.019, 0.019, 0.039],
    [-d * 0.032, 0.001, 0.029],
    [-d * 0.034, -0.009, 0.012],
  ]);
  hand.oval(glove, [-d * 0.034, -0.009, 0.012], [0.012, 0.013, 0.012]);
}
