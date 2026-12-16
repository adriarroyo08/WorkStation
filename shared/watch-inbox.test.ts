import { expect, it, vi } from 'vitest';
import { emptyData } from './data';
import type { WorkstationData } from './types';
import { createWatchInbox } from './watch-inbox';
import { createLocalWriter } from './writeWarning';

const json = (id: string, exerciseId = 'press-banca') =>
  JSON.stringify({ id, name: 'Torso', startedAt: '2026-12-01T10:00:00.000Z', exercises: [{ exerciseId, sets: [{ type: 'normal', reps: 8, done: true }] }] });

// El mismo montaje que la app: cada cambio se escribe y el buzón se entera solo de lo que llega a disco.
function setup() {
  const actions = { ack: vi.fn(), saved: vi.fn(), unreadable: vi.fn() };
  const inbox = createWatchInbox(actions);
  const write = vi.fn<(entries: [string, unknown][]) => Promise<void>>().mockResolvedValue(undefined);
  const writer = createLocalWriter(write, () => {});
  writer.onDataSaved((d) => inbox.persisted(d as WorkstationData));
  let data = emptyData();
  const arrive = async (payload: string) => {
    const d = structuredClone(data);
    inbox.receive(payload, d);
    data = d;
    await writer.save({ data: d });
  };
  return { ...actions, write, writer, arrive, data: () => data };
}

it('confirma cuando el entreno está en disco, no antes', async () => {
  const t = setup();
  let finish!: () => void;
  t.write.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const arrived = t.arrive(json('a'));
  expect(t.ack).not.toHaveBeenCalled();
  finish();
  await arrived;
  expect(t.ack.mock.calls).toEqual([['a']]);
  expect(t.saved.mock.calls).toEqual([['Torso']]);
});

it('si falla la escritura no confirma, ni con un reenvío, hasta que se guarda; y no duplica', async () => {
  const t = setup();
  t.write.mockRejectedValue(new Error('QuotaExceededError'));
  await t.arrive(json('a'));
  await t.arrive(json('a'));
  expect(t.ack).not.toHaveBeenCalled();
  expect(t.saved).not.toHaveBeenCalled();
  t.write.mockResolvedValue(undefined);
  t.writer.retry();
  await vi.waitFor(() => expect(t.ack.mock.calls).toEqual([['a']]));
  expect(t.saved.mock.calls).toEqual([['Torso']]);
  expect(t.data().workouts).toHaveLength(1);
});

it('vuelve a confirmar un reenvío de algo ya guardado, sin anunciarlo de nuevo', async () => {
  const t = setup();
  await t.arrive(json('a'));
  t.data().exercises = [];
  await t.arrive(json('a'));
  expect(t.ack.mock.calls).toEqual([['a'], ['a']]);
  expect(t.saved).toHaveBeenCalledTimes(1);
  expect(t.unreadable).not.toHaveBeenCalled();
});

it('no confirma lo que no está en los datos escritos', async () => {
  const t = setup();
  t.write.mockRejectedValueOnce(new Error('Sin espacio'));
  await t.arrive(json('a'));
  // Otra pantalla sustituye los datos (p. ej. restaurar una copia) antes de que se guardaran.
  await t.writer.save({ data: emptyData() });
  expect(t.ack).not.toHaveBeenCalled();
});

it.each(['no es json', 'null', '{}', '{"id":7}', '{"id":"a"}', json('a', 'ejercicio-borrado')])('no confirma un entreno ilegible: %s', async (payload) => {
  const t = setup();
  await t.arrive(payload);
  expect(t.unreadable).toHaveBeenCalledTimes(1);
  expect(t.ack).not.toHaveBeenCalled();
  expect(t.data().workouts).toEqual([]);
});
