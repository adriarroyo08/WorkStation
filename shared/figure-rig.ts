// Figura articulada propia para los ejercicios sin imagen de terceros. De unas pocas coordenadas por postura saca los
// trazos SVG de cualquier instante del movimiento. Unidades: la persona de pie mide unas 97; suelo en y = 0, y hacia arriba.
import type { MuscleGroup } from './types';

export type P = readonly [number, number];
type FK = { a: number; b: number; s?: number; u?: number };
/** Extremidad: [x, y] del extremo (codo o rodilla se calculan), [x, y, codoX, codoY], o ángulos absolutos de cada
 * tramo (0 = abajo, 90 = adelante o hacia fuera, 180 = arriba) con escorzo opcional: u el primer tramo y s el segundo. */
export type Limb = readonly [number, number] | readonly [number, number, number, number] | FK;
export interface Pose {
  /** Cadera: [x, y], o [pivoteX, pivoteY, ángulo, distancia] si gira alrededor de un punto. */
  hip: readonly [number, number] | readonly [number, number, number, number];
  /** Inclinación del tronco en grados: 0 = vertical, positivo = hacia delante. */
  t?: number;
  /** Largo del tronco (menor si está en escorzo). */
  tl?: number;
  curve?: number;
  head?: number;
  /** Subida de hombros. */
  up?: number;
  /** Lado cercano (de perfil) o derecho de la pantalla (de frente). El 2 es el otro; si falta, acompaña al primero. */
  arm: Limb;
  arm2?: Limb;
  leg: Limb;
  leg2?: Limb;
  toe?: number;
  toe2?: number;
  /** Ángulo de la mano y de los dedos, solo donde se mueve la muñeca. */
  wrist?: number;
  fingers?: number;
}
/** `full` es el cuerpo entero en color de acento, para los ejercicios de cuerpo completo. */
export type Tone = 'far' | 'near' | 'full' | 'hot' | 'gear' | 'weight' | 'cable' | 'floor';
export interface Shape {
  tone: Tone;
  d: string;
  /** Grosor del trazo; sin él, la forma va rellena. */
  w?: number;
  box: readonly [number, number, number, number];
}
export interface Joints {
  hip: P;
  sh: P;
  head: P;
  hand: P;
  hand2: P;
  elbow: P;
  elbow2: P;
  knee: P;
  knee2: P;
  foot: P;
  foot2: P;
  grip: P;
  /** Momento del ciclo, de 0 a 1. */
  p: number;
}
export interface Figure {
  view?: 'front';
  /** Posturas entre las que va y vuelve. */
  poses?: readonly Pose[];
  /** Con posturas: al acabar sigue por la primera en vez de volver atrás. */
  loop?: boolean;
  /** Movimiento continuo (pedalear, correr): postura en cada momento del ciclo. */
  cycle?: (p: number) => Pose;
  /** Duración del ciclo en segundos. */
  secs?: number;
  /** Momentos que se enseñan como inicio y final. */
  stills?: readonly [number, number];
  /** Material detrás del cuerpo y delante. */
  back?: (j: Joints) => Shape[];
  front?: (j: Joints) => Shape[];
  /** Brazos tapados por el tronco (figura de espaldas). */
  armsBehind?: boolean;
  /** De frente, piernas separadas del tronco por su contorno: al estar sentado, los muslos quedan delante. */
  apart?: boolean;
  /** Lado en el que se marca el músculo, si solo trabaja uno. */
  hotSide?: 1 | 2;
}

export const ARM = [16, 15.5] as const;
export const LEG = [24, 23] as const;
const TORSO = 29;
const NECK = 12.5;
const rad = (deg: number) => (deg * Math.PI) / 180;
const f = (n: number) => String(Math.round(n * 10) / 10);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const at = (a: P, b: P, k: number, off = 0): P => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy) || 1;
  return [a[0] + dx * k - (dy / d) * off, a[1] + dy * k + (dx / d) * off];
};
/** Punto a distancia `d` de `a` en la dirección `deg` (0 = abajo, 90 = adelante, 180 = arriba). */
export const polar = (a: P, deg: number, d: number): P => [a[0] + Math.sin(rad(deg)) * d, a[1] - Math.cos(rad(deg)) * d];

