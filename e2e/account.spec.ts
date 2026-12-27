import AxeBuilder from '@axe-core/playwright';
// Cuenta con email en Perfil: tarjeta, registro, recuperación, cambio de cuenta y pantallas de los enlaces del email.
import type { Page, Route } from '@playwright/test';
import { SAMPLE, expect, seed, tab, test } from './fixtures';

const URL_ = 'https://fake-project.supabase.co';
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub: string) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.firma`;

class Mock {
  keys: Record<string, unknown>[] = [];
  keysDeleteFails = 0;
  calls: { path: string; method: string; search: string; body?: unknown; authorization?: string }[] = [];
  deleteStatus = 200;
  /** Id del registro que el servidor rechaza por tamaño; como en la base de datos, se rechaza todo su lote. */
  rejectId: string | null = null;
  saved = new Set<string>();
  async attach(page: Page) {
    await page.context().route(`${URL_}/**`, (r) => this.handle(r));
  }
  private handle(route: Route) {
    const req = route.request();
    const u = new URL(req.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    this.calls.push({ path: u.pathname, method: req.method(), search: u.search, body: req.postData() ? req.postDataJSON() : undefined, authorization: req.headers().authorization });
    if (u.pathname === '/functions/v1/delete-account') return json({ deleted: this.deleteStatus === 200 }, this.deleteStatus);
    if (u.pathname === '/auth/v1/token') {
      const { email } = req.postDataJSON() as { email: string };
      const id = email.startsWith('ana') ? 'user-ana' : 'user-bea';
      return json({ access_token: jwt(id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id, aud: 'authenticated', email } });
    }
    if (u.pathname === '/auth/v1/signup') return json({ id: 'user-nuevo', aud: 'authenticated', email: 'nueva@example.com', identities: [{ id: 'x' }] });
    if (u.pathname === '/auth/v1/recover') return json({});
    if (u.pathname === '/auth/v1/user') return json({ id: 'user-ana', aud: 'authenticated', email: 'ana@example.com' });
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (u.pathname === '/rest/v1/records') {
      if (req.method() === 'GET') return json([]);
      const rows = req.postDataJSON() as { id: string }[];
      if (rows.some((r) => r.id === this.rejectId)) return json({ code: 'WS413', message: 'Este registro es demasiado grande para la nube (máximo 1 MB).' }, 413);
      rows.forEach((r) => this.saved.add(r.id));
      return route.fulfill({ status: 201, body: '' });
    }
    if (u.pathname === '/rest/v1/api_keys') {
      if (req.method() !== 'DELETE') return json(this.keys);
      if (this.keysDeleteFails-- > 0) return json({ message: 'fallo' }, 500);
      this.keys = [];
      return route.fulfill({ status: 204 });
    }
    return json({}, 404);
  }
  hit = (path: string) => this.calls.filter((c) => c.path === path);
}

// Deja la app apuntando al Supabase simulado (como si fuera el integrado en el build).
async function configure(page: Page, extra: Record<string, unknown> = {}) {
  await page.goto('/');
  await page.evaluate(
    ({ cfg, extra }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onupgradeneeded = () => open.result.createObjectStore('keyval');
        open.onsuccess = () => {
          const tx = open.result.transaction('keyval', 'readwrite');
          tx.objectStore('keyval').put(cfg, 'cloud-config');
          for (const [k, v] of Object.entries(extra)) tx.objectStore('keyval').put(v, k);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    { cfg: { url: URL_, anonKey: 'anon-key' }, extra },
  );
  await page.reload();
}

const toEmail = async (page: Page) => {
  await tab(page, 'Perfil').click();
  await page.getByRole('button', { name: 'Continuar con email' }).click();
};
async function login(page: Page, email: string) {
  await toEmail(page);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
}

test('sin sesión, Perfil abre con la tarjeta de cuenta y el registro avisa del email', async ({ page, errors }) => {
  void errors;
  const mock = new Mock();
  await mock.attach(page);
  await configure(page);
  await tab(page, 'Perfil').click();
  await expect(page.getByText('Inicia sesión para sincronizar')).toBeVisible();
  // La tarjeta va la primera: antes que las estadísticas.
  const top = await page.locator('section .account').boundingBox();
  const stats = await page.locator('.stats.four').boundingBox();
  expect(top!.y).toBeLessThan(stats!.y);
  await page.getByRole('button', { name: 'Continuar con email' }).click();
  await page.getByRole('button', { name: 'No tengo cuenta' }).click();
  await page.getByLabel('Email').fill('nueva@example.com');
  const create = page.getByRole('button', { name: 'Crear cuenta', exact: true });
  await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
  await expect(create).toBeDisabled(); // sin mayúscula
  await page.getByLabel('Contraseña', { exact: true }).fill('Secreto123');
  await page.getByLabel('Repetir contraseña').fill('Secreto12');
  await expect(page.getByText('Las contraseñas no coinciden.')).toBeVisible();
  await expect(create).toBeDisabled();
  await page.getByLabel('Repetir contraseña').fill('Secreto123');
  await expect(page.getByRole('checkbox')).toHaveCount(0); // proyecto propio: sin petición de consentimiento
  await create.click();
  await expect(page.getByText('Te hemos enviado un email')).toBeVisible();
  const signup = mock.hit('/auth/v1/signup')[0];
  expect(new URLSearchParams(signup.search).get('redirect_to')).toBe(`${new URL(page.url()).origin}/`);
});

test('sin VITE_GOOGLE_WEB_CLIENT_ID no hay botón de Google', async ({ page, errors }) => {
  void errors;
  await new Mock().attach(page);
  await configure(page);
  await tab(page, 'Perfil').click();
  await expect(page.getByRole('button', { name: 'Continuar con email' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar con Google' })).toHaveCount(0);
});

test('con sesión, la tarjeta muestra el email y Cerrar sesión', async ({ page, errors }) => {
  void errors;
  await new Mock().attach(page);
  await configure(page);
  await login(page, 'ana@example.com');
  await expect(page.locator('.account')).toContainText('ana@example.com');
  await expect(page.getByRole('dialog')).toHaveCount(0); // proyecto propio: sin petición de consentimiento
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByText('Inicia sesión para sincronizar')).toBeVisible();
});

const openDeleteAccount = async (page: Page) => {
  await page.getByRole('button', { name: 'Borrar cuenta' }).click();
  return page.getByRole('dialog', { name: '¿Borrar tu cuenta?' });
};

test('borrar la cuenta pide confirmación, usa la sesión y deja la app sin sesión', async ({ page, errors }) => {
  void errors;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const mock = new Mock();
  await mock.attach(page);
  await configure(page);
  await login(page, 'ana@example.com');
  const dialog = await openDeleteAccount(page);
  const confirm = dialog.getByRole('button', { name: 'Borrar definitivamente' });
  await expect(dialog.getByLabel('Escribe BORRAR para confirmar')).toBeFocused();
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Escribe BORRAR para confirmar').fill('borra');
  await expect(confirm).toBeDisabled();
  expect((await new AxeBuilder({ page }).include('.sheet').analyze()).violations).toEqual([]);
  await dialog.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR');
  await confirm.click();
  await expect(page.getByText('Inicia sesión para sincronizar')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const [call] = mock.hit('/functions/v1/delete-account').filter((c) => c.method === 'POST');
  const payload = call.authorization!.replace('Bearer ', '').split('.')[1];
  expect(JSON.parse(Buffer.from(payload, 'base64url').toString()).sub).toBe('user-ana');
});

test('si falla el borrado de la cuenta, avisa y mantiene la sesión', async ({ page, errors }) => {
  void errors;
  const mock = new Mock();
  mock.deleteStatus = 502;
  await mock.attach(page);
  await configure(page);
  await login(page, 'ana@example.com');
  const dialog = await openDeleteAccount(page);
  await dialog.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR');
  await dialog.getByRole('button', { name: 'Borrar definitivamente' }).click();
  await expect(dialog.getByRole('alert')).toContainText('No se ha podido borrar la cuenta');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('.account')).toContainText('ana@example.com');
});

test('¿Olvidaste tu contraseña? pide el email de recuperación', async ({ page, errors }) => {
  void errors;
  const mock = new Mock();
  await mock.attach(page);
  await configure(page);
  await toEmail(page);
  await page.getByLabel('Email').fill('ana@example.com');
  await page.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page.getByText(/Te hemos enviado un email/)).toBeVisible();
  expect(mock.hit('/auth/v1/recover')).toHaveLength(1);
});

test('al entrar con otra cuenta sale el diálogo propio, no el del navegador', async ({ page, errors }) => {
  void errors;
  await new Mock().attach(page);
  await configure(page);
  await login(page, 'ana@example.com');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await toEmail(page);
  await page.getByLabel('Email').fill('bea@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Has entrado con otra cuenta' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Subir también estos datos' })).toBeVisible();
  await dlg.getByRole('button', { name: 'Empezar de cero' }).click();
  await expect(dlg).toHaveCount(0);
});

test('"Subir también estos datos" sube lo de este dispositivo a la cuenta nueva', async ({ page, errors }) => {
  void errors;
  const mock = new Mock();
  await mock.attach(page);
  await seed(page, SAMPLE);
  await configure(page);
  await login(page, 'ana@example.com');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await toEmail(page);
  const posts = () => mock.calls.filter((c) => c.path === '/rest/v1/records' && c.method === 'POST').length;
  const before = posts();
  await page.getByLabel('Email').fill('bea@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await page.getByRole('button', { name: 'Subir también estos datos' }).click();
  await expect.poll(posts).toBeGreaterThan(before);
});

test('con el diálogo de cambio de cuenta abierto no se sube nada a la cuenta nueva', async ({ page, errors }) => {
  void errors;
  const mock = new Mock();
  await mock.attach(page);
  await configure(page);
  await login(page, 'ana@example.com');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByRole('button', { name: 'Cambiar tema' }).click(); // cambio local pendiente
  await toEmail(page);
  const posts = () => mock.calls.filter((c) => c.path === '/rest/v1/records' && c.method === 'POST').length;
  const before = posts();
  await page.getByLabel('Email').fill('bea@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('secreto123');
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Has entrado con otra cuenta' });
  await expect(dlg).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(800);
  expect(posts()).toBe(before);
  await dlg.getByRole('button', { name: 'Subir también estos datos' }).click();
  await expect.poll(posts).toBeGreaterThan(before);
});

test('un registro rechazado por límite no bloquea el resto, se explica, no se reintenta solo y sigue en el dispositivo', async ({ page, errors }) => {
  void errors;
  const mock = new Mock();
  mock.rejectId = 'w1';
  await mock.attach(page);
  await seed(page, SAMPLE);
  await configure(page);
  await login(page, 'ana@example.com');
  const aviso = page.getByText('Algunos registros son demasiado grandes para la nube y no se han subido. Siguen guardados en este dispositivo.');
  await expect(aviso).toBeVisible();
  await expect(page.getByText('1 pendientes')).toBeVisible();
  expect([...mock.saved].sort()).toEqual(expect.arrayContaining(['w0', 'w2', 'm1', 'ta', 'pa', 'f']));
  expect(mock.saved.has('w1')).toBe(false);

  // Sin bucle: en reposo no vuelve a enviar nada, tampoco al recuperar la conexión.
  const posts = () => mock.hit('/rest/v1/records').filter((c) => c.method === 'POST').length;
  const quietas = posts();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(2500);
  expect(posts()).toBe(quietas);

  // A petición del usuario sí se reintenta, sin decir "Sincronizado" si sigue fallando.
  await page.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await expect.poll(posts).toBeGreaterThan(quietas);
  await expect(aviso).toBeVisible();
  await expect(page.getByText('Sincronizado', { exact: true })).toHaveCount(0);

  // El dato rechazado sigue en local y se sube cuando el servidor lo admite.
  expect(
    await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const open = indexedDB.open('keyval-store');
          open.onsuccess = () => {
            const get = open.result.transaction('keyval').objectStore('keyval').get('data');
            get.onsuccess = () => resolve((get.result as { workouts: { id: string }[] }).workouts.map((w) => w.id));
          };
        }),
    ),
  ).toContain('w1');
  mock.rejectId = null;
  await page.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await expect(aviso).toHaveCount(0);
  expect(mock.saved.has('w1')).toBe(true);
});

test.describe('enlaces del email', () => {
  test.use({ onboarded: false });
  const tokens = (type: string) => `#access_token=${jwt('user-ana')}&expires_in=3600&refresh_token=r&token_type=bearer&type=${type}`;

  test('recuperación: pide la nueva contraseña, sin tour por encima', async ({ page, errors }) => {
    void errors;
    const mock = new Mock();
    await mock.attach(page);
    await configure(page);
    await page.goto(`/${tokens('recovery')}`);
    await page.reload(); // la misma página con otro hash no recarga la app
    await expect(page.getByRole('heading', { name: 'Elige tu nueva contraseña' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Bienvenida' })).toHaveCount(0);
    await page.getByLabel('Nueva contraseña').fill('OtraClave-1');
    await page.getByLabel('Repetir contraseña').fill('OtraClave-1');
    await expect(page.getByRole('checkbox')).toHaveCount(0); // sin keys no hay nada que ofrecer
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByText('Contraseña actualizada')).toBeVisible();
    expect(mock.calls.some((c) => c.path === '/auth/v1/user' && c.method === 'PUT')).toBe(true);
    expect(keyDeletes(mock)).toHaveLength(0);
  });

  const keyDeletes = (mock: Mock) => mock.calls.filter((c) => c.path === '/rest/v1/api_keys' && c.method === 'DELETE');
  const SOME_KEYS = [
    { id: 'k1', name: 'Claude', key_prefix: 'ws_claude', expires_at: null },
    { id: 'k2', name: 'Reloj (subida automática)', key_prefix: 'ws_reloj', expires_at: null },
    { id: 'k3', name: 'Caducada', key_prefix: 'ws_vieja', expires_at: '2026-01-02T12:00:00Z' },
  ];
  async function openRecovery(page: Page, mock: Mock) {
    mock.keys = SOME_KEYS;
    await mock.attach(page);
    await configure(page);
    await page.goto(`/${tokens('recovery')}`);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Elige tu nueva contraseña' })).toBeVisible();
    await page.getByLabel('Nueva contraseña').fill('OtraClave-1');
    await page.getByLabel('Repetir contraseña').fill('OtraClave-1');
  }
  const revokeBox = (page: Page) => page.getByRole('checkbox', { name: 'Revocar todas las API keys (2)' });

  test('recuperación: muestra las keys activas y las revoca por defecto tras guardar', async ({ page, errors }, testInfo) => {
    void errors;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const mock = new Mock();
    await openRecovery(page, mock);
    await expect(revokeBox(page)).toBeChecked();
    const list = page.getByRole('region', { name: 'API keys de tu cuenta' });
    await expect(list).toContainText('Reloj (subida automática)');
    await expect(list).not.toContainText('Caducada');
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);
    const screenshot = testInfo.outputPath('recuperacion-api-keys.png');
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach('Nueva contraseña con API keys activas', { path: screenshot, contentType: 'image/png' });
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByText('Las API keys se han revocado y ya no funcionan.', { exact: false })).toBeVisible();
    const [del] = keyDeletes(mock);
    expect(new URLSearchParams(del.search).get('user_id')).toBe('eq.user-ana');
    const put = mock.calls.findIndex((c) => c.path === '/auth/v1/user' && c.method === 'PUT');
    expect(put).toBeGreaterThanOrEqual(0);
    expect(put).toBeLessThan(mock.calls.indexOf(del));
  });

  test('recuperación: se pueden conservar las keys', async ({ page, errors }) => {
    void errors;
    const mock = new Mock();
    await openRecovery(page, mock);
    await revokeBox(page).uncheck();
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByText('Tus 2 API keys siguen activas.', { exact: false })).toBeVisible();
    expect(keyDeletes(mock)).toHaveLength(0);
  });

  test('recuperación: si revocar falla lo dice y se reintenta sin cambiar otra vez la contraseña', async ({ page, errors }) => {
    void errors;
    const mock = new Mock();
    mock.keysDeleteFails = 1;
    await openRecovery(page, mock);
    await expect(revokeBox(page)).toBeChecked();
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByRole('alert')).toContainText('No se han podido revocar las API keys y siguen activas.');
    await page.getByRole('button', { name: 'Reintentar la revocación' }).click();
    await expect(page.getByText('Las API keys se han revocado y ya no funcionan.', { exact: false })).toBeVisible();
    expect(keyDeletes(mock)).toHaveLength(2);
    expect(mock.calls.filter((c) => c.path === '/auth/v1/user' && c.method === 'PUT')).toHaveLength(1);
  });

  test('confirmación: Cuenta confirmada', async ({ page, errors }) => {
    void errors;
    await new Mock().attach(page);
    await configure(page);
    await page.goto(`/${tokens('signup')}`);
    await page.reload(); // la misma página con otro hash no recarga la app
    await expect(page.getByRole('heading', { name: 'Cuenta confirmada' })).toBeVisible();
    await expect(page.getByText('Vuelve a la app e inicia sesión.')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Bienvenida' })).toHaveCount(0);
  });

  test('confirmación con otra cuenta anterior: sale la pregunta propia', async ({ page, errors }) => {
    void errors;
    await new Mock().attach(page);
    await configure(page, { 'cloud-last-user': 'user-otra' });
    await page.goto(`/${tokens('signup')}`);
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Has entrado con otra cuenta' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cuenta confirmada' })).toBeVisible();
  });

  test('enlace caducado: mensaje en español', async ({ page, errors }) => {
    void errors;
    await new Mock().attach(page);
    await configure(page);
    await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await page.reload();
    await expect(page.getByText('El enlace ha caducado o ya se usó. Vuelve a pedirlo desde la app.')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Bienvenida' })).toHaveCount(0);
  });
});

for (const scheme of ['light', 'dark'] as const)
  test(`API keys: caducidad, teclado y accesibilidad ${scheme}`, async ({ page, errors }, testInfo) => {
    void errors;
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const mock = new Mock();
    await mock.attach(page);
    const rows: Record<string, unknown>[] = [
      { id: 'old', name: 'Antigua', key_prefix: 'ws_old', scope: 'read', created_at: '2026-01-01T12:00:00Z', last_used_at: '2026-10-29T12:00:00Z', expires_at: null },
      { id: 'expired', name: 'Caducada', key_prefix: 'ws_exp', scope: 'write', created_at: '2026-01-01T12:00:00Z', last_used_at: null, expires_at: '2026-01-02T12:00:00Z' },
    ];
    const inserts: Record<string, unknown>[] = [];
    await page.context().route(`${URL_}/rest/v1/api_keys**`, async (route) => {
      const req = route.request();
      if (req.method() === 'POST') {
        const body = req.postDataJSON();
        inserts.push(body);
        rows.push({ ...body, id: `key-${inserts.length}`, created_at: new Date().toISOString(), last_used_at: null });
      } else if (req.method() === 'DELETE') {
        rows.splice(
          rows.findIndex((r) => `eq.${r.id}` === new URL(req.url()).searchParams.get('id')),
          1,
        );
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(req.method() === 'GET' ? rows : {}) });
    });
    await configure(page);
    await login(page, 'ana@example.com');
    await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
    const generate = page.getByRole('button', { name: 'Generar API key' });
    await generate.scrollIntoViewIfNeeded();
    await expect(page.getByText('Sin caducidad', { exact: false }).last()).toBeVisible();
    await expect(page.getByText(/Caducada desde/)).toBeVisible();
    await page.getByLabel('Nombre de la API key').fill('Temporal');
    await page.getByLabel('Permisos de la API key').selectOption('write');
    const expiry = page.getByLabel('Caducidad', { exact: true });
    await expiry.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    const date = page.getByLabel('Fecha de caducidad (hora local)');
    await expect(date).toBeFocused();
    await date.fill('2020-01-01T12:00');
    await generate.click();
    await expect(page.getByText('Elige una fecha de caducidad futura')).toBeVisible();
    expect(inserts).toHaveLength(0);
    await date.fill('2099-12-31T12:00');
    await generate.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Tu nueva API key', { exact: true })).toBeVisible();
    expect(inserts[0]).toMatchObject({ name: 'Temporal', scope: 'write', expires_at: await date.evaluate((el) => new Date((el as HTMLInputElement).value).toISOString()) });
    expect(inserts[0].key_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(inserts[0]).not.toHaveProperty('key');
    const secret = await page.locator('.new-key .key-text').first().innerText();
    expect(JSON.stringify(inserts)).not.toContain(secret);
    // Portapapeles simulado: no se contacta con ningún cliente externo.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            (window as Window & { copied?: string }).copied = text;
          },
        },
      });
    });
    const guides = page.getByRole('region', { name: 'Guías de conexión MCP' });
    await expect(guides).toContainText('2026-11-02');
    await guides.getByRole('button', { name: 'Copiar URL del servidor', exact: true }).click();
    const copied = () => page.evaluate(() => (window as Window & { copied?: string }).copied);
    expect(await copied()).toBe(`${URL_}/functions/v1/mcp`);
    for (const name of ['Claude remoto', 'ChatGPT', 'Gemini CLI', 'Claude Code']) {
      const summary = guides.locator('summary', { hasText: name });
      await summary.focus();
      await page.keyboard.press('Enter');
      const detail = summary.locator('..');
      const link = detail.getByRole('link', { name: `Documentación oficial de ${name}`, exact: true });
      await expect(link).toHaveAttribute('href', /^https:\/\//);
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      if (name === 'ChatGPT') {
        await expect(detail).toContainText('no está soportada');
        await expect(detail.getByRole('button')).toHaveCount(0);
      } else {
        const button = detail.getByRole('button');
        await button.focus();
        await page.keyboard.press('Enter');
        if (name === 'Claude remoto') expect(await copied()).toBe(`Bearer ${secret}`);
        else {
          const config = JSON.parse((await copied())!).mcpServers.workstation;
          expect(config.headers.Authorization).toBe(`Bearer ${secret}`);
          expect(config.url ?? config.httpUrl).toBe(`${URL_}/functions/v1/mcp`);
          expect(config.type).toBe(name === 'Claude Code' ? 'http' : undefined);
        }
      }
    }
    expect(mock.calls.every((c) => !c.search.includes(secret))).toBe(true);
    expect(JSON.stringify(mock.calls)).not.toContain(secret);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([]);
    await expect(page.getByText('Copiado', { exact: true })).toHaveCount(0);
    await page.setViewportSize({ width: 393, height: 3000 });
    const guideScreenshot = testInfo.outputPath(`mcp-guides-${scheme}.png`);
    await guides.screenshot({ path: guideScreenshot });
    await testInfo.attach(`Guías ${scheme}, teclado y movimiento reducido`, { path: guideScreenshot, contentType: 'image/png' });
    await page.getByRole('button', { name: 'Ya la he guardado' }).click();
    await expect(page.getByText(secret, { exact: true })).toHaveCount(0);
    await expect(guides.getByRole('button', { name: /Copiar configuración|Copiar valor/ })).toHaveCount(0);
    await expiry.selectOption('none');
    await generate.click();
    await expect.poll(() => inserts.length).toBe(2);
    expect(inserts[1].expires_at).toBeNull();
    await page.getByRole('button', { name: 'Ya la he guardado' }).click();
    await page.getByRole('button', { name: 'Revocar Caducada' }).click();
    await page.locator('form.ask').getByRole('button', { name: 'Revocar' }).click();
    await expect(page.getByRole('button', { name: 'Revocar Caducada' })).toHaveCount(0);
    await expect(page.getByText(/último uso/)).toBeVisible();
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(audit.violations).toEqual([]);
    await expiry.selectOption('date');
    await expect(page.getByText('Key revocada', { exact: true })).toHaveCount(0);
    await page.setViewportSize({ width: 393, height: 1800 });
    await date.focus();
    const screenshot = testInfo.outputPath(`api-keys-after-${scheme}.png`);
    await generate.locator('..').screenshot({ path: screenshot });
    await testInfo.attach(`API keys ${scheme}, teclado y movimiento reducido`, { path: screenshot, contentType: 'image/png' });
    await page.reload();
    await tab(page, 'Perfil').click();
    await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
    await expect(page.getByText('Tu nueva API key', { exact: true })).toHaveCount(0);
  });
