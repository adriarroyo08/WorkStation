import { SAMPLE, expect, seed, tab, test, skipTour, acceptDialogs } from './fixtures';
import { CHANGELOG } from '../shared/changelog';
import { startStopwatch } from '../shared/stopwatch';
import type { Workout } from '../shared/types';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

function storedActive(page: Page) {
  return page.evaluate(
    () =>
      new Promise<Workout | null | undefined>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('keyval');
          const read = tx.objectStore('keyval').get('active');
          tx.oncomplete = () => {
            db.close();
            resolve(read.result);
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
      }),
  );
}

function failWrites(target: string) {
  const put = IDBObjectStore.prototype.put;
  window.addEventListener(
    'restore-put',
    () => {
      IDBObjectStore.prototype.put = put;
    },
    { once: true },
  );
  IDBObjectStore.prototype.put = function (value, key) {
    const request = put.call(this, value, key);
    if (key === target) this.transaction.abort();
    return request;
  };
}

async function finishWithoutStorage(page: Page) {
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: 'Completar serie' }).first().click();
  await expect.poll(async () => (await storedActive(page))?.exercises[0].sets[0].done).toBe(true);
  const active = (await storedActive(page))!;
  await page.evaluate(failWrites, 'data');
  await acceptDialogs(page);
  await page.getByRole('button', { name: 'Terminar', exact: true }).click();
  await expect(page.getByText('¡Buen trabajo!')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'JSON' })).toBeVisible();
  return active;
}

test('recupera la sesión al recargar si falla data al terminar', async ({ page, errors }) => {
  void errors;
  const active = await finishWithoutStorage(page);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Nombre del entrenamiento' })).toHaveValue(active.name);
  await expect(page.getByRole('button', { name: 'Completar serie' }).first()).toHaveAttribute('aria-pressed', 'true');
  expect((await storedActive(page))?.id).toBe(active.id);
});

test('exporta el entrenamiento terminado desde memoria si falla data', async ({ page, errors }) => {
  void errors;
  const active = await finishWithoutStorage(page);
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar backup (JSON)' }).click();
  const backup = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(backup.workouts.filter((w: Workout) => w.id === active.id)).toMatchObject([{ endedAt: expect.any(String) }]);
  await page.evaluate(() => window.dispatchEvent(new Event('restore-put')));
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect.poll(() => storedActive(page)).toBeNull();
  await expect(page.getByRole('alert').filter({ hasText: 'JSON' })).toHaveCount(0);
});

test('abre con aviso si falla la escritura inicial de data', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.addInitScript(failWrites, 'data');
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'JSON' })).toBeVisible();
  await expect(page.locator('.today')).toBeVisible();
});

test('avisa al fallar ai y permite reintentar sin perder el modelo', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.evaluate(failWrites, 'ai');
  const model = page.getByLabel('Modelo', { exact: true });
  await model.fill('modelo-local');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'JSON' });
  await expect(warning).toBeVisible();
  await expect(model).toHaveValue('modelo-local');
  await page.evaluate(() => window.dispatchEvent(new Event('restore-put')));
  await warning.getByRole('button', { name: 'Reintentar' }).click();
  await expect(warning).toHaveCount(0);
  await page.reload();
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await expect(model).toHaveValue('modelo-local');
});

test('avisa si falla el guardado de una serie y conserva el entrenamiento hasta poder guardarlo', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  const name = page.getByRole('textbox', { name: 'Nombre del entrenamiento' });
  await expect(name).toBeVisible();
  await page.evaluate(failWrites, 'active');
  const completed = page.getByRole('button', { name: 'Completar serie' }).first();
  await completed.click();
  const warning = page.getByRole('alert').filter({ hasText: /guardar en este dispositivo.*JSON.*Ajustes/i });
  await expect(warning).toBeVisible();
  await name.fill('En memoria');
  await expect(name).toHaveValue('En memoria');
  await expect(completed).toHaveAttribute('aria-pressed', 'true');
  await expect(warning).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByRole('button', { name: 'Terminar', exact: true })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Opciones' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await warning.getByRole('button', { name: 'Reintentar' }).click({ trial: true });
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('restore-put'));
  });
  await name.fill('Recuperado');
  await expect(warning).toHaveCount(0);
  await expect.poll(async () => (await storedActive(page))?.exercises[0].sets[0].done).toBe(true);
});

