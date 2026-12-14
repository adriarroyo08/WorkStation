import { SAMPLE, expect, seed, tab, test } from './fixtures';

for (const [width, height] of [[390, 844], [1280, 800]]) {
  for (const theme of ['light', 'dark']) {
    test(`Controles táctiles a ${width}×${height} en ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await seed(page, { ...SAMPLE, settings: { theme } });
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      async function check(name: string) {
        const control = button(name);
        // Espera al final de la transición de entrada antes de medir.
        await control.click({ trial: true });
        await control.focus();
        await expect(control).toBeFocused();
        const box = await control.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(await control.evaluate((el) => {
          const a = el.getBoundingClientRect();
          return [...document.querySelectorAll('button')].some((other) => {
            const b = other.getBoundingClientRect();
            return other !== el && b.width && b.height && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          });
        })).toBe(false);
      }

      await check('Carpeta');
      await page.screenshot({ path: info.outputPath('carpeta.png'), scale: 'css', animations: 'disabled' });
      await tab(page, 'Historial').click();
      await check('Lista');
      await page.keyboard.press('Tab');
      await expect(button('Calendario')).toBeFocused();
      await expect(button('Calendario')).toHaveCSS('outline-style', 'solid');
      await check('Calendario');
      await page.keyboard.press('Enter');
      await expect(page.locator('.calendar')).toBeVisible();
      await page.screenshot({ path: info.outputPath('historial.png'), scale: 'css', animations: 'disabled' });
      await button('Lista').click();
      await expect(page.locator('.calendar')).toBeHidden();
      await tab(page, 'Entrenar').click();
      await button('Empezar entrenamiento vacío').click();
      await check('Añadir ejercicio');
      await page.screenshot({ path: info.outputPath('ejercicio.png'), scale: 'css', animations: 'disabled' });
    });
  }
}
