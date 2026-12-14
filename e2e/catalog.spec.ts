import { SAMPLE, expect, seed, tab, test } from './fixtures';

test.use({ serviceWorkers: 'block' });

for (const theme of ['light', 'dark']) {
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    test(`recupera el catálogo sin perder la biblioteca (${theme} ${width})`, async ({ page, errors }) => {
      void errors;
      await page.setViewportSize({ width, height });
      let requests = 0;
      let resume!: () => void;
      const pending = new Promise<void>((resolve) => (resume = resolve));
      await page.route('**/catalog.json', async (route) => {
        if (++requests === 1) return route.fulfill({ status: 503 });
        await pending;
        await route.continue();
      });
      const local = { id: 'local', name: 'Mi sentadilla', muscle: 'cuadriceps', kind: 'weight_reps' };
      await seed(page, { ...SAMPLE, settings: { theme }, exercises: [local] });
      await tab(page, 'Ejercicios').click();
      const search = page.getByPlaceholder('Buscar ejercicio…');
      await search.fill(local.name);
      await expect(page.getByText(local.name, { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: /Explorar catálogo completo/ }).click();
      await expect(page.getByRole('alert')).toContainText('Sin conexión');
      await expect(page.locator('body')).not.toContainText('503');
      const retry = page.getByRole('button', { name: 'Reintentar' });
      await expect(retry).toBeVisible();
      await retry.dblclick();
      await expect(page.getByText('Cargando…')).toBeVisible();
      await expect.poll(() => requests).toBe(2);
      resume();
      await search.fill('zottman');
      await expect(page.getByText('Curl Zottman').first()).toBeVisible();
      await page.getByRole('button', { name: 'Volver', exact: true }).click();
      await search.fill(local.name);
      await expect(page.getByText(local.name, { exact: true }).first()).toBeVisible();
      expect(requests).toBe(2);
    });
  }
}