// ---- Trazos ----
const box = (pts: readonly P[], r: number) =>
  [Math.min(...pts.map((p) => p[0])) - r, Math.min(...pts.map((p) => -p[1])) - r, Math.max(...pts.map((p) => p[0])) + r, Math.max(...pts.map((p) => -p[1])) + r] as const;
const circleD = ([x, y]: P, r: number) => `M${f(x - r)} ${f(-y)}a${f(r)} ${f(r)} 0 1 1 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 1 ${f(-2 * r)} 0Z`;
/** Cápsula de `a` a `b` con radio distinto en cada punta. */
const taperD = (a: P, ra: number, b: P, rb: number) => {
  const dx = b[0] - a[0];
  const dy = -(b[1] - a[1]);
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(ra - rb) + 0.1) return ra > rb ? circleD(a, ra) : circleD(b, rb);
  const th = Math.atan2(dy, dx);
  const ph = Math.acos((ra - rb) / d);
  const pt = (c: P, r: number, ang: number) => `${f(c[0] + r * Math.cos(ang))} ${f(-c[1] + r * Math.sin(ang))}`;
  return `M${pt(a, ra, th + ph)}A${f(ra)} ${f(ra)} 0 ${ra > rb ? 1 : 0} 1 ${pt(a, ra, th - ph)}L${pt(b, rb, th - ph)}A${f(rb)} ${f(rb)} 0 ${rb > ra ? 1 : 0} 1 ${pt(b, rb, th + ph)}Z`;
};
export const taper = (tone: Tone, a: P, ra: number, b: P, rb = ra): Shape => ({ tone, d: taperD(a, ra, b, rb), box: box([a, b], Math.max(ra, rb)) });
export const dot = (tone: Tone, c: P, r: number): Shape => ({ tone, d: circleD(c, r), box: box([c], r) });
export const ring = (tone: Tone, c: P, r: number, w = 2): Shape => ({ tone, w, d: circleD(c, r), box: box([c], r + w / 2) });
export const line = (tone: Tone, w: number, ...pts: P[]): Shape => ({ tone, w, d: `M${pts.map(([x, y]) => `${f(x)} ${f(-y)}`).join('L')}`, box: box(pts, w / 2) });
const join = (tone: Tone, ...s: Shape[]): Shape => ({
  tone,
  d: s.map((x) => x.d).join(''),
  box: [Math.min(...s.map((x) => x.box[0])), Math.min(...s.map((x) => x.box[1])), Math.max(...s.map((x) => x.box[2])), Math.max(...s.map((x) => x.box[3]))],
});

// ---- Material ----
export const floor = (x0 = -34, x1 = 34): Shape => line('floor', 1.4, [x0, -0.7], [x1, -0.7]);
/** Disco de barra visto de perfil: hueco, para no tapar el cuerpo. */
export const plate = (c: P, r = 12.5): Shape[] => [ring('weight', c, r - 1.2, 2.4), dot('weight', c, 2.4)];
/** Barra vista de frente, centrada entre las manos. */
export const barbell = (y: number, half = 46, r = 12.5): Shape[] => [
  line('weight', 1.8, [-half, y], [half, y]),
  ...[-1, 1].map((s) => taper('weight', [s * (half - 6), y - r + 2], 2, [s * (half - 6), y + r - 2])),
];
export const dumbbell = (c: P, deg = 90, r = 3.6, half = 5.5): Shape[] => {
  const a = polar(c, deg, half);
  const b = polar(c, deg + 180, half);
  const side = (p: P) => taper('weight', polar(p, deg + 90, r - 1.4), 1.8, polar(p, deg - 90, r - 1.4));
  return [line('weight', 1.8, a, b), side(a), side(b)];
};
export const kettlebell = (hand: P, deg = 0): Shape[] => [ring('weight', polar(hand, deg, 2.4), 3, 1.8), dot('weight', polar(hand, deg, 9), 5.4)];
/** Banco: asiento de x0 a x1 a la altura `y` (cara de arriba) con sus patas. */
export const bench = (x0: number, x1: number, y: number): Shape[] => [
  line('gear', 2, [x0 + 4, y - 3], [x0 + 4, 0]),
  line('gear', 2, [x1 - 4, y - 3], [x1 - 4, 0]),
  taper('gear', [x0 + 1.8, y - 1.8], 1.8, [x1 - 1.8, y - 1.8]),
];
export const pad = (a: P, b: P, r = 2.2) => taper('gear', a, r, b);
/** Columna de poleas en `x` con la polea a la altura `y`, y su cable hasta `to`. */
export const pulley = (x: number, y: number, to: P, top = 100): Shape[] => [line('gear', 2.4, [x, 0], [x, top]), ring('gear', [x, y], 2.6, 1.8), line('cable', 1.1, [x, y], to)];

