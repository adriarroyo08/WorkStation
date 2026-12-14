import { describe, expect, it } from 'vitest';
import { emptyData, normalizeData, repeatWorkout, routineFromWorkout } from './data';
import { CHANGELOG, unseenReleases } from './changelog';
import { DEFAULT_EXERCISES } from './exercises';
import { HEVY_EXERCISES, importHevyCsv, parseCsv } from './hevy';
import { period, periodReport, weekStreak } from './reports';
import { estimate1RM, prEvents, repRecords, muscleSets } from './stats';
import { instantiateProgram, PROGRAM_PICKER_SUMMARY, PROGRAMS } from './templates';
import { platesFor, warmupSets } from './tools';
import type { Workout, WorkstationData } from './types';

const w = (id: string, date: string, exerciseId: string, sets: [number, number][]): Workout => ({
  id,
  name: id,
  startedAt: date,
  endedAt: new Date(Date.parse(date) + 3600e3).toISOString(),
  exercises: [{ exerciseId, sets: sets.map(([weight, reps]) => ({ type: 'normal', weight, reps, done: true })) }],
});

const withWorkouts = (...ws: Workout[]): WorkstationData => ({ ...emptyData(), workouts: ws });

describe('stats', () => {
  it('Epley', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(80, 8)).toBe(101.3);
  });
  it('detecta récords sin contar la primera sesión', () => {
    const d = withWorkouts(
      w('a', '2026-10-01T10:00:00Z', 'press-banca', [[80, 8]]),
      w('b', '2026-10-05T10:00:00Z', 'press-banca', [[85, 8]]),
      w('c', '2026-10-08T10:00:00Z', 'press-banca', [[70, 5]]),
    );
    const ev = prEvents(d);
    expect(ev.every((e) => e.workoutId === 'b')).toBe(true);
    expect(ev.find((e) => e.kind === 'weight')).toMatchObject({ value: 85, previous: 80 });
  });
  it('récords por número de reps', () => {
    const d = withWorkouts(
      w('a', '2026-10-01T10:00:00Z', 'sentadilla', [
        [100, 5],
        [110, 3],
      ]),
      w('b', '2026-10-02T10:00:00Z', 'sentadilla', [[105, 5]]),
    );
    expect(repRecords(d, 'sentadilla')).toEqual([
      { reps: 3, weight: 110, date: '2026-10-01T10:00:00Z' },
      { reps: 5, weight: 105, date: '2026-10-02T10:00:00Z' },
    ]);
  });
  it('series por músculo con secundarios a 0,5', () => {
    const d = withWorkouts(
      w('a', '2026-10-01T10:00:00Z', 'press-banca', [
        [80, 8],
        [80, 8],
      ]),
    );
    expect(muscleSets(d, d.workouts)).toMatchObject({ pecho: 2, triceps: 1, hombros: 1 });
  });
});

describe('informes', () => {
  const now = new Date('2026-10-15T12:00:00'); // jueves
  it('semana empieza en lunes', () => {
    const p = period('week', 0, true, now);
    expect(p.start.getDay()).toBe(1);
    expect(p.start.getDate()).toBe(12);
  });
  it('mes y comparación con el anterior', () => {
    const d = withWorkouts(w('sep', '2026-09-10T10:00:00Z', 'press-banca', [[80, 8]]), w('oct', '2026-10-10T10:00:00Z', 'press-banca', [[90, 8]]));
    const r = periodReport(d, period('month', 0, true, now));
    expect(r.totals.workouts).toBe(1);
    expect(r.previous.workouts).toBe(1);
    expect(r.prs.length).toBeGreaterThan(0);
    expect(r.byDay).toHaveLength(31);
  });
  it('racha semanal', () => {
    const d = withWorkouts(w('1', '2026-10-01T10:00:00', 'crunch', [[0, 10]]), w('2', '2026-10-07T10:00:00', 'crunch', [[0, 10]]));
    expect(weekStreak(d, true, now)).toBe(2);
  });
});

describe('calculadoras', () => {
  it('discos por lado', () => {
    expect(platesFor(100, 20).perSide).toEqual([25, 15]);
    expect(platesFor(61, 20)).toMatchObject({ perSide: [20], remainder: 1 });
  });
  it('calentamiento', () => {
    expect(warmupSets(100, 20)).toEqual([
      { weight: 20, reps: 10 },
      { weight: 40, reps: 10 },
      { weight: 60, reps: 5 },
      { weight: 80, reps: 3 },
    ]);
  });
});