for (const action of ['descartar', 'terminar'] as const) {
  test(`recupera un entrenamiento estándar al recargar y limpia los temporizadores al ${action}`, async ({ page, errors }) => {
    void errors;
    await seed(page, SAMPLE);
    await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
    const completed = page.getByRole('button', { name: 'Completar serie' }).first();
    await completed.click();
    await expect(completed).toHaveAttribute('aria-pressed', 'true');
    const restTimer = page.getByRole('timer', { name: 'Descanso' });
    await expect(restTimer).toBeVisible();
    const restBefore = await page.evaluate(() => localStorage.getItem('rest'));
    expect(JSON.parse(restBefore!).end).toBeGreaterThan(Date.now());
    await expect.poll(async () => (await storedActive(page))?.exercises[0].sets[0].done).toBe(true);
    const active = (await storedActive(page))!;
    const stopwatch = startStopwatch({ workoutId: active.id, exerciseId: active.exercises[1].exerciseId, ei: 1, si: 0 }, Date.now());
    // Simula un cronómetro persistido en la siguiente serie sin cambiar la rutina estándar.
    await page.evaluate((sw) => localStorage.setItem('set-stopwatch', JSON.stringify(sw)), { ...stopwatch, startedAt: null });

    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Nombre del entrenamiento' })).toHaveValue(active.name);
    await expect(completed).toHaveAttribute('aria-pressed', 'true');
    await expect(restTimer).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('rest'))).toBe(restBefore);
    expect(await page.evaluate(() => localStorage.getItem('set-stopwatch'))).not.toBeNull();

    await acceptDialogs(page);
    if (action === 'terminar') {
      await page.getByRole('button', { name: 'Terminar', exact: true }).click();
      await expect(page.getByText('¡Buen trabajo!')).toBeVisible();
    } else {
      await page.getByRole('button', { name: 'Descartar entrenamiento' }).click();
      await expect(page.locator('.today')).toBeVisible();
    }
    await expect.poll(() => storedActive(page)).toBeNull();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rest')!))).toEqual({ end: null, total: 0 });
    expect(await page.evaluate(() => localStorage.getItem('set-stopwatch'))).toBeNull();
    await page.reload();
    await expect(page.locator('.today')).toBeVisible();
    await expect(restTimer).toHaveCount(0);
  });
}

test('si IndexedDB falla, se puede intentar el rescate y recargar', async ({ page, errors }) => {
  void errors;
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('IndexedDB no disponible', 'SecurityError');
    };
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Algo ha fallado' })).toBeVisible();
  await page.getByRole('button', { name: 'Descargar mis datos (JSON)' }).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo descargar la copia');
  await expect(page.getByRole('button', { name: 'Recargar' })).toBeEnabled();
});

test('el rescate descarga los datos originales si falla la normalización', async ({ page, errors }) => {
  void errors;
  const data = { ...SAMPLE, version: 2 };
  await seed(page, data);
  await expect(page.getByRole('heading', { name: 'Algo ha fallado' })).toBeVisible();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar mis datos (JSON)' }).click();
  const download = await downloading;
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(data);
});