// ---- Cinemática ----
type Solved = { mid: P; end: P; low: number };
const solve = (root: P, l: Limb, len: readonly [number, number], bend: number, side = 1): Solved => {
  if (!Array.isArray(l)) {
    const { a, b, s = 1, u = 1 } = l as FK;
    const mid = polar(root, a * side, len[0] * u);
    return { mid, end: polar(mid, b * side, len[1] * s), low: b };
  }
  const v = l as number[];
  let end: P = [v[0], v[1]];
  let mid: P;
  if (v.length === 4) mid = [v[2], v[3]];
  else {
    const dx = end[0] - root[0];
    const dy = end[1] - root[1];
    const raw = Math.hypot(dx, dy) || 0.01;
    const d = Math.min(raw, len[0] + len[1] - 0.01);
    end = [root[0] + (dx / raw) * d, root[1] + (dy / raw) * d];
    const k = (len[0] ** 2 - len[1] ** 2 + d * d) / (2 * d);
    mid = at(root, end, k / d, bend * Math.sqrt(Math.max(0, len[0] ** 2 - k * k)));
  }
  return { mid, end, low: (Math.atan2(end[0] - mid[0], mid[1] - end[1]) * 180) / Math.PI };
};
const mirror = (l: Limb): Limb => (Array.isArray(l) ? (l.map((n, i) => (i % 2 ? n : -n)) as unknown as Limb) : l);
const shift = (l: Limb): Limb => (Array.isArray(l) ? (l.map((n, i) => n + (i % 2 ? 0.8 : 2.4)) as unknown as Limb) : l);

const lerpLimb = (a: Limb, b: Limb, k: number): Limb => {
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((n, i) => mix(n, b[i], k)) as unknown as Limb;
  if (Array.isArray(a) || Array.isArray(b)) throw new Error('Dos posturas seguidas deben definir cada extremidad de la misma forma');
  const [x, y] = [a as FK, b as FK];
  return { a: mix(x.a, y.a, k), b: mix(x.b, y.b, k), s: mix(x.s ?? 1, y.s ?? 1, k), u: mix(x.u ?? 1, y.u ?? 1, k) };
};
const lerpPose = (a: Pose, b: Pose, k: number): Pose => {
  const n = (key: 't' | 'curve' | 'head' | 'up' | 'wrist' | 'fingers' | 'tl' | 'toe' | 'toe2', def = 0) => mix(a[key] ?? def, b[key] ?? def, k);
  const opt = (key: 'toe' | 'toe2' | 'wrist' | 'fingers') => (a[key] === undefined && b[key] === undefined ? undefined : n(key, a[key] ?? b[key]));
  return {
    hip: a.hip.map((v, i) => mix(v, b.hip[i] as number, k)) as unknown as P,
    t: n('t'),
    tl: n('tl', TORSO),
    curve: n('curve'),
    head: n('head'),
    up: n('up'),
    arm: lerpLimb(a.arm, b.arm, k),
    arm2: a.arm2 && b.arm2 && lerpLimb(a.arm2, b.arm2, k),
    leg: lerpLimb(a.leg, b.leg, k),
    leg2: a.leg2 && b.leg2 && lerpLimb(a.leg2, b.leg2, k),
    toe: opt('toe'),
    toe2: opt('toe2'),
    wrist: opt('wrist'),
    fingers: opt('fingers'),
  };
};

const HOLD = 0.18; // parte de cada tramo que se queda quieta en la postura
/** Postura en el momento `p` (0–1) del ciclo: va suave de una a otra, con una pausa en cada una. */
export function poseAt(fig: Figure, p: number): Pose {
  if (fig.cycle) return fig.cycle(p);
  const poses = fig.poses!;
  const seq = fig.loop ? poses : [...poses, ...poses.slice(1, -1).reverse()];
  const x = (p % 1) * seq.length;
  const i = Math.floor(x);
  const k = Math.min(1, Math.max(0, (x - i - HOLD / 2) / (1 - HOLD)));
  return lerpPose(seq[i], seq[(i + 1) % seq.length], k * k * (3 - 2 * k));
}
/** Momentos de inicio y final del gesto. */
export const stillsOf = (fig: Figure): readonly [number, number] => fig.stills ?? (fig.poses && !fig.loop ? [0, (fig.poses.length - 1) / (2 * fig.poses.length - 2)] : [0, 0.5]);
export const secondsOf = (fig: Figure) => fig.secs ?? (fig.poses?.length ?? 2) * 1.5;

