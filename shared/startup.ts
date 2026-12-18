import { emptyData, normalizeData } from './data';
import type { Workout } from './types';

export function restoreTrainingState(rawData: unknown, rawActive: unknown) {
  if (rawData != null && (typeof rawData !== 'object' || Array.isArray(rawData))) {
    throw new Error('No se pudieron leer los datos guardados.');
  }
  const data = rawData == null ? emptyData() : normalizeData(rawData);
  if (rawActive == null) return { data, active: null };

  const active = rawActive as Partial<Workout>;
  if (
    typeof active.id !== 'string' ||
    typeof active.name !== 'string' ||
    typeof active.startedAt !== 'string' ||
    !Number.isFinite(Date.parse(active.startedAt)) ||
    !Array.isArray(active.exercises) ||
    !active.exercises.every(
      (exercise) =>
        exercise &&
        typeof exercise.exerciseId === 'string' &&
        Array.isArray(exercise.sets) &&
        exercise.sets.every((set) => set && typeof set.type === 'string' && typeof set.done === 'boolean'),
    )
  ) {
    throw new Error('No se puede recuperar el entrenamiento en curso.');
  }
  if (data.workouts.some((workout) => workout.id === active.id)) return { data, active: null };
  return { data, active: active as Workout };
}