test.describe('tour de bienvenida', () => {
  test.use({ onboarded: false });
  const tour = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Bienvenida' });

  test('primera visita: se muestra, Saltar lo cierra y no vuelve', async ({ page, errors }) => {
    void errors;
    await page.goto('/');
    await expect(tour(page)).toContainText('Bienvenido a Workstation');
    await page.getByRole('button', { name: 'Saltar' }).click();
    await expect(tour(page)).toHaveCount(0);
    await expect(page.getByText('Bienvenido a Workstation')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Bienvenido a Workstation')).toBeVisible();
    await expect(tour(page)).toHaveCount(0);
  });

  test('recorre las 7 pantallas y Crear cuenta lleva al registro por email', async ({ page, errors }) => {
    void errors;
    await page.goto('/');
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('keyval-store');
          open.onupgradeneeded = () => open.result.createObjectStore('keyval');
          open.onsuccess = () => {
            const tx = open.result.transaction('keyval', 'readwrite');
            tx.objectStore('keyval').put({ url: 'https://fake-project.supabase.co', anonKey: 'anon-key' }, 'cloud-config');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.reload();
    for (let n = 0; n < 6; n++) await page.getByRole('button', { name: 'Siguiente' }).click();
    await expect(tour(page)).toContainText('Todo sincronizado');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.locator('h1:visible').first()).toHaveText('Crear cuenta');
  });

  test('sin nube configurada no hay Crear cuenta y Escape cierra el tour', async ({ page, errors }) => {
    void errors;
    await page.goto('/');
    for (let n = 0; n < 6; n++) await page.getByRole('button', { name: 'Siguiente' }).click();
    await expect(page.getByRole('button', { name: 'Crear cuenta' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(tour(page)).toHaveCount(0);
  });

  test('con datos no sale', async ({ page, errors }) => {
    void errors;
    await seed(page, SAMPLE);
    await expect(tour(page)).toHaveCount(0);
  });

  test('"Ver tour de nuevo" en Ajustes lo abre', async ({ page, errors }) => {
    void errors;
    await seed(page, SAMPLE);
    await tab(page, 'Perfil').click();
    await page.getByRole('button', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Ver tour de nuevo' }).click();
    await expect(tour(page)).toBeVisible();
    // Al cerrarlo sigues en Ajustes, no vuelves al inicio de Perfil.
    await page.keyboard.press('Escape');
    await expect(tour(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ver tour de nuevo' })).toBeVisible();
  });
});

test('entreno completo desde cero', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await expect(page.getByText('Bienvenido a Workstation')).toBeVisible();
  await acceptDialogs(page);
  await page.getByRole('button', { name: 'Empezar entrenamiento vacío' }).click();
  await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
  await page.getByPlaceholder('Buscar ejercicio…').fill('press de banca');
  await page.locator('.exrow', { hasText: 'Press de banca (barra)' }).first().click();
  const row = page.locator('.set:not(.head)').first();
  const inputs = row.locator('input[inputmode]');
  await inputs.nth(0).fill('60');
  await inputs.nth(1).fill('10');
  await row.getByLabel('Completar serie').click();
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.getByText('¡Buen trabajo!')).toBeVisible();
  await expect(page.getByText('600 kg', { exact: true })).toBeVisible();
});

test('la semana se muestra como 7 días', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  const days = page.locator('.weekstrip i');
  await expect(days).toHaveCount(7);
  // Días distintos de esta semana (lunes primero) con algún entreno, calculados en el navegador.
  const expected = await page.evaluate(
    (starts) => {
      const mon = new Date();
      mon.setHours(0, 0, 0, 0);
      mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      return new Set(starts.filter((s) => Date.parse(s) >= mon.getTime()).map((s) => (new Date(s).getDay() + 6) % 7)).size;
    },
    SAMPLE.workouts.map((w) => w.startedAt),
  );
  await expect(page.locator('.weekstrip i.on')).toHaveCount(expected);
});

test('hoy toca, recuperación y comparación con la sesión anterior', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await expect(page.locator('.today h3')).toHaveText('Pierna A');
  await page.locator('.recovery-row').click();
  await expect(page.getByText('Recuperación muscular')).toBeVisible();
  await expect(page.locator('.recovery-item', { hasText: 'Pecho' })).toBeVisible();
  await page.keyboard.press('Escape');

  await tab(page, 'Historial').click();
  await page.locator('button.hrow', { hasText: 'Torso A' }).first().click();
  const vs = page.locator('.vs-last');
  await expect(vs).toContainText('Frente a la última vez');
  await expect(vs.locator('.delta.up').first()).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const)
  test(`todas las pestañas cargan en modo ${scheme}`, async ({ page, errors }) => {
    void errors;
    await page.emulateMedia({ colorScheme: scheme });
    await seed(page, SAMPLE);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe(scheme === 'dark' ? 'rgb(20, 20, 20)' : 'rgb(255, 255, 255)');
    for (const name of ['Historial', 'Ejercicios', 'Perfil', 'Entrenar']) {
      await tab(page, name).click();
      await expect(page.locator('h1:visible').first()).toBeVisible();
    }
  });

test('cuatro pestañas y Coach IA dentro de Perfil', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await expect(page.locator('nav.tabs button')).toHaveText(['Entrenar', 'Historial', 'Ejercicios', 'Perfil']);
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: /Coach IA/ }).click();
  await expect(page.locator('h1:visible').first()).toHaveText('Coach IA');
  await page.locator('.topbar > button:first-child').click();
  await expect(page.locator('h1:visible').first()).toHaveText('Perfil');
});

test('niveles de fuerza en la ficha y en el perfil', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await tab(page, 'Perfil').click();
  const overview = page.locator('.card.strength');
  await expect(overview.locator('.exline', { hasText: 'Press de banca (barra)' })).toContainText('Intermedio');
  await overview.locator('.exline', { hasText: 'Press de banca (barra)' }).click();
  const card = page.locator('.card.strength');
  await expect(card.locator('.lvl-name')).toHaveText('Intermedio');
  await expect(card).toContainText('para Avanzado');
  await card.getByRole('button', { name: 'Mujer' }).click();
  await expect(card.locator('.lvl-name')).toHaveText('Avanzado');
});