describe('datos', () => {
  it('migra datos antiguos y refresca la biblioteca base', () => {
    const old = {
      version: 1,
      exercises: [{ id: 'press-banca', name: 'viejo', muscle: 'pecho', equipment: 'barra', kind: 'weight_reps', stickyNote: 'agarre medio' }],
      routines: [],
      workouts: [],
      measurements: [],
    };
    const d = normalizeData(old);
    const pb = d.exercises.find((e) => e.id === 'press-banca')!;
    expect(pb.name).toBe('Press de banca (barra)');
    expect(pb.media).toBeTruthy();
    expect(pb.stickyNote).toBe('agarre medio');
    expect(d.folders).toEqual([]);
    expect(d.settings.defaultRestSec).toBe(90);
  });
  it('plantillas usan ejercicios existentes', () => {
    const ids = new Set(DEFAULT_EXERCISES.map((e) => e.id));
    for (const p of PROGRAMS) for (const r of instantiateProgram(p).routines) for (const e of r.exercises) expect(ids.has(e.exerciseId), `${p.id}: ${e.exerciseId}`).toBe(true);
  });
  it('siglas y anglicismos de programas tienen equivalente en castellano sin renombrar datos guardados', () => {
    expect(PROGRAM_PICKER_SUMMARY).toMatch(/cuerpo completo.*full body/i);
    expect(PROGRAM_PICKER_SUMMARY).toMatch(/5×5.*5 series de 5/i);
    expect(PROGRAM_PICKER_SUMMARY).toMatch(/empuje,\s*tirón y pierna.*PPL/i);

    const byId = new Map(PROGRAMS.map((p) => [p.id, p]));
    expect(byId.get('fullbody-3')?.subtitle).toMatch(/todo el cuerpo.*full body/i);
    expect(byId.get('stronglifts-5x5')?.subtitle).toMatch(/5 series de 5 repeticiones/i);
    expect(byId.get('stronglifts-5x5')?.description).toMatch(/5 series de 5 repeticiones/i);
    expect(byId.get('ppl-6')?.name).toContain('Empuje / Tirón / Pierna (PPL)');
    expect(byId.get('arnold-split')?.subtitle).toMatch(/división|dividida/i);

    // Los nombres guardados de carpetas y rutinas no cambian.
    expect(instantiateProgram(byId.get('fullbody-3')!).folder.name).toBe('Cuerpo completo 3 días');
    expect(instantiateProgram(byId.get('stronglifts-5x5')!).folder.name).toBe('Fuerza 5×5');
    expect(instantiateProgram(byId.get('stronglifts-5x5')!).routines.map((r) => r.name)).toEqual(['5×5 A', '5×5 B']);
    expect(instantiateProgram(byId.get('arnold-split')!).folder.name).toBe('Arnold split');
  });
  it('guardar como rutina y repetir', () => {
    const src = w('a', '2026-10-01T10:00:00Z', 'press-banca', [[80, 8]]);
    expect(routineFromWorkout(src).exercises[0].sets[0]).toMatchObject({ weight: 80, reps: 8 });
    expect(repeatWorkout(src).exercises[0].sets[0].done).toBe(false);
  });
  it('CSV de Hevy', () => {
    const csv =
      '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"\n"Push","10 Oct 2026, 18:00","10 Oct 2026, 19:05","","Press de banca (barra)","","",0,"warmup",40,10,"","",""\n"Push","10 Oct 2026, 18:00","10 Oct 2026, 19:05","","Press de banca (barra)","","",1,"normal",80,8,"","",8';
    expect(parseCsv(csv)).toHaveLength(2);
    const d = emptyData();
    expect(importHevyCsv(d, csv)).toEqual({ workouts: 1, routines: 1 });
    expect(d.workouts[0].exercises[0].sets.map((s) => s.type)).toEqual(['warmup', 'normal']);
  });
  it('CSV de Hevy: rutinas desde el último entreno de cada una, sin duplicar ni pisar las tuyas', () => {
    const h = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"\n';
    const row = (t: string, date: string, ex: string, kg: number) => `"${t}","${date}","","","${ex}","","",0,"normal",${kg},8,"","",""\n`;
    const csv =
      h +
      row('Push', '10 Oct 2026, 18:00', 'Press de banca (barra)', 80) +
      row('Push', '17 Oct 2026, 18:00', 'Press de banca (barra)', 85) +
      row('Push', '17 Oct 2026, 18:00', 'Fondos', 0) +
      row('Pierna', '12 Oct 2026, 18:00', 'Sentadilla (barra)', 100);
    const d = emptyData();
    d.routines.push({ id: 'mia', name: 'pierna', exercises: [] });
    expect(importHevyCsv(d, csv)).toEqual({ workouts: 3, routines: 1 });
    const push = d.routines.find((r) => r.name === 'Push')!;
    expect(push.exercises).toHaveLength(2);
    expect(push.exercises[0].sets[0]).toMatchObject({ weight: 85, reps: 8 });
    expect(d.folders.find((f) => f.id === push.folderId)?.name).toBe('Hevy');
    expect(d.routines.find((r) => r.id === 'mia')!.exercises).toEqual([]);
    expect(importHevyCsv(d, csv).routines).toBe(0);
    expect(d.folders.filter((f) => f.name === 'Hevy')).toHaveLength(1);
  });
  it('CSV de Hevy: enlaza los nombres de Hevy con la biblioteca y reenlaza los ya importados', () => {
    const ids = new Set(emptyData().exercises.map((e) => e.id));
    expect(Object.values(HEVY_EXERCISES).filter((id) => !ids.has(id))).toEqual([]);
    const d = emptyData();
    d.exercises.push({ id: 'custom-plank', name: 'Plank', muscle: 'otro', equipment: 'otro', kind: 'weight_reps', custom: true });
    d.routines.push({ id: 'r', name: 'Core', exercises: [{ exerciseId: 'custom-plank', restSec: 60, sets: [] }] });
    const csv = '"title","start_time","exercise_title","set_type","weight_kg","reps"\n"Push","10 Oct 2026, 18:00","Lat Pulldown (Cable)","normal",50,10\n';
    importHevyCsv(d, csv);
    expect(d.workouts[0].exercises[0].exerciseId).toBe('jalon-pecho');
    expect(d.routines.find((r) => r.id === 'r')!.exercises[0].exerciseId).toBe('plancha');
    expect(d.exercises.some((e) => e.id === 'custom-plank')).toBe(false);
  });
});

