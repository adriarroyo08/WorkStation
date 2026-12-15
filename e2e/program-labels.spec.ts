// Verifica las explicaciones en castellano de las siglas de programas en el recorrido inicial,
// sin cortes ni desbordes a 390×844 y 1280×800 en claro y oscuro, y cumpliendo WCAG AA.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1280x800', width: 1280, height: 800 },
] as const;

async function checkLayout(page: Page, label: string) {
  const issues = await page.evaluate(() => {
    const out: string[] = [];
    const W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push(`PAGE scrollWidth ${document.documentElement.scrollWidth} > ${W}`);
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (b.right > W + 1) out.push(`${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 40)} right=${Math.round(b.right)}`);
      if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName))
        out.push(`CLIP ${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 30)} "${(el.textContent ?? '').trim().slice(0, 40)}"`);
    }
    return [...new Set(out)].slice(0, 12);
  });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${label}.png`, fullPage: true });
  expect(issues, label).toEqual([]);
}

async function checkA11y(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(r.violations, label).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const)
  for (const vp of VIEWPORTS)
    test(`siglas de programas a ${vp.name} en modo ${scheme}`, async ({ page, errors }) => {
      void errors;
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Bienvenido a Workstation' })).toBeVisible();

      const pickProgram = page.getByRole('button', {
        name: /Elegir un programa Cuerpo completo \(full body\), 5×5 \(5 series de 5\), empuje, tirón y pierna \(PPL\), torso y pierna…/,
      });
      await expect(pickProgram).toBeVisible();
      await checkA11y(page, `${scheme}-${vp.name}-welcome`);
      await checkLayout(page, `${scheme}-${vp.name}-welcome`);

      await pickProgram.click();
      await expect(page.getByRole('heading', { name: 'Explorar programas' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Cuerpo completo 3 días.*Todo el cuerpo en cada sesión \(full body\)/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /Fuerza 5×5.*5 series de 5 repeticiones por ejercicio/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /Empuje \/ Tirón \/ Pierna \(PPL\)/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /Arnold split.*División clásica de Arnold \(rutina dividida por grupos\)/ })).toBeVisible();
      await checkA11y(page, `${scheme}-${vp.name}-explore`);
      await checkLayout(page, `${scheme}-${vp.name}-explore`);

      await page.getByRole('button', { name: /Fuerza 5×5/ }).click();
      await expect(page.getByRole('heading', { name: 'Fuerza 5×5' })).toBeVisible();
      await expect(page.getByText('5 series de 5 repeticiones por ejercicio')).toBeVisible();
      await checkA11y(page, `${scheme}-${vp.name}-5x5`);
      await checkLayout(page, `${scheme}-${vp.name}-5x5`);

      await page.getByRole('button', { name: 'Volver' }).click();
      await page.getByRole('button', { name: /Arnold split/ }).click();
      await expect(page.getByRole('heading', { name: 'Arnold split' })).toBeVisible();
      await expect(page.getByText('División clásica de Arnold (rutina dividida por grupos)')).toBeVisible();
      await checkA11y(page, `${scheme}-${vp.name}-arnold`);
      await checkLayout(page, `${scheme}-${vp.name}-arnold`);

      // Guardar un programa conserva exactamente el nombre guardado de carpeta y rutinas.
      await page.getByRole('button', { name: 'Guardar programa en mis rutinas' }).click();
      await expect(page.getByRole('button', { name: 'Programa de la carpeta Arnold split' })).toBeVisible();
    });