function solvePose(fig: Figure, pose: Pose, p: number) {
  const front = fig.view === 'front';
  const h = pose.hip;
  const hip: P = h.length === 4 ? polar([h[0], h[1]], 180 - h[2], h[3]) : [h[0], h[1]];
  const t = pose.t ?? 0;
  const tl = pose.tl ?? TORSO;
  const top = polar(hip, 180 - t, tl);
  const sh = polar(top, 180 - t, pose.up ?? 0);
  const head = polar(top, 180 - t - (pose.head ?? 0), NECK);
  const across = (c: P, d: number): P => polar(c, 90 - t, d);
  const roots = front
    ? { a1: across(sh, 11.5), a2: across(sh, -11.5), l1: across(hip, 5), l2: across(hip, -5) }
    : { a1: sh, a2: [sh[0] + 1.5, sh[1] + 0.5] as P, l1: hip, l2: [hip[0] + 1.5, hip[1] + 0.3] as P };
  const other = front ? mirror : shift;
  const arm = solve(roots.a1, pose.arm, ARM, front ? 1 : -1);
  const arm2 = solve(roots.a2, pose.arm2 ?? other(pose.arm), ARM, -1, front ? -1 : 1);
  const leg = solve(roots.l1, pose.leg, LEG, 1);
  const leg2 = solve(roots.l2, pose.leg2 ?? other(pose.leg), LEG, front ? -1 : 1, front ? -1 : 1);
  let grip = arm.end;
  if (pose.wrist !== undefined) grip = polar(grip, pose.wrist, 5);
  if (pose.fingers !== undefined) grip = polar(grip, pose.fingers, 4);
  const j: Joints = { hip, sh, head, hand: arm.end, hand2: arm2.end, elbow: arm.mid, elbow2: arm2.mid, knee: leg.mid, knee2: leg2.mid, foot: leg.end, foot2: leg2.end, grip, p };
  return { j, roots, arm, arm2, leg, leg2, top, front, pose };
}
type Rig = ReturnType<typeof solvePose>;

const armShape = (tone: Tone, root: P, s: Solved, pose?: Pose): Shape => {
  const parts = [taper(tone, root, 4.3, s.mid, 3), taper(tone, s.mid, 3.1, s.end, 2.1), dot(tone, s.end, 2.6)];
  if (pose?.wrist !== undefined) {
    const palm = polar(s.end, pose.wrist, 5);
    parts.push(taper(tone, s.end, 2.2, palm, 2.1));
    if (pose.fingers !== undefined) parts.push(taper(tone, palm, 1.7, polar(palm, pose.fingers, 4), 1.4));
  }
  return join(tone, ...parts);
};
const legShape = (tone: Tone, root: P, s: Solved, toe: number | undefined, l: Limb, front: boolean, side = 1): Shape => {
  // Un pie apoyado va plano; en el aire o de rodillas acompaña a la pierna.
  const ang = toe ?? (Array.isArray(l) ? (l.length === 4 ? s.low + 20 : 82) : s.low + 78);
  const tip: P = front ? [s.end[0] + 1.6 * side, s.end[1] - 1.2] : polar(s.end, ang, 7.6);
  return join(tone, taper(tone, root, 6.2, s.mid, 4), taper(tone, s.mid, 4.2, s.end, 2.4), taper(tone, s.end, 2.6, tip, front ? 2.4 : 1.7));
};