test('resumen anual en historias', async ({ page, errors }) => {
  void errors;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page, SAMPLE);
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: /Tu \d{4} en Workstation/ }).click();
  const story = page.getByRole('dialog', { name: /Resumen de \d{4}/ });
  await expect(story).toContainText('Tu ');
  await story.click({ position: { x: 300, y: 400 } });
  await expect(story).toContainText('entrenamientos');
  await expect(story.locator('.huge')).toHaveText('3');
  for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowRight');
  await expect(story.getByRole('button', { name: 'Compartir mi año' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(story).toBeHidden();
});

test('deslizar una serie a la izquierda la borra y se puede deshacer', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  const rows = page.locator('.swipe');
  await rows.first().waitFor();
  await page.waitForTimeout(600); // deja terminar el desplazamiento automático a la siguiente serie
  const before = await rows.count();
  const box = (await rows.first().locator('.prev').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(box.x + box.width / 2 - k * 20, box.y + box.height / 2);
  await expect(rows.first()).toHaveClass(/armed/);
  await page.mouse.up();
  await expect(rows).toHaveCount(before - 1);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(rows).toHaveCount(before);
});

test('deslizar una serie a la derecha la marca como hecha y otra vez la desmarca', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  const rows = page.locator('.swipe');
  await rows.first().waitFor();
  await page.waitForTimeout(600);
  const swipeRight = async () => {
    const box = (await rows.first().locator('.prev').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(box.x + box.width / 2 + k * 20, box.y + box.height / 2);
    await expect(rows.first()).toHaveClass(/armed done/);
    await page.mouse.up();
  };
  const count = await rows.count();
  await swipeRight();
  await expect(rows.first().locator('.set')).toHaveClass(/done/);
  await expect(rows).toHaveCount(count);
  await page.waitForTimeout(600); // desplazamiento automático a la siguiente serie: la primera queda bajo la cabecera
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await swipeRight();
  await expect(rows.first().locator('.set')).not.toHaveClass(/done/);
});

test('mantener pulsada una rutina abre su menú', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  const row = page.locator('.routine', { hasText: 'Torso A' }).locator('b').first();
  // Mantén la pulsación fuera de la barra fija inferior, sea cual sea la altura de la cabecera.
  await row.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Duplicar' })).toBeVisible();
  // El clic de soltar no abre el editor de la rutina
  await expect(page.locator('h1', { hasText: 'Entrenar' })).toBeVisible();
});

test('copia automática diaria: borrar todo y restaurar', async ({ page, errors }) => {
  void errors;
  await acceptDialogs(page);
  await seed(page, SAMPLE);
  await page.waitForTimeout(3500); // la copia diaria se crea unos segundos después de abrir
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const panel = page.locator('.card', { has: page.getByRole('heading', { name: 'Copias automáticas' }) });
  await expect(panel.locator('.backup-row').first()).toContainText('diaria · 3 entrenos');
  await page.getByRole('button', { name: 'Borrar todos los datos' }).click();
  await expect(page.getByText(/^0 entrenamientos/)).toBeVisible();
  await expect(panel.locator('.backup-row').first()).toContainText('antes de borrar');
  await panel.locator('.backup-row', { hasText: 'diaria' }).getByRole('button', { name: 'Restaurar' }).click();
  await expect(page.getByText(/^3 entrenamientos/)).toBeVisible();
});

test('reordenar ejercicios arrastrando y con teclado', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: 'Opciones' }).first().click();
  await page.getByRole('button', { name: 'Reordenar ejercicios' }).click();
  const names = page.locator('.reorder-row b');
  await expect(names).toHaveText(['Sentadilla (barra)', 'Curl femoral tumbado']);
  const handle = page.locator('.reorder-handle').first();
  await page.waitForTimeout(500); // la hoja termina de subir
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + k * 15);
  await page.mouse.up();
  await expect(names).toHaveText(['Curl femoral tumbado', 'Sentadilla (barra)']);
  await page.locator('.reorder-handle').nth(1).focus();
  await page.keyboard.press('ArrowUp');
  await expect(names).toHaveText(['Sentadilla (barra)', 'Curl femoral tumbado']);
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('.excard').first()).toContainText('Sentadilla');
});

