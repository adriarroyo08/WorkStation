import { describe, expect, it } from 'vitest';
import { emptyData, normalizeData, workoutFromRoutine } from './data';
import { hevySummary, importHevyCsv } from './hevy';
import type { Routine } from './types';

const routine = (): Routine => ({
  id: 'routine',
  name: 'Fuerza',
  exercises: [
    {
      exerciseId: 'press-banca',
      restSec: 90,
      sets: [
        { type: 'normal', weight: 80, reps: 12, repsMin: 8 },
        { type: 'warmup', weight: 40, reps: 10 },
      ],
    },
  ],
});

describe('rangos de repeticiones en los datos', () => {
  it('conserva rangos en el round-trip y los copia al entrenamiento', () => {
    const data = emptyData();
    data.routines = [routine()];
    data.workouts = [workoutFromRoutine(data.routines[0])];
    expect(data.workouts[0].exercises[0].sets).toEqual(data.routines[0].exercises[0].sets.map((s) => ({ ...s, done: false })));
    expect(normalizeData(JSON.parse(JSON.stringify(data)))).toEqual(data);
    expect(data.version).toBe(1);
  });
  it('descarta rangos inválidos al importar rutinas y entrenamientos sin mutar la entrada', () => {
    const data = emptyData();
    data.routines = [routine()];
    data.routines[0].exercises[0].sets[0].repsMin = 13;
    data.workouts = [workoutFromRoutine(data.routines[0])];
    const normalized = normalizeData(data);
    expect(normalized.routines[0].exercises[0].sets[0]).not.toHaveProperty('repsMin');
    expect(normalized.workouts[0].exercises[0].sets[0]).not.toHaveProperty('repsMin');
    expect(data.routines[0].exercises[0].sets[0].repsMin).toBe(13);
  });
  it.each(['duration', 'distance'] as const)('descarta el rango según el kind %s del ejercicio importado', (kind) => {
    const data = emptyData();
    data.exercises.push({ id: 'custom-range', name: 'Personalizado', muscle: 'otro', equipment: 'otro', custom: true, kind });
    const r = routine();
    r.exercises[0].exerciseId = 'custom-range';
    data.routines = [r];
    data.workouts = [workoutFromRoutine(r)];
    const normalized = normalizeData(data);
    expect(normalized.routines[0].exercises[0].sets[0]).not.toHaveProperty('repsMin');
    expect(normalized.workouts[0].exercises[0].sets[0]).not.toHaveProperty('repsMin');
  });
  it('mantiene las rutinas antiguas y la versión de datos', () => {
    const data = emptyData();
    const r = routine();
    delete r.exercises[0].sets[0].repsMin;
    data.routines = [r];
    expect(normalizeData(JSON.parse(JSON.stringify(data)))).toEqual(data);
    expect(workoutFromRoutine(r).exercises[0].sets[0]).not.toHaveProperty('repsMin');
  });
});

describe('importar CSV de Hevy: errores y casos límite', () => {
  it('falla con CSV vacío o solo espacios sin mutar los datos', () => {
    for (const csv of ['', '   \n\r\n', '\uFEFF']) {
      const data = emptyData();
      data.exercises.push({ id: 'custom-plank', name: 'Plank', muscle: 'otro', equipment: 'otro', kind: 'weight_reps', custom: true });
      const before = structuredClone(data);
      expect(() => importHevyCsv(data, csv)).toThrow(/vacío/i);
      expect(data).toEqual(before);
    }
  });

  it('falla si faltan cabeceras esperadas (title, start_time, exercise_title) sin mutar los datos', () => {
    for (const csv of [
      'foo,bar\n1,2\n',
      'title,exercise_title\nPush,Bench Press (Barbell)\n',
      'start_time,exercise_title\n10 Oct 2026 18:00,Bench Press (Barbell)\n',
      'title,start_time\nPush,"10 Oct 2026, 18:00"\n',
    ]) {
      const data = emptyData();
      data.exercises.push({ id: 'custom-plank', name: 'Plank', muscle: 'otro', equipment: 'otro', kind: 'weight_reps', custom: true });
      const before = structuredClone(data);
      expect(() => importHevyCsv(data, csv)).toThrow(/cabeceras/i);
      expect(data).toEqual(before);
    }
  });

  it('devuelve 0 entrenamientos y no ensucia el estado si no hay filas o todas las fechas son ilegibles', () => {
    for (const csv of ['title,start_time,exercise_title\n', 'title,start_time,exercise_title\nPush,ayer,Bench Press (Barbell)\nPush,sin-fecha,Squat (Barbell)\n']) {
      const data = emptyData();
      data.exercises.push({ id: 'custom-plank', name: 'Plank', muscle: 'otro', equipment: 'otro', kind: 'weight_reps', custom: true });
      const before = structuredClone(data);
      const res = importHevyCsv(data, csv);
      expect(res).toEqual({ workouts: 0, routines: 0 });
      expect(data).toEqual(before);
      const msg = hevySummary(res);
      expect(msg).not.toMatch(/Importados 0/i);
      expect(msg).toMatch(/No se encontraron entrenamientos válidos/i);
    }
  });

  it('acepta CSV con BOM UTF-8 y no cuenta ni guarda entrenamientos sin ejercicios', () => {
    const data = emptyData();
    const csv = '\uFEFFtitle,start_time,exercise_title,set_type,weight_kg,reps\nPush,"10 Oct 2026, 18:00","Bench Press (Barbell)",normal,80,8\nDescanso,"11 Oct 2026, 18:00","",normal,,,\n';
    const res = importHevyCsv(data, csv);
    expect(res).toEqual({ workouts: 1, routines: 1 });
    expect(data.workouts.map((w) => w.name)).toEqual(['Push']);
    expect(hevySummary(res)).toBe('Importados 1 entrenamientos desde Hevy y 1 rutinas (carpeta «Hevy»).');
    expect(data.exercises.some((e) => e.name === '')).toBe(false);
  });

  it('reimportar un CSV sin exercise_title o sin ejercicios no vacía ni sustituye entrenamientos existentes', () => {
    const data = emptyData();
    const valid = 'title,start_time,exercise_title,weight_kg,reps\nPush,"10 Oct 2026, 18:00","Bench Press (Barbell)",80,8\n';
    expect(importHevyCsv(data, valid)).toEqual({ workouts: 1, routines: 1 });
    const snapshot = structuredClone(data);

    // 1) Sin la cabecera exercise_title: falla y no toca los datos existentes.
    expect(() => importHevyCsv(data, 'title,start_time\nPush,"10 Oct 2026, 18:00"\n')).toThrow(/exercise_title/);
    expect(data).toEqual(snapshot);

    // 2) Con exercise_title en la cabecera pero vacío en la fila: no cuenta ni pisa el entreno existente.
    const res = importHevyCsv(data, 'title,start_time,exercise_title\nPush,"10 Oct 2026, 18:00",""\n');
    expect(res).toEqual({ workouts: 0, routines: 0 });
    expect(hevySummary(res)).toMatch(/No se encontraron entrenamientos válidos/i);
    expect(data).toEqual(snapshot);
  });
});