/** Zonas que se pintan del color de acento según el músculo principal. */
function hotShapes(fig: Figure, r: Rig, m: MuscleGroup): { body: Shape[]; arm: Shape[] } {
  const { j, roots, arm, arm2, leg, leg2, top, front } = r;
  const seg = (a: P, b: P, k0: number, k1: number, off: number, ra: number, rb = ra) => taper('hot', at(a, b, k0, off), ra, at(a, b, k1, off), rb);
  const out = (body: Shape[], armS: Shape[] = []) => ({ body, arm: armS });
  const sides = <T extends { mid: P; end: P }>(one: T, two: T, r1: P, r2: P) =>
    front
      ? [
          { s: one, r: r1, o: 1 },
          { s: two, r: r2, o: -1 },
        ]
      : [{ s: one, r: r1, o: 1 }];
  let legs = sides(leg, leg2, roots.l1, roots.l2);
  if (fig.hotSide === 2) legs = [{ s: leg2, r: roots.l2, o: -1 }];
  else if (fig.hotSide === 1) legs = legs.slice(0, 1);
  const o = (l: { o: number }) => (front ? l.o : 1);
  const arms = sides(arm, arm2, roots.a1, roots.a2).slice(0, fig.hotSide === 1 ? 1 : 2);
  const torso = (k0: number, k1: number, off: number, ra: number) => seg(j.hip, j.sh, k0, k1, -off, ra);
  const pairT = (k0: number, k1: number, x: number, ra: number) => [torso(k0, k1, x, ra), torso(k0, k1, -x, ra)];
  switch (m) {
    case 'cuadriceps':
      return out(legs.map((l) => seg(l.r, l.s.mid, 0.25, 0.85, front ? 0 : 1.7, 3, 2.1)));
    case 'isquios':
      return out(legs.map((l) => seg(l.r, l.s.mid, 0.28, 0.85, front ? 0 : -1.9, 3, 2)));
    case 'aductores':
      return out(legs.map((l) => seg(l.r, l.s.mid, 0.15, 0.7, front ? -2.2 * o(l) : -2.2, 2.9, 1.7)));
    case 'abductores':
      return out(legs.map((l) => seg(l.r, l.s.mid, -0.02, 0.35, front ? 2.6 * o(l) : 0, 3.2, 2.2)));
    case 'gemelos':
      return out(legs.map((l) => seg(l.s.mid, l.s.end, 0.15, 0.5, front ? 0 : -1.2, 2.8, 1.8)));
    case 'gluteos':
      return out(front ? pairT(-0.02, 0.08, 4.6, 4) : [torso(-0.06, 0.1, -2.6, 4.4)]);
    case 'pecho':
      return out(front ? pairT(0.74, 0.8, 5, 4.4) : [torso(0.68, 0.84, 2.8, 4)]);
    case 'espalda':
      return out(front ? pairT(0.6, 0.86, 3.4, 3.4) : [torso(0.55, 0.88, -3.2, 3.6)]);
    case 'dorsales':
      return out(front ? pairT(0.45, 0.75, 5.5, 3.6) : [torso(0.38, 0.8, -3, 3.8)]);
    case 'lumbar':
      return out([torso(0.12, 0.42, front ? 0 : -3, 3.1)]);
    case 'core':
      return out([torso(0.16, 0.56, front ? 0 : 2.8, front ? 4.4 : 3.2)]);
    case 'trapecio':
      return out(
        front
          ? [at(top, j.head, 0.45)].flatMap((n) => [taper('hot', n, 2.4, at(n, roots.a1, 0.75), 2.6), taper('hot', n, 2.4, at(n, roots.a2, 0.75), 2.6)])
          : [taper('hot', at(j.hip, j.sh, 0.78, 3), 3, at(j.sh, j.head, 0.4, 1.6), 2)],
      );
    case 'cuello':
      return out([taper('hot', at(top, j.head, 0.1), 3.4, at(top, j.head, 0.5), 3)]);
    case 'hombros':
      return out(
        [],
        arms.map((l) => seg(l.r, l.s.mid, 0, 0.22, 0, 4.4, 3.2)),
      );
    case 'biceps':
      return out(
        [],
        arms.map((l) => seg(l.r, l.s.mid, 0.32, 0.8, front ? 0 : 0.9, 2.5, 2.1)),
      );
    case 'triceps':
      return out(
        [],
        arms.map((l) => seg(l.r, l.s.mid, 0.25, 0.8, front ? 0 : -0.9, 2.6, 2.1)),
      );
    case 'antebrazo':
      return out(
        [],
        arms.map((l) => seg(l.s.mid, l.s.end, 0.1, 0.8, 0, 2.5, 1.7)),
      );
    case 'cardio': {
      // Un corazón en el pecho: no hay un músculo principal.
      const [x, y] = at(j.hip, j.sh, 0.74, front ? 0 : -1.4);
      const d = `M${f(x)} ${f(-y + 4.4)}c-8-5.4-4.6-10.4-0.9-9c0.5 0.2 0.8 0.6 0.9 1.1c0.1-0.5 0.4-0.9 0.9-1.1c3.7-1.4 7.1 3.6-0.9 9Z`;
      const heart: Shape = { tone: 'hot', d, box: box([[x, y]], 5) };
      return front ? out([heart]) : out([], [heart]);
    }
    default:
      return out([]);
  }
}

