import { describe, expect, it, vi } from 'vitest';
import { emptyData } from './data';
import { trainingSummary } from './stats';
import { applyRemote, createSyncQueue, diff, initialUpload, mergePending, rebaseSnapshot, recordKey, snapshot, validRemoteDoc, type Collection, type SyncRecord } from './sync';
import type { Workout } from './types';

const w = (id: string, name = id): Workout => ({ id, name, startedAt: '2026-10-01T10:00:00Z', exercises: [] });

it('fusiona la cola de disco con las ediciones y borrados en memoria por clave', () => {
  const workout: SyncRecord = { collection: 'workouts', id: 'one', doc: w('one'), deleted: false, client_updated_at: '2026-10-01T10:00:00Z' };
  const onlyOnDisk = { ...workout, id: 'two', doc: w('two') };
  const deleted = { ...workout, doc: null, deleted: true };
  const onlyInMemory = { ...workout, id: 'three', doc: w('three') };
  const local = new Map([['workouts:one', deleted], ['workouts:three', onlyInMemory]]);
  expect([...mergePending([workout, onlyOnDisk], local).values()]).toEqual([deleted, onlyOnDisk, onlyInMemory]);
});

it('espera una pasada activa antes de ejecutar la siguiente, incluso si falla', async () => {
  const enqueue = createSyncQueue();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const first = enqueue(async () => {
    await gate;
    throw new Error('sin conexión');
  });
  const runSecond = vi.fn(async () => {});
  const second = enqueue(runSecond);
  await Promise.resolve();
  expect(runSecond).not.toHaveBeenCalled();
  const failure = expect(first).rejects.toThrow('sin conexión');
  release();
  await failure;
  await second;
  expect(runSecond).toHaveBeenCalledTimes(1);
});

describe('documentos remotos mal formados (auditoría de seguridad)', () => {
  const row = (collection: Collection, id: string, doc: unknown) => ({ collection, id, doc, deleted: false, client_updated_at: '2026-10-01T00:00:00Z' });

  it.each([
    ['workouts', { id: 'x', startedAt: '2026-01-01' }],
    ['workouts', { id: 'x', name: 'A', startedAt: '2026-01-01', exercises: [{ exerciseId: 'a' }] }],
    ['workouts', { id: 'otro', name: 'A', startedAt: '2026-01-01', exercises: [] }],
    ['routines', { id: 'x', name: 'A', exercises: 5 }],
    ['exercises', { id: 'x' }],
    ['folders', { id: 'x', name: 3 }],
    ['measurements', { id: 'x' }],
    ['workouts', 7],
    ['workouts', [1]],
  ] as [Collection, unknown][])('ignora en %s el documento %j y conserva lo demás', (collection, doc) => {
    const r = applyRemote(emptyData(), [row(collection, 'x', doc), row('workouts', 'ok', w('ok'))]);
    expect(r.changed).toBe(1);
    expect(r.data.workouts.map((x) => x.id)).toEqual(['ok']);
    expect(() => trainingSummary(r.data, 5)).not.toThrow();
  });

  it('acepta los documentos que escribe la app', () => {
    expect(validRemoteDoc('workouts', 'a', w('a'))).toBe(true);
    expect(validRemoteDoc('routines', 'a', { id: 'a', name: 'R', exercises: [{ exerciseId: 'e', restSec: 60, sets: [] }] })).toBe(true);
    expect(validRemoteDoc('measurements', 'a', { id: 'a', date: '2026-01-01' })).toBe(true);
    expect(validRemoteDoc('folders', 'a', { id: 'a', name: 'C' })).toBe(true);
    expect(validRemoteDoc('exercises', 'a', { id: 'a', name: 'E' })).toBe(true);
    expect(validRemoteDoc('settings', 'settings', { weeklyGoal: 4 })).toBe(true);
    expect(validRemoteDoc('settings', 'settings', 'x')).toBe(false);
  });

  it('descarta solo los ajustes con un tipo inesperado', () => {
    const { data } = applyRemote(emptyData(), [row('settings', 'settings', { platesKg: 5, barKg: 'x', platesLb: 'y', weeklyGoal: 6, futuro: 'z' })]);
    expect(data.settings).toMatchObject({ weeklyGoal: 6, barKg: emptyData().settings.barKg, platesKg: emptyData().settings.platesKg, futuro: 'z' });
    expect(data.settings.platesLb).toBeUndefined();
  });
});

describe('cambios remotos sobre ediciones locales sin encolar', () => {
  const row = (doc: Workout | null, id = doc?.id ?? '') => ({ collection: 'workouts' as const, id, doc, deleted: !doc, client_updated_at: '2026-10-01T00:00:00Z' });
  const setup = () => {
    const synced = emptyData();
    synced.workouts.push(w('a'), w('b'), w('c'));
    const prev = snapshot(synced);
    const local = structuredClone(synced);
    local.workouts[0].name = 'editado aquí'; // aún sin encolar
    return { prev, local };
  };

  it('la edición local sigue en diff tras aplicar otro registro remoto', () => {
    const { prev, local } = setup();
    const { data } = applyRemote(local, [row(w('b', 'de otro móvil')), row(w('d'))]);
    const ch = diff(rebaseSnapshot(prev, local, data), data, 'T');
    expect(ch.map((r) => `${r.id}:${(r.doc as Workout).name}`)).toEqual(['a:editado aquí']);
  });

  it('los borrados remotos no se reenvían y no tapan la edición local', () => {
    const { prev, local } = setup();
    const { data } = applyRemote(local, [row(null, 'c')]);
    const ch = diff(rebaseSnapshot(prev, local, data), data, 'T');
    expect(ch.map((r) => `${r.id}:${r.deleted}`)).toEqual(['a:false']);
  });

  it('sin edición local no queda nada pendiente', () => {
    const { prev } = setup();
    const base = emptyData();
    base.workouts.push(w('a'), w('b'), w('c'));
    const { data } = applyRemote(base, [row(w('b', 'otro'))]);
    expect(diff(rebaseSnapshot(prev, base, data), data, 'T')).toEqual([]);
  });
});

