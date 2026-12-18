// #257: el móvil solo confirma un entreno del reloj cuando está en disco. Confirmar borra la copia del reloj.
import { expect, test } from './fixtures';

type Page = import('@playwright/test').Page;
type Watch = { WorkstationNative: Record<string, unknown>; __workstationFromNative: (s: string) => void; __acks: string[]; __failWrites: boolean };

const workout = (id: string, exerciseId = 'press-banca') =>
  JSON.stringify({ id, name: 'Torso del reloj', startedAt: '2026-12-01T10:00:00.000Z', endedAt: '2026-12-01T11:00:00.000Z', exercises: [{ exerciseId, sets: [{ type: 'normal', weight: 80, reps: 8, done: true }] }] });

// Puente nativo simulado y un IndexedDB al que se le puede hacer fallar la escritura de 'data'.
const stubWatch = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as Watch;
    const noop = () => {};
    w.__acks = [];
    w.WorkstationNative = { sendToWatch: noop, requestWatchStatus: noop, scheduleRest: noop, cancelRest: noop, workoutOngoing: noop, workoutEnded: noop, saveFile: noop, openWatchApp: noop, ackWatchWorkout: (id: string) => w.__acks.push(id) };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (w.__failWrites && key === 'data') throw new DOMException('Sin espacio', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });

const start = async (page: Page) => {
  await stubWatch(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Empezar entrenamiento vacío' })).toBeVisible();
};
const failWrites = (page: Page, fail: boolean) => page.evaluate((f) => void ((window as unknown as Watch).__failWrites = f), fail);
const fromWatch = (page: Page, payload: string) => page.evaluate((p) => (window as unknown as Watch).__workstationFromNative(JSON.stringify({ kind: 'watch_workout', payload: p })), payload);
const acks = (page: Page) => page.evaluate(() => (window as unknown as Watch).__acks);
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open('keyval-store');
        open.onsuccess = () => {
          const req = open.result.transaction('keyval').objectStore('keyval').get('data');
          req.onsuccess = () => resolve((req.result as { workouts: { id: string }[] }).workouts.map((x) => x.id));
        };
      }),
  );
const warning = (page: Page) => page.getByRole('alert').filter({ hasText: 'No se pudo guardar' });

test('confirma el entreno del reloj cuando ya está guardado, y otra vez si el reloj lo reenvía', async ({ page, errors }) => {
  void errors;
  await start(page);
  await fromWatch(page, workout('reloj-1'));
  await expect.poll(() => acks(page)).toEqual(['reloj-1']);
  expect(await stored(page)).toEqual(['reloj-1']);
  await fromWatch(page, workout('reloj-1'));
  await expect.poll(() => acks(page)).toEqual(['reloj-1', 'reloj-1']);
  expect(await stored(page)).toEqual(['reloj-1']);
});

test('si falla el guardado no lo confirma y se recupera al volver a abrir la app', async ({ page, errors }) => {
  void errors;
  await start(page);
  await failWrites(page, true);
  await fromWatch(page, workout('reloj-1'));
  await expect(warning(page)).toBeVisible();
  // Un reenvío con el entreno solo en memoria tampoco lo da por guardado.
  await fromWatch(page, workout('reloj-1'));
  expect(await acks(page)).toEqual([]);
  await expect(page.getByText('Entreno del reloj guardado')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Empezar entrenamiento vacío' })).toBeVisible();
  expect(await stored(page)).toEqual([]);
  // Sin ack, el DataItem sigue ahí y Android lo vuelve a entregar al abrirse la web.
  await fromWatch(page, workout('reloj-1'));
  await expect.poll(() => acks(page)).toEqual(['reloj-1']);
  expect(await stored(page)).toEqual(['reloj-1']);
});

test('al reintentar el guardado se confirma, sin duplicarlo', async ({ page, errors }) => {
  void errors;
  await start(page);
  await failWrites(page, true);
  await fromWatch(page, workout('reloj-1'));
  await expect(warning(page)).toBeVisible();
  await failWrites(page, false);
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect.poll(() => acks(page)).toEqual(['reloj-1']);
  await expect(page.getByText('Entreno del reloj guardado: Torso del reloj')).toBeVisible();
  expect(await stored(page)).toEqual(['reloj-1']);
});

test('un entreno ilegible no se confirma y se avisa', async ({ page, errors }) => {
  void errors;
  await start(page);
  await fromWatch(page, workout('reloj-2', 'ejercicio-que-no-existe'));
  await expect(page.getByText('No se ha podido leer un entreno del reloj')).toBeVisible();
  expect(await acks(page)).toEqual([]);
  expect(await stored(page)).toEqual([]);
});