test('editor de rutina: menú de tipo de serie, mover manteniendo pulsado y ficha al tocar', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.routine .grow', { hasText: 'Pierna A' }).first().click();
  const cards = page.locator('.excard .exinfo-open b');
  await expect(cards).toHaveText(['Sentadilla (barra)', 'Curl femoral tumbado']);
  // Tipo de serie: se elige en un menú, no cambia al tocar.
  await page.getByRole('button', { name: 'Serie 1: Normal. Cambiar tipo' }).first().click();
  const menu = page.getByRole('dialog', { name: 'Tipo de la serie 1' });
  await menu.getByRole('button', { name: /Calentamiento/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.excard').first().locator('.settype').first()).toHaveText('C');
  // Mantener pulsado y arrastrar hacia abajo: pasa al segundo puesto.
  const head = page.locator('.excard .exinfo-open').first();
  const box = (await head.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await expect(page.locator('.rx-list.compact')).toBeVisible();
  const first = (await page.locator('.excard').first().boundingBox())!;
  for (let k = 1; k <= 8; k++) await page.mouse.move(box.x + 40, first.y + first.height / 2 + k * 15);
  await page.mouse.up();
  await expect(cards).toHaveText(['Curl femoral tumbado', 'Sentadilla (barra)']);
  await expect(page.getByRole('dialog', { name: 'Ficha del ejercicio' })).toHaveCount(0);
  // Un toque normal abre la ficha.
  await page.locator('.excard .exinfo-open').first().click();
  await expect(page.getByRole('dialog', { name: 'Ficha del ejercicio' })).toBeVisible();
});

test('el selector incluye el catálogo completo y lo añade a la biblioteca', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.routine .grow', { hasText: 'Pierna A' }).first().click();
  await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
  const sheet = page.getByRole('dialog', { name: 'Añadir ejercicio' });
  await sheet.getByPlaceholder('Buscar ejercicio…').fill('zottman');
  await sheet
    .locator('.exrow', { hasText: /Zottman/ })
    .first()
    .click();
  await expect(page.locator('.excard .exinfo-open b').last()).toContainText('Zottman');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await tab(page, 'Ejercicios').click();
  await page.getByPlaceholder('Buscar ejercicio…').fill('zottman');
  await expect(page.locator('.list .exrow', { hasText: 'Curl Zottman' }).first()).toBeVisible();
  // Lista completa siempre: también los del catálogo que no has usado, sin «mostrar más».
  await page.getByPlaceholder('Buscar ejercicio…').fill('pallof');
  await expect(page.locator('.list .exrow', { hasText: 'Press Pallof' })).toHaveCount(2);
  await page.getByPlaceholder('Buscar ejercicio…').fill('');
  // Las filas siguientes aparecen solas al bajar, sin botón.
  const rows = page.locator('.list .exrow');
  const before = await rows.count();
  await rows.last().scrollIntoViewIfNeeded();
  await expect.poll(() => rows.count()).toBeGreaterThan(before);
  await expect(page.locator('.mfilter-info b')).toHaveText(/^1\d{3}$/);
});

test('novedades tras actualizar y versión en ajustes', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Novedades' })).toHaveCount(0); // primera instalación: sin aviso
  await page.evaluate(() => localStorage.setItem('ws:seenVersion', '0.2.0'));
  await page.reload();
  const sheet = page.getByRole('dialog', { name: 'Novedades' });
  await expect(sheet).toContainText('Versión 1.4.0');
  await sheet.getByRole('button', { name: '¡Genial!' }).click();
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Novedades' })).toHaveCount(0);
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await expect(page.locator('.app-version')).toContainText(`Workstation v${CHANGELOG[0].version}`);
});

test.describe('1.4.0: tour o novedades según de dónde vienes', () => {
  test.use({ onboarded: false });
  const tour = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Bienvenida' });
  const novedades = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Novedades' });

  test('actualizando desde 1.3.0 con datos: Novedades 1.4.0 y no el tour', async ({ page, errors }) => {
    void errors;
    await seed(page, SAMPLE);
    await page.evaluate(() => localStorage.setItem('ws:seenVersion', '1.3.0'));
    await page.reload();
    await expect(novedades(page)).toContainText('Versión 1.4.0');
    await expect(tour(page)).toHaveCount(0);
  });

  test('instalación limpia: tour y no Novedades', async ({ page, errors }) => {
    void errors;
    await page.goto('/');
    await expect(tour(page)).toBeVisible();
    await expect(novedades(page)).toHaveCount(0);
  });
});