describe('serie anterior', () => {
  it('empareja calentamientos con calentamientos', async () => {
    const { alignPrevious } = await import('./stats');
    const prev = [
      { type: 'warmup' as const, weight: 40, reps: 10, done: true },
      { type: 'normal' as const, weight: 80, reps: 8, done: true },
    ];
    const cur = [{ type: 'warmup' as const }, { type: 'warmup' as const }, { type: 'normal' as const }, { type: 'normal' as const }];
    expect(alignPrevious(cur, prev).map((s) => s?.weight)).toEqual([40, undefined, 80, undefined]);
  });
});

describe('novedades', () => {
  it('muestra solo lo posterior a la versión vista', () => {
    expect(unseenReleases(undefined, '1.0.0')).toEqual([]); // primera instalación: sin novedades
    expect(unseenReleases('0.2.0', '1.0.0').map((r) => r.version)).toEqual(['1.0.0']);
    expect(unseenReleases('1.0.0', '1.0.0')).toEqual([]);
    expect(CHANGELOG[0].version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('activación muscular', () => {
  it('la tabla cubre la biblioteca, usa partes conocidas y el principal es el más trabajado', async () => {
    const { ACTIVATION, exerciseActivation, parseActivation } = await import('./muscle-detail');
    const ids = new Set(DEFAULT_EXERCISES.map((e) => e.id));
    expect(Object.keys(ACTIVATION).filter((id) => !ids.has(id))).toEqual([]);
    for (const e of DEFAULT_EXERCISES) {
      expect(ACTIVATION[e.id], e.id).toBeTruthy();
      expect(
        parseActivation(ACTIVATION[e.id]).every((x) => x.pct > 0 && x.pct <= 100),
        e.id,
      ).toBe(true);
      const acts = exerciseActivation(e);
      expect(acts.find((a) => a.group === e.muscle)?.pct, e.id).toBe(acts[0].pct);
    }
  });
  it('agrupa partes y usa el principal/secundarios cuando no hay tabla', async () => {
    const { exerciseActivation } = await import('./muscle-detail');
    const inclinado = exerciseActivation(DEFAULT_EXERCISES.find((e) => e.id === 'press-inclinado')!);
    expect(inclinado[0]).toMatchObject({ group: 'pecho', pct: 100 });
    expect(inclinado[0].parts.map((p) => p.region)).toEqual(['pecho-sup', 'pecho-med', 'pecho-inf']);
    expect(exerciseActivation({ id: 'custom-x', muscle: 'biceps', secondary: ['antebrazo'] })).toMatchObject([
      { group: 'biceps', pct: 100, parts: [] },
      { group: 'antebrazo', pct: 50 },
    ]);
    // Del catálogo, mismo movimiento que uno de la biblioteca: misma tabla.
    expect(exerciseActivation({ id: 'db-x', muscle: 'pecho', media: 'Barbell_Bench_Press_-_Medium_Grip' })[0].parts).toHaveLength(3);
  });
});

describe('músculos de una sesión', () => {
  it('pondera por series y normaliza', async () => {
    const { sessionMuscles } = await import('./muscle-detail');
    const ex = (id: string) => DEFAULT_EXERCISES.find((e) => e.id === id)!;
    const r = sessionMuscles([
      { exercise: ex('sentadilla'), sets: 4 },
      { exercise: ex('curl-femoral'), sets: 2 },
    ]);
    expect(r[0]).toMatchObject({ group: 'cuadriceps', pct: 100 });
    expect(r.find((m) => m.group === 'isquios')!.pct).toBe(Math.round(((0.4 * 4 + 2) / 4) * 100));
  });
});
