// Posturas y material de las figuras propias, una por ejercicio sin imagen de terceros (ver figure-rig.ts).
// Coordenadas: suelo en y = 0; de perfil la persona mira a la derecha y de frente el centro es x = 0.
import { barbell, bench, dot, dumbbell, floor, kettlebell, line, pad, plate, polar, pulley, ring, taper, type Figure, type Joints, type P, type Pose, type Shape } from './figure-rig';

const { sin, cos, PI } = Math;
const TAU = 2 * PI;
const STAND: Pose = { hip: [0, 49.5], arm: { a: 4, b: 8 }, leg: [0, 3] };
const ground = () => [floor()];
const wide = () => [floor(-46, 46)];
/** De frente, sentado en un taburete: los muslos vienen hacia quien mira. */
const SEATED = { hip: [0, 27], leg: [11, 3, 10, 24] } as const;
const seat = () => [line('gear', 2.4, [0, 0], [0, 18]), taper('gear', [-9, 19.5], 2, [9, 19.5]), floor(-24, 24)];
/** Apoyo de las manos en el suelo a cuatro patas. */
const FOURS = { hip: [-7, 28], t: 78 } as const;

/** Pie al andar o correr: apoyado va hacia atrás con el suelo; en el aire vuelve por arriba. */
const stride = (p: number, ground: number, reach: number, lift: number) => {
  const q = ((p % 1) + 1) % 1;
  if (q < ground) return { x: reach * (1 - (2 * q) / ground), y: 3 + Math.max(0, q / ground - 0.8) * 12, toe: 82 - Math.max(0, q / ground - 0.7) * 100 };
  const k = (q - ground) / (1 - ground);
  return { x: -reach * cos(PI * k), y: 3 + lift * sin(PI * k) ** 0.9 + 2.4 * (1 - k) ** 3, toe: 52 + 40 * k };
};
const gait = (p: number, o: { ground: number; reach: number; lift: number; hip: number; bob: number; t: number; swing: number; elbow: number }): Pose => {
  const a = stride(p, o.ground, o.reach, o.lift);
  const b = stride(p + 0.5, o.ground, o.reach, o.lift);
  const s = cos(TAU * p);
  return {
    hip: [0, o.hip + o.bob * cos(2 * TAU * p + (o.ground < 0.5 ? 0.9 : PI))],
    t: o.t,
    leg: [a.x, a.y],
    leg2: [b.x + 1.5, b.y],
    toe: a.toe,
    toe2: b.toe,
    arm: { a: -o.swing * s, b: -o.swing * s + o.elbow },
    arm2: { a: o.swing * s, b: o.swing * s + o.elbow },
  };
};
/** Marcas del suelo que pasan hacia atrás: la persona avanza. */
const marks = (p: number, travel: number, x0 = -36, x1 = 36, y = -4): Shape[] =>
  [0, 1, 2, 3].map((i) => {
    const w = x1 - x0;
    const x = x1 - (((i / 4) * w + p * travel) % w);
    return line('floor', 1.4, [Math.max(x0, x - 6), y], [x, y]);
  });
const walkOpts = { ground: 0.6, reach: 13, lift: 5, hip: 48, bob: 0.7, t: 3, swing: 22, elbow: 14 };

const treadmill = (p: number) => [
  taper('gear', [-38, -3], 2.6, [36, -3]),
  ...marks(p, 72, -34, 30, -3),
  line('gear', 2.6, [33, -3], [40, 52]),
  line('gear', 2.6, [40, 52], [29, 54]),
  pad([37, 56], [42, 62], 2),
];

const crank: P = [8, 17];
const pedal = (p: number): P => [crank[0] + 8 * sin(TAU * p), crank[1] + 8 * cos(TAU * p)];
const riding = (p: number, arm: (p: number) => P): Pose => {
  const [a, b] = [pedal(p), pedal(p + 0.5)];
  return { hip: [-12, 54], t: 24, arm: arm(p), arm2: arm(p + 0.5), leg: [a[0] - 4, a[1] + 3.5], leg2: [b[0] - 4, b[1] + 3.5], toe: 72, toe2: 72 };
};
const bike = (j: Joints): Shape[] => {
  const [a, b] = [pedal(j.p), pedal(j.p + 0.5)];
  return [
    floor(-34, 46),
    line('gear', 2.6, [-22, 1], [36, 1]),
    line('gear', 2.6, [-9, 1], [-13, 43]),
    line('gear', 2.6, crank, [-11, 26]),
    line('gear', 2.6, crank, [29, 21]),
    taper('gear', [-20, 45], 2.4, [-6, 44.5], 1.6),
    line('weight', 1.8, a, b),
    line('weight', 2.2, [a[0] - 3, a[1]], [a[0] + 3, a[1]]),
    line('weight', 2.2, [b[0] - 3, b[1]], [b[0] + 3, b[1]]),
  ];
};
/** Radios que giran: se nota que la rueda va. */
const spokes = (c: P, r: number, p: number, n = 3) => Array.from({ length: n }, (_, i) => line('gear', 1.1, polar(c, p * 360 + (i * 180) / n, r), polar(c, p * 360 + 180 + (i * 180) / n, r)));

const thrust = (over: (j: Joints) => Shape[], back?: () => Shape[]): Figure => ({
  poses: [
    { hip: [2, 13], t: -66, head: 22, arm: [5, 20], leg: [31, 3] },
    { hip: [9, 26.5], t: -90, head: 34, arm: [9, 34], leg: [31, 3] },
  ],
  back: back ?? (() => [...bench(-40, -14, 19), floor(-46, 44)]),
  front: over,
});