test('decimales con coma en el peso (82,5 no se convierte en 825)', async ({ page, errors }) => {
  void errors;
  await acceptDialogs(page);
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  const row = page.locator('.swipe .set').first();
  const kg = row.getByLabel('Peso (kg)');
  await kg.pressSequentially('82,5');
  await expect(kg).toHaveValue('82,5');
  await row.getByLabel('Repeticiones').fill('5');
  await row.getByLabel('Completar serie').click();
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.getByText('82,5kg × 5').first()).toBeVisible();
});

test('unidades en libras: escribir, calculadora de discos e historial', async ({ page, errors }) => {
  void errors;
  await acceptDialogs(page);
  await seed(page, { ...SAMPLE, settings: { unit: 'lb' } });
  await tab(page, 'Historial').click();
  await expect(page.locator('button.hrow', { hasText: 'Torso A' }).first()).toContainText('lb');
  await tab(page, 'Entrenar').click();
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  const row = page.locator('.swipe .set').first();
  await expect(row.locator('.prev')).toContainText('220,5 × 5'); // 100 kg de la sesión anterior
  const lb = row.getByLabel('Peso (lb)');
  await lb.fill('225');
  await lb.dblclick();
  const calc = page.getByRole('dialog', { name: 'Calculadora de discos' });
  await expect(calc).toContainText('Por lado: 45 + 45');
  await expect(calc).toContainText('Total cargado: 225 lb');
});

test('funciona sin conexión tras la primera visita', async ({ page, context, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), { timeout: 20000 }).toBe(true);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.today h3')).toHaveText('Pierna A');
  await tab(page, 'Perfil').click(); // pestaña cargada bajo demanda: también desde la caché
  await expect(page.locator('h1:visible').first()).toHaveText('Perfil');
  await context.setOffline(false);
});

test('compartir una rutina por enlace y guardarla en otro dispositivo', async ({ page, browser, errors }) => {
  void errors;
  await page.addInitScript(() => {
    (navigator as unknown as { share: (d: ShareData) => Promise<void> }).share = async (d) => void ((window as unknown as { shared: ShareData }).shared = d);
  });
  await seed(page, SAMPLE);
  await page.locator('.routine', { hasText: 'Torso A' }).getByRole('button', { name: 'Opciones' }).click();
  await page.getByRole('button', { name: /Compartir enlace/ }).click();
  const url = await page.waitForFunction(() => (window as unknown as { shared?: ShareData }).shared?.url).then((h) => h.jsonValue() as Promise<string>);
  expect(url).toMatch(/#rutina=z[\w-]+$/);

  // Otra persona, sin datos, abre el enlace.
  const ctx = await browser.newContext({ ...test.info().project.use, baseURL: undefined });
  await skipTour(ctx);
  const other = await ctx.newPage();
  await other.goto(url.replace(/^https?:\/\/[^/]+\/?/, `${new URL(page.url()).origin}/`));
  const sheet = other.getByRole('dialog', { name: 'Rutina compartida' });
  await expect(sheet).toContainText('Torso A');
  await expect(sheet).toContainText('Press de banca (barra)');
  await sheet.getByRole('button', { name: 'Guardar en mis rutinas' }).click();
  await expect(other.locator('.routine', { hasText: 'Torso A' })).toBeVisible();
  expect(other.url()).not.toContain('#rutina=');
  await ctx.close();
});

test('editar un entreno pasado: series nuevas sin ✓ se guardan y deshacer tras guardar no rompe nada', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await tab(page, 'Historial').click();
  await page.locator('button.hrow', { hasText: 'Pierna A' }).first().click();
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Añadir serie' }).first().click();
  const last = page.locator('.swipe .set').last();
  await last.getByLabel('Repeticiones').fill('3');
  // Borra una serie (ofrece deshacer) y guarda: pulsar Deshacer después no debe romper la app.
  await page.locator('.swipe .set').first().locator('.settype').click();
  await page.getByRole('button', { name: /Borrar serie/ }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('button', { name: 'Deshacer' })).toHaveCount(0);
  await expect(page.locator('section:visible').getByText('100kg × 3')).toBeVisible();
});

test('reemplazar un ejercicio conserva las series hechas', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  const row = page.locator('.swipe .set').first();
  await row.getByLabel('Peso (kg)').fill('90');
  await row.getByLabel('Repeticiones').fill('5');
  await row.getByLabel('Completar serie').click();
  await page.getByRole('button', { name: 'Opciones' }).first().click();
  await page.getByRole('button', { name: 'Reemplazar ejercicio' }).click();
  await page.getByPlaceholder('Buscar ejercicio…').fill('sentadilla frontal');
  await page.locator('.exrow').first().click();
  const first = page.locator('.swipe .set').first();
  await expect(first).toHaveClass(/done/);
  await expect(first.getByLabel('Peso (kg)')).toHaveValue('90');
});

