import type { Page } from '@playwright/test';
import { SAMPLE, expect, seed, tab, test } from './fixtures';

async function stored(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ data: typeof SAMPLE; backups: { id: string; reason: string }[] }>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onsuccess = () => {
          const tx = open.result.transaction('keyval', 'readonly');
          const store = tx.objectStore('keyval');
          const dataReq = store.get('data');
          const backupsReq = store.get('backups');
          tx.oncomplete = () => resolve({ data: dataReq.result, backups: backupsReq.result ?? [] });
          tx.onerror = () => reject(tx.error);
        };
        open.onerror = () => reject(open.error);
      }),
  );
}

async function chooseCsv(page: Page, buttonName: string, content: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: buttonName, exact: false }).click();
  await (await chooser).setFiles({ name: 'hevy.csv', mimeType: 'text/csv', buffer: Buffer.from(content) });
}

test('Entrenar (bienvenida): importar CSV de Hevy muestra errores y no reemplaza datos si no hay entrenamientos válidos', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Bienvenido a Workstation' })).toBeVisible();

  await chooseCsv(page, 'Importar mi historial de Hevy', '');
  await expect(page.getByRole('status')).toContainText('El CSV de Hevy está vacío.');
  await expect(page.getByRole('heading', { name: 'Bienvenido a Workstation' })).toBeVisible();
  expect((await stored(page)).data.workouts).toHaveLength(0);

  await chooseCsv(page, 'Importar mi historial de Hevy', 'foo,bar\n1,2\n');
  await expect(page.getByRole('status')).toContainText('cabeceras esperadas de Hevy');
  await expect(page.getByRole('heading', { name: 'Bienvenido a Workstation' })).toBeVisible();
  expect((await stored(page)).data.workouts).toHaveLength(0);

  await chooseCsv(page, 'Importar mi historial de Hevy', 'title,start_time,exercise_title\n');
  await expect(page.getByRole('status')).toContainText('No se encontraron entrenamientos válidos para importar desde Hevy.');
  await expect(page.getByRole('heading', { name: 'Bienvenido a Workstation' })).toBeVisible();
  expect((await stored(page)).data.workouts).toHaveLength(0);

  await chooseCsv(page, 'Importar mi historial de Hevy', 'title,start_time,exercise_title,weight_kg,reps\nPush,"10 Oct 2026, 18:00","Bench Press (Barbell)",80,8\n');
  await expect(page.getByRole('status')).toContainText('Importados 1 entrenamientos desde Hevy y 1 rutinas (carpeta «Hevy»).');
  await expect(page.getByRole('heading', { name: 'Bienvenido a Workstation' })).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).data.workouts.length).toBe(1);
});

test('Ajustes: importar CSV de Hevy sin exercise_title o sin ejercicios avisa sin modificar datos ni crear copia', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  const before = await stored(page);

  await chooseCsv(page, 'Importar CSV de Hevy', 'title,start_time\nPush,"10 Oct 2026, 18:00"\n');
  await expect(page.getByRole('status')).toContainText('exercise_title');
  expect(await stored(page)).toEqual(before);

  await chooseCsv(page, 'Importar CSV de Hevy', 'title,start_time,exercise_title\nPush,"10 Oct 2026, 18:00",""\n');
  await expect(page.getByRole('status')).toContainText('No se encontraron entrenamientos válidos para importar desde Hevy.');
  expect(await stored(page)).toEqual(before);
});