/** De rodillas ante el banco con los antebrazos apoyados: solo se mueve la muñeca. */
const WRIST: Pose = { hip: [-26, 17], t: 35, arm: [15, 27.4, 0, 26.6], leg: [-27, 3, -4, 6], wrist: 90 };
const wristFig = (from: number, to: number, load: (j: Joints) => Shape[], extra?: { fingers: [number, number] }): Figure => ({
  poses: [
    { ...WRIST, wrist: from, fingers: extra?.fingers[0] },
    { ...WRIST, wrist: to, fingers: extra?.fingers[1] },
  ],
  back: () => [line('gear', 2.4, [4, 0], [4, 20]), taper('gear', [-1, 21.2], 2.4, [10, 21.2]), floor(-34, 36)],
  front: load,
});

const PLANK = { hip: [-9.8, 23.8], t: 69 } as const;
const stairs = (p: number): Shape[] => {
  // Escalones que bajan hacia la persona: suben 9 cada 14 y pasa uno por medio ciclo.
  const k = ((p * 2) % 1) * 1;
  const pts: P[] = [];
  for (let i = -1; i < 4; i++) {
    const x = -10 + (i - k) * 14;
    const y = 2 + (i - k) * 9;
    pts.push([x, y], [x + 14, y]);
  }
  return [line('gear', 2.2, ...pts.map(([x, y]): P => [Math.min(38, Math.max(-18, x)), Math.max(0, y)]))];
};