test('añadir ejercicio ocupa toda la pantalla y se puede elegir tras desplazar', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar entrenamiento vacío' }).click();
  await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
  const dialog = page.locator('[role=dialog]');
  const vh = await page.evaluate(() => innerHeight);
  expect((await dialog.boundingBox())!.height).toBeGreaterThanOrEqual(vh * 0.95);
  const listW = (await page.locator('.picker-list').boundingBox())!.width;
  const rows = page.locator('.exrow');
  for (let i = 0; i < 5; i++) expect(Math.abs((await rows.nth(i).boundingBox())!.width - listW)).toBeLessThanOrEqual(2);
  await page.locator('.sheet-body').evaluate((el) => (el.scrollTop = 2500));
  await expect(page.getByPlaceholder('Buscar ejercicio…')).toBeVisible();
  const name = (await rows.nth(40).locator('b').textContent())!;
  await rows.nth(40).click();
  await expect(page.getByText(name).first()).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('cada ejercicio marca sus músculos con intensidad y partes', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await tab(page, 'Ejercicios').click();
  await page.getByPlaceholder('Buscar ejercicio…').fill('press de banca');
  const row = page.locator('.exrow', { hasText: 'Press de banca (barra)' }).first();
  await expect(row.locator('svg.bm-thumb')).toHaveCount(1);
  await row.click();
  const groups = page.locator('.act-list > li');
  await expect(groups.first()).toContainText('Pecho');
  await expect(groups.first()).toContainText('Principal');
  await expect(groups.first()).toContainText('100%');
  await expect(page.locator('.act-list')).toContainText('Secundario');
  await expect(page.getByRole('img', { name: 'Músculos que trabaja' })).toBeVisible();
  // Tocar el grupo despliega sus partes con su intensidad
  await groups.first().getByRole('button').click();
  await expect(groups.first().getByRole('button')).toHaveAttribute('aria-expanded', 'true');
  await expect(groups.first().locator('.act-parts')).toContainText('Pecho medio (esternal)');
  await expect(groups.first().locator('.act-parts li')).toHaveCount(3);
});

test('marcar una serie activa el estilo hecho y aria-pressed', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar entrenamiento vacío' }).click();
  await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
  await page.getByPlaceholder('Buscar ejercicio…').fill('press de banca');
  await page.locator('.exrow', { hasText: 'Press de banca (barra)' }).first().click();
  const row = page.locator('.set:not(.head)').first();
  const check = row.getByLabel('Completar serie');
  await expect(check).toHaveAttribute('aria-pressed', 'false');
  await check.click();
  await expect(row).toHaveClass(/done/);
  await expect(check).toHaveAttribute('aria-pressed', 'true');
  await check.click();
  await expect(row).not.toHaveClass(/done/);
});

test('selector de descanso propio: chip y ajuste libre', async ({ page, errors }) => {
  void errors;
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar entrenamiento vacío' }).click();
  await page.getByRole('button', { name: 'Añadir ejercicio' }).click();
  await page.getByPlaceholder('Buscar ejercicio…').fill('press de banca');
  await page.locator('.exrow', { hasText: 'Press de banca (barra)' }).first().click();
  const trigger = page.locator('.rest-chip').first();
  await trigger.click();
  const dlg = page.getByRole('dialog', { name: 'Tiempo de descanso' });
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: '2:00 de descanso' }).click();
  await expect(dlg).toBeHidden();
  await expect(trigger).toContainText('2:00');
  await trigger.click();
  await dlg.getByLabel('Más 15 segundos').click();
  await expect(dlg.getByTestId('rest-custom')).toHaveText('2:15');
  await dlg.getByRole('button', { name: 'Usar' }).click();
  await expect(trigger).toContainText('2:15');
});

