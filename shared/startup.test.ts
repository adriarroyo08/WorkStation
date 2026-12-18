import { describe, expect, it } from 'vitest';
import { restoreTrainingState } from './startup';

const active = {
  id: 'w1',
  name: 'Entrenamiento',
  startedAt: '2026-01-01T10:00:00Z',
  exercises: [{ exerciseId: 'press-banca', sets: [{ type: 'normal', done: true, weight: 60, reps: 10 }] }],
};

describe('restoreTrainingState', () => {
  it('no reabre una sesión que ya está en el historial', () => {
    const data = { workouts: [{ ...active, endedAt: '2026-01-01T10:30:00Z' }] };
    const state = restoreTrainingState(data, active);
    expect(state.active).toBeNull();
    expect(state.data.workouts).toHaveLength(1);
  });

  it('arranca con los datos iniciales si no hay registros', () => {
    const state = restoreTrainingState(undefined, undefined);
    expect(state.active).toBeNull();
    expect(state.data.exercises.length).toBeGreaterThan(0);
    expect(state.data.workouts).toEqual([]);
  });

  it('normaliza los datos antiguos y conserva las series de la sesión en curso', () => {
    const state = restoreTrainingState({ version: 1, settings: { defaultRestSec: 120 } }, active);
    expect(state.data.settings.defaultRestSec).toBe(120);
    expect(state.active).toEqual(active);
    expect(restoreTrainingState(undefined, { ...active, exercises: [] }).active?.exercises).toEqual([]);
    expect(restoreTrainingState(undefined, null).active).toBeNull();
  });

  it('propaga los errores de normalización', () => {
    expect(() => restoreTrainingState({ version: 2 }, active)).toThrow('Versión de datos no soportada');
    expect(() => restoreTrainingState(false, active)).toThrow('No se pudieron leer los datos guardados');
  });

  it.each([false, {}, { ...active, startedAt: 'ayer' }, { ...active, exercises: null }, { ...active, exercises: [null] }, {
    ...active,
    exercises: [{ exerciseId: 'press-banca', sets: [null] }],
  }])('rechaza una sesión corrupta (%j)', (rawActive) => {
    expect(() => restoreTrainingState(undefined, rawActive)).toThrow('No se puede recuperar el entrenamiento en curso');
  });
});