export const FIGURES: Record<string, Figure> = {
  // ---- Pecho, espalda y hombros ----
  'cruce-poleas-bajo': {
    view: 'front',
    poses: [
      { hip: [0, 49.5], leg: [9, 3], arm: [33, 57, 22, 67] },
      { hip: [0, 49.5], leg: [9, 3], arm: [2.6, 76, 18, 69] },
    ],
    back: (j) => [...pulley(48, 6, j.hand, 96), ...pulley(-48, 6, j.hand2, 96), floor(-54, 54)],
  },
  'dominadas-asistidas': {
    poses: [
      { hip: [-1, 46], t: 3, arm: [5, 106], leg: [-20, 21, 1, 23] },
      { hip: [-4, 66], t: 5, arm: [5, 106], leg: [-23, 41, -2, 43] },
    ],
    back: (j) => [
      line('gear', 2.6, [34, 0], [34, 108]),
      line('gear', 2.6, [34, 107], [5, 107]),
      ring('weight', [5, 106], 1.6, 1.6),
      line('gear', 2.4, [34, j.knee[1] - 8], [2, j.knee[1] - 7]),
      pad([-11, j.knee[1] - 6.6], [6, j.knee[1] - 6.6], 2.4),
      floor(-30, 42),
    ],
  },
  // De espaldas: así se ven los glúteos; la barra queda delante de la persona.
  'peso-muerto-sumo': {
    view: 'front',
    armsBehind: true,
    poses: [
      { hip: [0, 27], tl: 17, arm: [7, 13.5], leg: [25, 3, 23, 26] },
      { hip: [0, 45], arm: [7, 43.5], leg: [23, 3, 15.5, 24] },
    ],
    back: (j) => [floor(), ...barbell(j.hand[1], 50)],
  },
  'peso-muerto-hexagonal': {
    poses: [
      { hip: [-11, 27], t: 50, head: -18, arm: [6, 15], leg: [0, 3] },
      { hip: [0, 49.5], arm: [2, 47.5], leg: [0, 3] },
    ],
    back: ground,
    front: ({ hand: h }) => [
      ...plate([h[0], h[1] - 2.5]),
      line('weight', 2, [h[0] - 17, h[1] - 2.5], [h[0] + 17, h[1] - 2.5]),
      line('weight', 1.8, [h[0] - 7, h[1] - 2.5], [h[0] - 7, h[1]], [h[0] + 7, h[1]], [h[0] + 7, h[1] - 2.5]),
    ],
  },
  'press-militar': {
    view: 'front',
    poses: [
      { hip: [0, 49.5], leg: [9, 3], arm: [16, 80.5, 19, 66] },
      { hip: [0, 49.5], leg: [9, 3], arm: [15, 109, 17.5, 94] },
    ],
    back: ground,
    front: (j) => barbell(j.hand[1], 46, 11),
  },
  'press-arnold': {
    view: 'front',
    apart: true,
    poses: [
      { ...SEATED, arm: [5.5, 63, 9, 43] },
      { ...SEATED, arm: [25, 67, 27, 52] },
      { ...SEATED, arm: [10, 86.5, 16, 71] },
    ],
    back: () => [...seat(), pad([-8, 26], [-8, 48], 2.4), pad([8, 26], [8, 48], 2.4)],
    front: (j) => [...dumbbell(j.hand), ...dumbbell(j.hand2)],
  },
  'elevaciones-laterales-polea': {
    view: 'front',
    hotSide: 1,
    poses: [
      { hip: [0, 49.5], leg: [9, 3], arm: { a: -14, b: -18 }, arm2: [-11, 52, -24, 64] },
      { hip: [0, 49.5], leg: [9, 3], arm: { a: 86, b: 92 }, arm2: [-11, 52, -24, 64] },
    ],
    back: () => [floor(-52, 46)],
    front: (j) => pulley(-46, 6, j.hand, 84),
  },
  'pajaros-maquina': {
    view: 'front',
    apart: true,
    armsBehind: true,
    poses: [
      { ...SEATED, arm: [18, 56, 16.5, 55.5] },
      { ...SEATED, arm: [42, 56, 27, 55] },
    ],
    back: (j) => [
      ...seat(),
      line('gear', 2.4, [0, 18], [0, 92]),
      pad([0, 34], [0, 50], 5),
      line('gear', 2.2, [0, 90], [j.hand[0], 88], [j.hand[0], j.hand[1] - 5]),
      line('gear', 2.2, [0, 90], [j.hand2[0], 88], [j.hand2[0], j.hand2[1] - 5]),
    ],
  },
  'face-pull': {
    poses: [
      { hip: [-2, 49], t: -3, leg: [6, 3], leg2: [-10, 3], arm: [27, 84, 12, 80] },
      { hip: [-3, 49], t: -6, leg: [6, 3], leg2: [-10, 3], arm: [4, 88, -13, 82] },
    ],
    back: (j) => [...pulley(54, 90, j.hand, 100), floor(-28, 60)],
  },
  'extension-triceps-cuerda-cabeza': {
    poses: [
      { hip: [0, 48], t: 20, leg: [12, 3], leg2: [-13, 4], toe2: 60, arm: { a: 150, b: 246 } },
      { hip: [0, 48], t: 20, leg: [12, 3], leg2: [-13, 4], toe2: 60, arm: { a: 142, b: 140 } },
    ],
    back: (j) => [...pulley(-46, 84, j.hand, 96), floor(-52, 36)],
  },
  'elevaciones-laterales-maquina': {
    view: 'front',
    apart: true,
    poses: [
      { ...SEATED, arm: { a: 10, b: 10, s: 0.45 } },
      { ...SEATED, arm: { a: 88, b: 88, s: 0.45 } },
    ],
    back: (j) => [
      ...seat(),
      pad([0, 30], [0, 52], 7),
      ...[1, -1].map((s) => line('gear', 2.4, [s * 11.5, 56], [s * 20, 78], [0, 78])),
      ...(
        [
          [j.elbow, 1],
          [j.elbow2, -1],
        ] as const
      ).map(([e, s]) => line('gear', 2.4, [s * 11.5, 56], polar(e, 0, 1))),
    ],
    front: (j) =>
      (
        [
          [j.elbow, j.hand],
          [j.elbow2, j.hand2],
        ] as const
      ).map(([e, h]) => pad(e, [e[0] + (h[0] - e[0]) * 0.8, e[1] + (h[1] - e[1]) * 0.8], 3.4)),
  },
  'remo-maquina': {
    poses: [
      { hip: [-8, 25], t: 5, leg: [18, 3], arm: [23, 48] },
      { hip: [-8, 25], t: 0, leg: [18, 3], arm: [2, 43] },
    ],
    back: (j) => [
      ...bench(-19, 3, 18.5),
      line('gear', 2.6, [36, 0], [36, 26]),
      line('gear', 2.4, [36, 18], [j.hand[0] + 12, 34], j.hand),
      line('gear', 2.4, [36, 26], [5, 38]),
      pad([4, 38], [5, 53], 2.4),
      floor(-24, 44),
    ],
  },
  'remo-iso-maquina': {
    poses: [
      { hip: [-8, 25], t: 5, leg: [18, 3], arm: [23, 48], arm2: [23, 49] },
      { hip: [-8, 25], t: 2, leg: [18, 3], arm: [2, 43], arm2: [24, 49] },
      { hip: [-8, 25], t: 5, leg: [18, 3], arm: [23, 48], arm2: [23, 49] },
      { hip: [-8, 25], t: 2, leg: [18, 3], arm: [24, 48], arm2: [2, 44] },
    ],
    loop: true,
    secs: 5,
    stills: [0, 0.25],
    back: (j) => [
      ...bench(-19, 3, 18.5),
      line('gear', 2.6, [38, 0], [38, 64]),
      ...[j.hand2, j.hand].flatMap((h) => [line('gear', 2.2, [38, 62], [h[0] + 6, 58], h), ring('weight', [h[0] + 14, 60], 6, 2.2)]),
      line('gear', 2.4, [38, 30], [5, 38]),
      pad([4, 38], [5, 53], 2.4),
      floor(-24, 46),
    ],
  },
  'seal-row': {
    poses: [
      { hip: [-12, 53], t: 90, head: 8, leg: [-58, 53], toe: -60, arm: [17, 22] },
      { hip: [-12, 53], t: 90, head: 0, leg: [-58, 53], toe: -60, arm: [11, 40] },
    ],
    back: (j) => [...bench(-52, 24, 46), ...plate(j.hand, 11), floor(-60, 46)],
  },
  'muscle-up': {
    poses: [
      { hip: [-2, 41], t: 4, leg: { a: 12, b: -42 }, arm: [6, 101] },
      { hip: [-12, 74], t: 18, leg: { a: 34, b: -6 }, arm: [6, 101] },
      { hip: [-5, 103], t: 10, leg: { a: 8, b: -22 }, arm: [6, 101] },
    ],
    secs: 4.5,
    back: () => [line('gear', 2.6, [30, 0], [30, 101], [6, 101]), ring('weight', [6, 101], 1.6, 1.6), floor(-30, 38)],
  },
  // ---- Brazos y antebrazo ----
  'curl-polea-espalda': {
    poses: [
      { hip: [0, 48.6], t: 3, leg: [7, 3], leg2: [-9, 3], arm: { a: -22, b: -18 }, arm2: { a: 8, b: 16 } },
      { hip: [0, 48.6], t: 3, leg: [7, 3], leg2: [-9, 3], arm: { a: -16, b: 122 }, arm2: { a: 8, b: 16 } },
    ],
    back: (j) => [...pulley(-44, 6, j.hand, 84), floor(-50, 30)],
  },
  'paseo-granjero': {
    cycle: (p) => ({ ...gait(p, { ...walkOpts, reach: 11, t: 2 }), arm: [2.5, 47], arm2: [4, 47] }),
    secs: 1.6,
    back: (j) => [floor(-38, 38), ...marks(j.p, 72), ...dumbbell([j.hand2[0] + 1, j.hand2[1]], 90, 4.4, 8)],
    front: (j) => dumbbell(j.hand, 90, 5, 9),
  },
  'extension-muneca-barra': wristFig(40, 132, (j) => plate([j.grip[0], j.grip[1] - 1], 6)),
  'curl-muneca-mancuernas': wristFig(48, 138, (j) => [ring('weight', polar(j.grip, 180, 1.6), 4.6, 2.2), dot('weight', polar(j.grip, 180, 1.6), 1.8)]),
  'curl-muneca-polea': wristFig(48, 138, (j) => [
    line('cable', 1, polar(j.grip, 180, 1.4), [33, 7]),
    ring('gear', [33, 7], 2.2, 1.6),
    line('gear', 2, [35.4, 0], [35.4, 48]),
    dot('weight', polar(j.grip, 180, 1.4), 2),
  ]),
  'curl-dedos': wristFig(68, 92, (j) => plate(polar(j.grip, 180, 1), 6), { fingers: [28, 186] }),
  // ---- Pierna y cadera ----
  'sentadilla-goblet': {
    poses: [
      { ...STAND, arm: [8, 67] },
      { hip: [-13, 22], t: 28, head: -14, leg: [0, 3], arm: [10, 38] },
    ],
    back: ground,
    front: (j) => dumbbell([j.hand[0] + 1, j.hand[1] - 2], 0, 5, 6),
  },
  'sentadilla-peso-corporal': {
    poses: [STAND, { hip: [-14, 22], t: 34, head: -18, leg: [0, 3], arm: { a: 88, b: 90 } }],
    back: ground,
  },
  bulgara: {
    poses: [
      { hip: [2, 48], t: 6, leg: [9, 3], leg2: [-27, 25], toe2: -80, arm: [6, 46] },
      { hip: [-5, 28], t: 16, leg: [9, 3], leg2: [-27, 25], toe2: -80, arm: [4, 25] },
    ],
    hotSide: 1,
    back: (j) => [...bench(-46, -22, 21), floor(-48, 32), ...dumbbell([j.hand2[0] + 1, j.hand2[1]], 90, 3.6, 6)],
    front: (j) => dumbbell(j.hand, 90, 4, 6.5),
  },
  'peso-muerto-piernas-rigidas': {
    poses: [
      { ...STAND, arm: [5, 47.5] },
      { hip: [-13, 46.6], t: 82, head: -14, leg: [0, 3], arm: [6, 20] },
    ],
    back: ground,
    front: (j) => plate(j.hand),
  },
  'hip-thrust': thrust((j) => plate([j.hip[0] + 2, j.hip[1] + 8])),
  'puente-gluteo': {
    poses: [
      { hip: [5, 7], t: -90, arm: [7, 14.5], leg: [27, 3] },
      { hip: [3, 21], t: -119, head: 29, arm: [2.4, 27], leg: [27, 3] },
    ],
    back: () => [floor(-46, 42)],
    front: (j) => plate([j.hip[0] + 2, j.hip[1] + 7.8]),
  },
  'hip-thrust-maquina': thrust(
    (j) => [
      line('gear', 2.6, [40, 10], [36, j.hip[1] + 14], [j.hip[0] + 3, j.hip[1] + 11]),
      pad([j.hip[0] - 4, j.hip[1] + 9.6], [j.hip[0] + 7, j.hip[1] + 9.4], 2.8),
      ring('weight', [37, j.hip[1] + 13], 6, 2.2),
    ],
    () => [line('gear', 2.6, [-24, 0], [-24, 16]), pad([-34, 17], [-17, 17], 3), line('gear', 2.6, [-26, 1], [42, 1], [40, 10]), floor(-46, 48)],
  ),
  'patada-gluteo': {
    poses: [
      { ...FOURS, arm: [22, 3], leg: { a: 2, b: -88 }, toe: -76, leg2: [-29, 3, -5.5, 4.5] },
      { ...FOURS, arm: [22, 3], leg: { a: -96, b: -186 }, toe: -108, leg2: [-29, 3, -5.5, 4.5] },
    ],
    back: () => [floor(-46, 40)],
  },
  'step-down': {
    poses: [
      { hip: [-4, 61.4], t: 3, arm: { a: 10, b: 18 }, leg: [-4, 15], leg2: { a: 18, b: 4 }, toe2: 80 },
      { hip: [-11, 45], t: 26, head: -10, arm: { a: 74, b: 80 }, leg: [-4, 15], leg2: { a: 34, b: 24 }, toe2: 98 },
    ],
    back: () => [line('gear', 2.4, [-22, 0], [-22, 11], [6, 11], [6, 0]), floor(-34, 34)],
  },
  'salto-cajon': {
    poses: [
      { ...STAND, hip: [-2, 49.5], arm: { a: 6, b: 14 }, leg: [-2, 3] },
      { hip: [-14, 32], t: 46, head: -16, arm: { a: -58, b: -40 }, leg: [-2, 3] },
      { hip: [6, 68], t: 24, arm: { a: 120, b: 128 }, leg: [12, 36], toe: 70 },
      { hip: [22, 52], t: 38, head: -12, arm: { a: 62, b: 80 }, leg: [33, 29] },
      { hip: [33, 75.5], arm: { a: 6, b: 14 }, leg: [33, 29] },
    ],
    secs: 6,
    stills: [0.125, 0.375],
    back: () => [taper('gear', [20, 24], 2, [48, 24]), line('gear', 2.4, [19.4, 23], [19.4, 0]), line('gear', 2.4, [48.6, 23], [48.6, 0]), floor(-34, 56)],
  },
  'extension-cadera-banda': {
    poses: [
      { ...STAND, leg: { a: 16, b: 10 }, leg2: [0, 3], arm: [20, 62] },
      { hip: [0, 49.5], t: 8, leg: { a: -34, b: -38 }, leg2: [0, 3], arm: [20, 62] },
    ],
    back: (j) => [line('gear', 2.6, [23, 0], [23, 64], [17, 64]), line('cable', 2.2, [44, 5], j.foot), ring('gear', [45, 5], 2.4, 1.8), floor(-40, 50)],
  },
  'pull-through': {
    poses: [
      { hip: [-13, 45], t: 74, head: -14, leg: [0, 3], arm: [-7, 30] },
      { hip: [0, 49.5], t: -2, leg: [0, 3], arm: [6, 48.5] },
    ],
    back: (j) => [...pulley(-48, 8, j.hand, 84), floor(-54, 34)],
  },
  'curl-femoral-fitball': {
    poses: [
      { hip: [-1.5, 13], t: -104, head: 14, arm: [1.4, 3.4], leg: [43, 24], toe: 160 },
      { hip: [-4, 19.5], t: -118, head: 28, arm: [1.4, 3.4], leg: [21, 24], toe: 140 },
    ],
    back: (j) => {
      const c: P = [j.foot[0] + 1, 10.6];
      return [floor(-50, 58), dot('gear', c, 11), line('floor', 1.6, ...[-60, -30, 0, 30, 60].map((d) => polar(polar(c, 200 - j.foot[0] * 5, 11), 20 - j.foot[0] * 5 + d * 0.6, 9)))];
    },
  },
  'curl-nordico': {
    poses: [
      { hip: [0, 4.4, 2, 24], t: 2, arm: { a: 38, b: 128 }, leg: [-23, 4, 0, 4.4] },
      { hip: [0, 4.4, 60, 24], t: 62, head: -12, arm: { a: 44, b: 112 }, leg: [-23, 4, 0, 4.4] },
    ],
    back: () => [line('gear', 2.4, [-32, 0], [-32, 11], [-20, 11]), floor(-40, 62)],
    front: () => [pad([-20, 9.4], [-18, 9.4], 2.8)],
  },
  'peso-muerto-unilateral-kettlebell': {
    poses: [
      { ...STAND, leg: [0, 3], leg2: { a: -4, b: -14 }, arm: [4, 47.5] },
      { hip: [-9, 47.5], t: 80, head: -14, leg: [0, 3], leg2: { a: -86, b: -88 }, arm: [12, 22] },
    ],
    hotSide: 1,
    back: () => [floor(-34, 36)],
    front: (j) => kettlebell(j.hand),
  },
  'plancha-copenhague': {
    poses: [
      { hip: [6, 13], t: -76, head: -4, arm: [-12, 3, -21.5, 3.6], arm2: { a: 84, b: 88 }, leg: [51, 24], leg2: [50, 5], toe: 96, toe2: 96 },
      { hip: [4.8, 23], t: -96, head: 6, arm: [-13, 3, -22.5, 3.6], arm2: { a: 84, b: 88 }, leg: [51, 24], leg2: [50, 14], toe: 96, toe2: 96 },
    ],
    back: () => [...bench(38, 66, 20.5), floor(-46, 70)],
  },
  'pasos-monstruo': {
    view: 'front',
    poses: [
      { hip: [-9, 42], arm: [6, 60, 14, 57], arm2: [-22, 60, -30, 57], leg: [1, 3], leg2: [-19, 3] },
      { hip: [0, 41], arm: [14, 59, 22, 56], arm2: [-14, 59, -22, 56], leg: [22, 3], leg2: [-19, 3] },
      { hip: [11, 42], arm: [26, 60, 34, 57], arm2: [-2, 60, -10, 57], leg: [22, 3], leg2: [1, 3] },
    ],
    secs: 4,
    stills: [0, 0.25],
    back: wide,
    front: (j) => [line('cable', 2.6, [j.foot[0] + 2.6, 10], [j.foot2[0] - 2.6, 10])],
  },
  'abduccion-polea': {
    view: 'front',
    hotSide: 1,
    poses: [
      { hip: [0, 49.5], arm: [12, 52, 24, 64], arm2: [-36, 66, -26, 74], leg: { a: -6, b: -8 }, leg2: [-5, 3] },
      { hip: [0, 49.5], t: -4, arm: [10, 52, 22, 64], arm2: [-36, 66, -26, 74], leg: { a: 40, b: 40 }, leg2: [-5, 3] },
    ],
    back: () => [floor(-46, 46)],
    front: (j) => pulley(-40, 6, [j.foot[0] - 2, j.foot[1] + 3], 84),
  },
  'aduccion-banda': {
    view: 'front',
    hotSide: 1,
    poses: [
      { hip: [0, 49.5], arm: [12, 52, 24, 64], arm2: [-36, 66, -26, 74], leg: { a: 30, b: 30 }, leg2: [-5, 3] },
      { hip: [0, 49.5], arm: [12, 52, 24, 64], arm2: [-36, 66, -26, 74], leg: { a: -16, b: -20 }, leg2: [-5, 3] },
    ],
    back: () => [line('gear', 2.6, [-38, 0], [-38, 72]), floor(-46, 56)],
    front: (j) => [line('cable', 2.4, [50, 6], [j.foot[0] + 2, j.foot[1] + 3]), ring('gear', [51, 6], 2.4, 1.8)],
  },
  'equilibrio-monopodal': {
    view: 'front',
    hotSide: 2,
    poses: [
      { hip: [0, 49.5], leg: [6, 3, 6, 26], leg2: [-5, 3, -5, 26], arm: { a: 12, b: 10 } },
      { hip: [-2.5, 49.5], t: 1, leg: [9, 21, 10, 40], leg2: [-4, 3, -5.5, 26], arm: { a: 66, b: 74 } },
    ],
    back: ground,
  },
  // ---- Abdomen, lumbar, cuello y trapecio ----
  'rueda-abdominal': {
    poses: [
      { hip: [-20, 4.4, 18, 24], t: 72, head: 10, curve: 2, arm: [16, 7], leg: [-43, 4, -20, 4.4] },
      { hip: [-20, 4.4, 62, 24], t: 84, head: -6, arm: [57, 7], leg: [-43, 4, -20, 4.4] },
    ],
    back: () => [floor(-50, 68)],
    front: (j) => [ring('weight', [j.hand[0], 7], 5.8, 2.4), dot('weight', [j.hand[0], 7], 1.8)],
  },
  'crunch-maquina': {
    poses: [
      { hip: [0, 25], t: -6, arm: [8, 62], leg: [20, 3] },
      { hip: [0, 25], t: 38, curve: 5, head: 14, arm: [34, 45], leg: [20, 3] },
    ],
    back: (j) => [
      ...bench(-12, 12, 18.5),
      line('gear', 2.6, [-10, 18], [-14, 30]),
      line('gear', 2.4, [-14, 34], [j.sh[0] - 9, j.sh[1] + 6], [j.hand[0] + 1, j.hand[1] + 3]),
      ring('gear', [-14, 33], 2.4, 1.8),
      pad([-10, 28], [-11, 38], 2.4),
      floor(-24, 40),
    ],
    front: () => [ring('gear', [23, 10], 2.6, 2)],
  },
  'giros-rusos': {
    view: 'front',
    apart: true,
    poses: [
      { hip: [0, 9], t: -12, arm: [-19, 16, -5, 25], arm2: [-20, 15, -28, 26], leg: [6, 3.5, 21, 13] },
      { hip: [0, 9], t: 12, arm: [20, 15, 28, 26], arm2: [19, 16, 5, 25], leg: [6, 3.5, 21, 13] },
    ],
    back: () => [floor(-34, 34)],
  },
  escaladores: {
    poses: [
      { ...PLANK, arm: [18, 3], leg: [4, 13], leg2: [-50, 4], toe: 30, toe2: 20 },
      { ...PLANK, arm: [18, 3], leg: [-51, 4], leg2: [5, 13], toe: 20, toe2: 30 },
    ],
    secs: 1.6,
    back: () => [floor(-58, 38)],
  },
  'elevacion-piernas-paralelas': {
    poses: [
      { hip: [0, 62], arm: [17, 77, 1.5, 75.5], leg: { a: 3, b: 1 } },
      { hip: [0, 62], arm: [17, 77, 1.5, 75.5], leg: { a: 92, b: 90 }, curve: 2 },
    ],
    back: () => [line('gear', 2.8, [-14, 0], [-14, 96]), pad([-9.6, 64], [-9.6, 90], 2.4), line('gear', 2.6, [-14, 1], [18, 1]), floor(-24, 48)],
    front: () => [line('gear', 2.4, [-14, 71], [18, 71], [18, 78]), pad([-2, 71.4], [12, 71.4], 2)],
  },
  'bird-dog': {
    poses: [
      { ...FOURS, arm: { a: 0, b: 0 }, arm2: [23.5, 3], leg: [-29, 3, -7, 4.5], leg2: { a: 0, b: -88 }, toe2: -76 },
      { ...FOURS, head: -4, arm: { a: 100, b: 98 }, arm2: [23.5, 3], leg: [-29, 3, -7, 4.5], leg2: { a: -92, b: -90 }, toe2: -14 },
    ],
    back: () => [floor(-58, 58)],
  },
  'extension-lumbar-maquina': {
    poses: [
      { hip: [0, 25], t: 42, curve: 3, head: 10, arm: { a: -12, b: 112 }, leg: [21, 4] },
      { hip: [0, 25], t: -16, arm: { a: 42, b: 166 }, leg: [21, 4] },
    ],
    back: (j) => {
      const b = polar(j.sh, 270 - (Math.asin((j.sh[0] - j.hip[0]) / 29) * 180) / PI, 9.4);
      return [
        ...bench(-10, 12, 18.5),
        line('gear', 2.6, [-9, 18], [-9, 27], b),
        pad([b[0] + 1, b[1] + 3], [b[0] - 1, b[1] - 3], 3),
        ring('gear', [-9, 27], 2.4, 1.8),
        line('gear', 2.4, [12, 6], [30, 1]),
        floor(-34, 40),
      ];
    },
  },
  'encogimientos-maquina': {
    view: 'front',
    poses: [
      { hip: [0, 49.5], leg: [9, 3], arm: { a: 10, b: 4 } },
      { hip: [0, 49.5], leg: [9, 3], up: 6.5, arm: { a: 10, b: 4 } },
    ],
    back: (j) => [
      floor(-50, 50),
      ...(
        [
          [j.hand, 1],
          [j.hand2, -1],
        ] as const
      ).flatMap(([h, s]) => [
        line('gear', 2.4, [s * 42, 0], [s * 42, 30]),
        line('gear', 2.6, [s * 42, 30], [s * 34, h[1] - 6], [h[0] + s, h[1]]),
        taper('weight', [s * 36, h[1] - 15], 2.2, [s * 36, h[1] + 3]),
      ]),
    ],
  },
  // De espaldas: así se ve la barra por detrás de las piernas y el trapecio.
  'encogimientos-barra-detras': {
    view: 'front',
    poses: [
      { hip: [0, 49.5], leg: [9, 3], arm: { a: 10, b: 4 } },
      { hip: [0, 49.5], leg: [9, 3], up: 6.5, arm: { a: 10, b: 4 } },
    ],
    back: ground,
    front: (j) => barbell(j.hand[1], 46),
  },
  'extension-cuello-disco': {
    poses: [
      { hip: [-14, 30], t: 90, head: 48, arm: [28, 23], leg: [-58, 24], toe: -60 },
      { hip: [-14, 30], t: 90, head: -14, arm: [26, 41], leg: [-58, 24], toe: -60 },
    ],
    back: () => [...bench(-50, 16, 22.4), floor(-64, 40)],
    front: (j) => neckDisc(j, 1),
  },
  'flexion-cuello-disco': {
    poses: [
      { hip: [14, 30], t: -90, head: -36, arm: [-27, 31], leg: [37, 3] },
      { hip: [14, 30], t: -90, head: 34, arm: [-20, 44], leg: [37, 3] },
    ],
    back: () => [...bench(-16, 24, 22.4), floor(-42, 50)],
    front: (j) => neckDisc(j, -1),
  },
  // ---- Cardio y cuerpo completo ----
  correr: {
    cycle: (p) => gait(p, { ground: 0.36, reach: 12.5, lift: 19, hip: 47.6, bob: 1.6, t: 9, swing: 40, elbow: 88 }),
    secs: 0.9,
    stills: [0.02, 0.36],
    back: (j) => [floor(-40, 40), ...marks(j.p, 80, -40, 40)],
  },
  'caminar-cinta': { cycle: (p) => gait(p, walkOpts), secs: 1.4, stills: [0.02, 0.3], back: (j) => treadmill(j.p) },
  bici: {
    cycle: (p) => riding(p, () => [25, 62]),
    secs: 1.3,
    back: (j) => [...bike(j), ring('gear', [29, 20], 13, 2.6), ...spokes([29, 20], 12, j.p, 2), line('gear', 2.6, [29, 21], [24, 58], [28, 62]), pad([31, 66], [34, 71], 1.8)],
  },
  'air-bike': {
    cycle: (p) => riding(p, (q) => [21 + 6 * sin(TAU * q), 65]),
    secs: 1.5,
    back: (j) => [...bike(j), ring('gear', [31, 23], 17, 2.6), ring('gear', [31, 23], 13, 1), ...spokes([31, 23], 16, j.p, 5), line('gear', 2.4, [18, 15], j.hand2)],
    front: (j) => [line('gear', 2.6, [18, 15], [j.hand[0], j.hand[1] + 2])],
  },
  eliptica: {
    cycle: (p) => {
      const foot = (q: number): P => [13 * cos(TAU * q), 11 + 5 * sin(TAU * q)];
      const [a, b] = [foot(p), foot(p + 0.5)];
      return { hip: [-1, 53], t: 5, leg: a, leg2: b, toe: 76 - 12 * sin(TAU * p), toe2: 76 + 12 * sin(TAU * p), arm: [22 - 6 * cos(TAU * p), 72], arm2: [23 + 6 * cos(TAU * p), 72] };
    },
    secs: 1.7,
    back: (j) => [
      floor(-54, 40),
      line('gear', 2.6, [-52, 1], [36, 1]),
      line('gear', 2.8, [27, 1], [27, 62]),
      pad([27, 64], [31, 69], 2),
      ring('gear', [-38, 15], 12, 2.6),
      ...spokes([-38, 15], 11, -j.p, 2),
      ...[j.foot2, j.foot].map((q, i) => line('gear', 2.6, [q[0] + 7, q[1] - 3.4], [q[0] - 6, q[1] - 3.4], polar([-38, 15], (i ? 90 : 270) - j.p * 360, 5.5))),
      line('gear', 2.4, [27, 40], j.hand2),
      line('gear', 2.4, [27, 40], [54 - j.hand2[0] - 2, 9], [j.foot2[0] + 7, j.foot2[1] - 3.4]),
    ],
    front: (j) => [line('gear', 2.6, [j.foot[0] + 7, j.foot[1] - 3.4], [54 - j.hand[0] - 2, 9], [27, 40], [j.hand[0], j.hand[1] + 2])],
  },
  escaladora: {
    cycle: (p) => {
      const step = (q: number) => {
        const k = ((q % 1) + 1) % 1;
        if (k < 0.55) return { x: 13 - 25 * (k / 0.55), y: 23.5 - 16 * (k / 0.55), toe: 84 };
        const s = (k - 0.55) / 0.45;
        return { x: -12 + 25 * s * s * (3 - 2 * s), y: 7.5 + 16 * s + 7 * sin(PI * s), toe: 60 + 24 * s };
      };
      const [a, b] = [step(p), step(p + 0.5)];
      return { hip: [-3, 52.4 + 0.8 * cos(2 * TAU * p)], t: 12, leg: [a.x, a.y], leg2: [b.x, b.y], toe: a.toe, toe2: b.toe, arm: [24, 63], arm2: [25, 64] };
    },
    secs: 1.8,
    stills: [0, 0.5],
    back: (j) => [...stairs(j.p), line('gear', 2.6, [40, 0], [40, 76]), line('gear', 2.4, [40, 63], [22, 61], [20, 38]), pad([39, 79], [44, 85], 2), line('gear', 2.6, [-20, 0], [44, 0])],
  },
  'remo-ergometro': {
    poses: [
      { hip: [9, 23], t: 24, head: -6, leg: [31, 17], toe: 128, arm: [49, 38] },
      { hip: [-12.5, 23], t: 10, leg: [31, 17], toe: 128, arm: [23, 41] },
      { hip: [-13.5, 23], t: -20, leg: [31, 17], toe: 128, arm: [-4, 39] },
    ],
    secs: 3,
    back: (j) => [
      floor(-40, 66),
      line('gear', 2.6, [-36, 0], [-34, 12], [36, 10], [56, 14]),
      line('gear', 2.6, [54, 14], [54, 0]),
      ring('gear', [56, 22], 11, 2.6),
      ...spokes([56, 22], 10, j.hand[0] / 40, 3),
      line('gear', 2.6, [31, 10], [37, 21]),
      taper('gear', [j.hip[0] - 5, 14.6], 1.8, [j.hip[0] + 4, 14.6]),
      line('cable', 1.2, [53, 31], j.hand),
      line('weight', 2.2, polar(j.hand, 0, 3), polar(j.hand, 180, 3)),
    ],
  },
  comba: {
    view: 'front',
    cycle: (p) => {
      const y = 7 * Math.max(0, cos(TAU * p)) ** 0.8;
      const w = 1.5 * sin(TAU * p);
      return { hip: [0, 48.5 + y], leg: [6, 3 + y], arm: [25 + w, 54 + y, 18, 64 + y] };
    },
    secs: 0.8,
    stills: [0, 0.5],
    back: ground,
    front: (j) => {
      const [x, y] = j.hand;
      const c = y - 74 * cos(TAU * j.p);
      const pts = Array.from({ length: 17 }, (_, i): P => {
        const k = i / 16;
        const m = 3 * k * (1 - k);
        return [x * (1 - 2 * k) + m * (1 - 2 * k) * 16, y + m * (c - y)];
      });
      return [line('cable', 1.6, ...pts)];
    },
  },
  burpees: {
    poses: [
      { ...STAND, arm: [3, 47.5] },
      { hip: [-13, 22], t: 62, leg: [0, 3], arm: [18, 4] },
      { ...PLANK, leg: [-51, 4], toe: 30, arm: [18, 3] },
      { hip: [-13, 22], t: 62, leg: [0, 3], arm: [18, 4] },
      { hip: [0, 60], leg: [0, 14], toe: 35, arm: [6, 119] },
    ],
    loop: true,
    secs: 5,
    stills: [0.4, 0.8],
    back: () => [floor(-58, 38)],
  },
  'kettlebell-swing': {
    poses: [
      { hip: [-13, 43], t: 64, head: -14, leg: [0, 3], arm: { a: -42, b: -46 } },
      { hip: [0, 49.5], t: -3, leg: [0, 3], arm: { a: 84, b: 88 } },
    ],
    secs: 2.2,
    back: ground,
    front: (j) => kettlebell(j.hand, (Math.atan2(j.hand[0] - j.elbow[0], j.elbow[1] - j.hand[1]) * 180) / PI),
  },
  clean: {
    poses: [
      { hip: [-12, 27], t: 52, head: -18, leg: [0, 3], arm: [6, 13.5, 8, 29] },
      { hip: [1, 51], t: -4, leg: [0, 6], toe: 50, arm: [7, 58, -3, 68] },
      { hip: [-5, 41], t: 6, leg: [0, 3], arm: [8, 72, 13, 62] },
      { hip: [0, 49.5], leg: [0, 3], arm: [10, 80, 14, 70] },
    ],
    secs: 5,
    stills: [0, 0.5],
    back: ground,
    front: (j) => plate(j.hand),
  },
};

function neckDisc({ head, sh }: Joints, side: 1 | -1): Shape[] {
  // Disco de canto apoyado en la nuca (1) o en la frente (-1).
  const d = Math.hypot(head[0] - sh[0], head[1] - sh[1]);
  const u: P = [(head[0] - sh[0]) / d, (head[1] - sh[1]) / d];
  const n: P = [-u[1] * side, u[0] * side];
  const c: P = [head[0] + u[0] * 1.5 + n[0] * 8, head[1] + u[1] * 1.5 + n[1] * 8];
  return [taper('weight', [c[0] - u[0] * 7, c[1] - u[1] * 7], 1.9, [c[0] + u[0] * 7, c[1] + u[1] * 7])];
}