test('historial: el mes en grande, mapa por entreno y mantener pulsado para borrar', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await tab(page, 'Historial').click();
  await expect(page.locator('.month-hero .week-count')).toBeVisible();
  const rows = page.locator('.hrow');
  await expect(rows).toHaveCount(3);
  await expect(rows.first().locator('svg.bm-session')).toHaveCount(1);
  const box = (await rows.first().locator('b').first().boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Repetir entrenamiento' })).toBeVisible();
  await page.getByRole('button', { name: 'Borrar entrenamiento' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(rows).toHaveCount(3);
});

test('ejercicios: filtrar tocando un músculo y recorrer la gráfica', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await tab(page, 'Ejercicios').click();
  await expect(page.locator('.exrow').first()).toBeVisible();
  // Total con el catálogo ya cargado (la lista solo pinta las primeras filas).
  const total = () => page.locator('.mfilter-info b').textContent().then(Number);
  await expect.poll(total).toBeGreaterThan(800);
  const all = await total();
  await page
    .locator('.bm-filter path', { has: page.locator('title', { hasText: /^Pecho$/ }) })
    .first()
    .click();
  await expect(page.locator('.mfilter-info')).toContainText('Pecho');
  const n = Number(await page.locator('.mfilter-info b').textContent());
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(all);
  await expect(page.locator('.mfilter-info b')).toHaveText(String(n));
  await page.locator('.exrow', { hasText: 'Press de banca (barra)' }).first().click();
  await expect(page.locator('.metric-head')).toContainText('1RM estimado');
  await expect(page.locator('.metric-head .metric-diff')).toHaveClass(/up/);
  const chart = page.getByRole('img', { name: 'Progresión' });
  await chart.click({ position: { x: 40, y: 60 } });
  await expect(chart.locator('.pick')).toHaveCount(1);
});

test('tocar un ejercicio en la rutina o en el entreno abre cómo se hace y sus músculos', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  // Editor de rutina
  await page.locator('.routine .grow').first().click();
  await page.locator('.excard .exinfo-open').first().click();
  let sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Músculos que trabaja')).toBeVisible();
  await expect(sheet.getByRole('img', { name: 'Músculos que trabaja' })).toBeVisible();
  await expect(sheet.locator('.exinfo-steps li').first()).toBeVisible();
  await expect(sheet.locator('.media.large')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  // En mitad del entreno: la hoja no saca del registro y lleva a la ficha completa
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  await page.locator('.excard .exinfo-open').first().click();
  sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Cómo se hace')).toBeVisible();
  await sheet.getByRole('button', { name: /Ver ficha completa/ }).click();
  await expect(page.getByRole('button', { name: 'Récords' })).toBeVisible();
});

test('diálogos propios: nombre de carpeta y confirmar borrado (Cancelar no borra)', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.getByRole('button', { name: 'Carpeta', exact: true }).click();
  const ask = page.locator('form.ask');
  await ask.getByRole('textbox').fill('Fuerza');
  await ask.getByRole('button', { name: 'Crear' }).click();
  await expect(page.locator('.folder', { hasText: 'Fuerza' })).toBeVisible();
  await page.getByRole('button', { name: 'Opciones' }).first().click();
  await page.getByRole('button', { name: 'Borrar rutina' }).click();
  await ask.getByRole('button', { name: 'Cancelar' }).click();
  await expect(ask).toHaveCount(0);
  await page.getByRole('button', { name: 'Borrar rutina' }).click();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.routine')).toHaveCount(1);
});

test('resumen de fin de entreno: portada con cifras, mapa y récords', async ({ page, errors }) => {
  void errors;
  await seed(page, SAMPLE);
  await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
  await page.locator('.swipe .set').first().waitFor();
  for (const r of await page.locator('.swipe .set').all()) {
    await r.getByLabel('Peso (kg)').fill('110');
    await r.getByLabel('Repeticiones').fill('8');
    await r.getByLabel('Completar serie').click();
  }
  await page.getByRole('button', { name: 'Terminar' }).click();
  const finish = page.locator('.finish');
  await expect(finish.getByRole('heading', { name: '¡Buen trabajo!' })).toBeVisible();
  await expect(finish.locator('.finish-kicker')).toContainText('Pierna A');
  // Las cifras suben hasta su valor final
  await expect(finish.locator('.finish-nums div', { hasText: 'series' }).locator('dd')).toHaveText('2');
  await expect(finish.locator('.finish-nums div', { hasText: 'reps' }).locator('dd')).toHaveText('16');
  await expect(finish.locator('.finish-nums div', { hasText: 'volumen' }).locator('dd')).toHaveText('1,8 t');
  await expect(finish.locator('.finish-pr')).toContainText('récords batidos hoy');
  await expect(finish.locator('svg.bm-session')).toHaveCount(1);
  // El mapa grande no se repite más abajo
  await expect(page.locator('svg.bm-session.big')).toHaveCount(0);
});