/** Trazos de la figura, de atrás adelante, en el momento `p` del ciclo. */
export function drawFigure(fig: Figure, muscle: MuscleGroup, p: number): Shape[] {
  const r = solvePose(fig, poseAt(fig, p), p);
  const { j, roots, arm, arm2, leg, leg2, top, front, pose } = r;
  // Cuando trabaja el cuerpo entero, se tiñe el cuerpo entero.
  const near: Tone = muscle === 'cuerpo_completo' ? 'full' : 'near';
  const mid = at(j.hip, top, 0.5, pose.curve ?? 0);
  const torso = front
    ? join(
        near,
        ...[1, -1].map((s) => taper(near, at(j.hip, j.sh, 0.98, s * 7.6), 5, at(j.hip, j.sh, 0.02, s * 3.8), 5.2)),
        taper(near, at(j.hip, j.sh, 0.98, 7.6), 5, at(j.hip, j.sh, 0.98, -7.6)),
        taper(near, at(j.hip, j.sh, 0.75), 7, j.hip, 6.4),
      )
    : join(near, taper(near, j.sh, 6.6, mid, 6.4), taper(near, mid, 6.4, j.hip, 7));
  const head = join(near, taper(near, top, 3.4, j.head, 3), taper(near, at(top, j.head, 0.95), 5.6, at(top, j.head, 1.15), 5.8));
  const legs = [
    legShape(front ? near : 'far', roots.l2, leg2, pose.toe2 ?? (pose.leg2 ? undefined : pose.toe), pose.leg2 ?? pose.leg, front, -1),
    legShape(near, roots.l1, leg, pose.toe, pose.leg, front),
  ];
  const arms = [armShape(front ? near : 'far', roots.a2, arm2, front ? undefined : pose), armShape(near, roots.a1, arm, pose)];
  const hot = hotShapes(fig, r, muscle);
  const back = fig.back?.(j) ?? [];
  const over = fig.front?.(j) ?? [];
  if (front) {
    const body = fig.apart ? [torso, ...hot.body, head, ...legs] : [join(near, torso, ...legs), head, ...hot.body];
    return fig.armsBehind ? [...back, ...arms, ...hot.arm, ...body, ...over] : [...back, ...body, ...arms, ...hot.arm, ...over];
  }
  return [...back, arms[0], legs[0], ...(fig.hotSide === 2 ? hot.body : []), head, torso, legs[1], ...(fig.hotSide === 2 ? [] : hot.body), ...over, arms[1], ...hot.arm];
}

/** Encuadre «x y ancho alto» que contiene los momentos `ps`, con la proporción pedida (ancho / alto). */
export function frameOf(fig: Figure, muscle: MuscleGroup, ps: readonly number[], ratio: number): string {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of ps)
    for (const s of drawFigure(fig, muscle, p)) {
      x0 = Math.min(x0, s.box[0]);
      y0 = Math.min(y0, s.box[1]);
      x1 = Math.max(x1, s.box[2]);
      y1 = Math.max(y1, s.box[3]);
    }
  const m = 5;
  const w = Math.max(x1 - x0 + 2 * m, (y1 - y0 + 2 * m) * ratio, 66);
  const h = w / ratio;
  return [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h].map(f).join(' ');
}

/** Lo que les falta a los pies (y en inicio y final también a las manos) para llegar a donde dice la postura. */
export function reachGap(fig: Figure, p: number): number {
  const pose = poseAt(fig, p);
  const { j } = solvePose(fig, pose, p);
  const gap = (l: Limb | undefined, end: P) => (Array.isArray(l) ? Math.hypot((l[0] as number) - end[0], (l[1] as number) - end[1]) : 0);
  const hands = stillsOf(fig).includes(p) ? Math.max(gap(pose.arm, j.hand), gap(pose.arm2, j.hand2)) : 0;
  return Math.max(hands, gap(pose.leg, j.foot), gap(pose.leg2, j.foot2));
}
