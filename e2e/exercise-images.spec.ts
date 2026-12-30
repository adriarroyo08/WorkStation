import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const open = async (page: import('@playwright/test').Page, name: string) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ejercicios', exact: true }).click();
  await page
    .getByPlaceholder(/Buscar/)
    .first()
    .fill(name);
  await page.locator('.exrow', { hasText: name }).first().click();
};

for (const scheme of ['dark', 'light'] as const)
  test.describe(`imágenes de ejercicios (${scheme})`, () => {
    test.use({ colorScheme: scheme, reducedMotion: 'reduce' });

    test('animación con su crédito y posturas fijas si se pide menos movimiento', async ({ page, errors }) => {
      await open(page, 'Press de banca (barra)');
      const img = page.locator('.media.large img');
      await expect(img).toHaveAttribute('src', `ejercicios/chest_bench-press_barbell-pasos-${scheme}.webp`);
      await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      await expect(page.getByRole('link', { name: '© 2026 Robin Jüngerich · Exercise Animations' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
      expect((await new AxeBuilder({ page }).include('.media-credit').analyze()).violations).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('dos dibujos con crédito y dibujo propio cuando no hay imagen', async ({ page, errors }) => {
      await open(page, 'Press inclinado (barra)');
      await expect(page.locator('.media.large.drawing img')).toHaveCount(2);
      await expect(page.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeVisible();
      await open(page, 'Paseo del granjero');
      await expect(page.getByRole('img', { name: 'Paseo del granjero: material y músculos que trabaja' })).toBeVisible();
      await expect(page.locator('.media-credit')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });

test('nunca pide fotos a free-exercise-db', async ({ page, errors }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('free-exercise-db') && asked.push(r.url()));
  await open(page, 'Muscle-up');
  await expect(page.locator('.media.large.art')).toBeVisible();
  expect(asked).toEqual([]);
  expect(errors).toEqual([]);
});
