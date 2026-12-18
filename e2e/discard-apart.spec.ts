import { test, expect, seed, SAMPLE } from './fixtures';

// #237: en una sesión sin series hechas, Descartar queda aparte de Añadir ejercicio.
for (const scheme of ['light', 'dark'] as const) {
  test(`Descartar separado hasta la primera serie en ${scheme}`, async ({ page, errors }) => {
    void errors;
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await seed(page, SAMPLE);
    await page.locator('.today').getByRole('button', { name: 'Empezar' }).click();
    const add = page.getByRole('button', { name: 'Añadir ejercicio' });
    const discard = page.getByRole('button', { name: 'Descartar entrenamiento' });
    for (const [width, height] of [[390, 844], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await discard.scrollIntoViewIfNeeded();
      const a = (await add.boundingBox())!;
      const d = (await discard.boundingBox())!;
      expect(d.y - (a.y + a.height)).toBeGreaterThanOrEqual(32);
      expect(d.height).toBeGreaterThanOrEqual(44);
      await expect(discard).toHaveClass(/discard-apart/);
      await page.screenshot({ path: `docs/issue-237/${width}-${scheme}-vacia.png` });
    }
    // Cancelar la confirmación no pierde datos.
    await discard.click();
    await page.locator('form.ask').getByRole('button', { name: 'Cancelar' }).click();
    await expect(discard).toBeVisible();
    // Tras la primera serie vuelve a la disposición normal.
    await page.getByLabel('Completar serie').first().click();
    await expect(discard).not.toHaveClass(/discard-apart/);
    await page.setViewportSize({ width: 390, height: 844 });
    await discard.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `docs/issue-237/390-${scheme}-con-serie.png` });
  });
}