describe('sync', () => {
  it('detecta altas, cambios y bajas', () => {
    const a = emptyData();
    a.workouts.push(w('1'), w('2'));
    const prev = snapshot(a);
    const b = structuredClone(a);
    b.workouts[0].name = 'cambiado';
    b.workouts.splice(1, 1);
    b.workouts.push(w('3'));
    b.settings.weeklyGoal = 5;
    const ch = diff(prev, b, 'T');
    const keys = ch.map((r) => `${r.collection}:${r.id}:${r.deleted}`).sort();
    expect(keys).toEqual(['settings:settings:false', 'workouts:1:false', 'workouts:2:true', 'workouts:3:false']);
  });
  it('sin cambios no genera nada', () => {
    const a = emptyData();
    expect(diff(snapshot(a), structuredClone(a))).toEqual([]);
  });
  it('aplica remotos respetando cambios locales más nuevos', () => {
    const a = emptyData();
    a.workouts.push(w('1', 'local'));
    const rows = [
      { collection: 'workouts' as const, id: '1', doc: w('1', 'remoto'), deleted: false, client_updated_at: '2026-10-01T00:00:00Z' },
      { collection: 'workouts' as const, id: '9', doc: w('9'), deleted: false, client_updated_at: '2026-10-01T00:00:00Z' },
      { collection: 'settings' as const, id: 'settings', doc: { weeklyGoal: 6 }, deleted: false, client_updated_at: 'x' },
    ];
    const keep = applyRemote(a, rows, new Map([[recordKey('workouts', '1'), '2026-10-02T00:00:00Z']]));
    expect(keep.data.workouts.find((x) => x.id === '1')!.name).toBe('local');
    expect(keep.data.workouts.some((x) => x.id === '9')).toBe(true);
    expect(keep.data.settings.weeklyGoal).toBe(6);
    const take = applyRemote(a, rows);
    expect(take.data.workouts.find((x) => x.id === '1')!.name).toBe('remoto');
  });
  it('borrados remotos', () => {
    const a = emptyData();
    a.workouts.push(w('1'));
    const r = applyRemote(a, [{ collection: 'workouts', id: '1', doc: null, deleted: true, client_updated_at: 'z' }]);
    expect(r.data.workouts).toHaveLength(0);
    expect(r.changed).toBe(1);
  });
  it('subida inicial solo de lo que falta en remoto', () => {
    const a = emptyData();
    a.workouts.push(w('1'), w('2'));
    const up = initialUpload(a, new Set([recordKey('workouts', '1')]));
    expect(up.some((r) => r.id === '2')).toBe(true);
    expect(up.some((r) => r.id === '1')).toBe(false);
  });
});

describe('auditoría de la sincronización', () => {
  it('la primera subida no incluye ajustes ni ejercicios de fábrica', async () => {
    const { initialUpload: up } = await import('./sync');
    const { emptyData: empty } = await import('./data');
    expect(up(empty(), new Set())).toEqual([]);
    const d = empty();
    d.settings.weeklyGoal = 5;
    d.exercises.find((e) => e.id === 'press-banca')!.stickyNote = 'asiento 4';
    expect(
      up(d, new Set())
        .map((r) => r.id)
        .sort(),
    ).toEqual(['press-banca', 'settings']);
  });
  it('compara fechas en distinto formato', async () => {
    const { applyRemote: apply } = await import('./sync');
    const { emptyData: empty } = await import('./data');
    const d = empty();
    d.workouts.push({ id: 'w', name: 'local', startedAt: '2026-10-01T10:00:00Z', exercises: [] });
    const row = { collection: 'workouts' as const, id: 'w', doc: { ...d.workouts[0], name: 'remoto' }, deleted: false, client_updated_at: '2026-10-20T10:00:00.000500+00:00' };
    expect(apply(d, [row], new Map([['workouts:w', '2026-10-20T10:00:01.000Z']])).data.workouts[0].name).toBe('local');
    expect(apply(d, [row], new Map([['workouts:w', '2026-10-20T09:59:59.000Z']])).data.workouts[0].name).toBe('remoto');
  });
});

describe('desfase del reloj', () => {
  it('estima servidor − local con la mediana y descarta valores raros', async () => {
    const { estimateClockOffset } = await import('./sync');
    const t = Date.parse('2026-10-24T12:00:00Z');
    // Móvil 5 min atrasado: el servidor marca 5 min más que el punto medio de la petición.
    const s = (lat: number) => ({ serverAt: new Date(t + 300_000 + lat).toISOString(), sentAt: t, receivedAt: t + 2 * lat });
    expect(estimateClockOffset([s(40), s(60), s(80), { serverAt: 'basura', sentAt: t, receivedAt: t }])).toBe(300_000);
    expect(estimateClockOffset([])).toBeUndefined();
  });
});
