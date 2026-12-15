import { apiKeyExpiry, type RecoveryApiKey } from '../../shared/api-keys';
// Cuenta y sincronización con Supabase (opcional). Sin configurar, la app funciona igual que siempre: todo local.
// - Cola de cambios pendientes (sobrevive a recargas y a estar sin conexión).
// - Descarga incremental por `updated_at` y aviso en tiempo real desde otros dispositivos.
import type { RealtimeChannel, SupabaseClient, User } from '@supabase/supabase-js';
import { del, get, set, update } from 'idb-keyval';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { applyRemote, createSyncQueue, diff, estimateClockOffset, initialUpload, mergePending, rebaseSnapshot, recordKey, snapshot, type SyncRecord } from '../../shared/sync';
import type { WorkstationData } from '../../shared/types';
import { useStore } from './store';
import { emptyData } from '../../shared/data';
import { snapshot as snapshotBackup } from './backups';
import { isNative, native } from './native';
import { makeNonce } from '../../shared/nonce';
import { deletionErrorMessage } from '../../shared/account-deletion';
import { syncLimitMessage, uploadRecords, type SyncLimitCode } from '../../shared/sync-limits';
import { healthConsentMetadata, healthConsentStep, newHealthConsent, pendingHealthConsent, type HealthConsent } from '../../shared/health-consent';

export interface CloudConfig {
  url: string;
  anonKey: string;
}

export interface CloudState {
  configured: boolean;
  email: string | null;
  /** Nombre y foto del perfil de Google (con email/contraseña no hay). */
  name: string | null;
  avatar: string | null;
  status: 'off' | 'signed-out' | 'consent' | 'syncing' | 'idle' | 'offline' | 'error';
  pending: number;
  lastSync: string | null;
  error: string | null;
  /** Llegó el enlace de "recuperar contraseña": toca elegir una nueva. */
  recovery: boolean;
  /** Sesión llegada por el enlace de confirmación del email (solo en la web). */
  justConfirmed: boolean;
  /** El enlace del email llegó con error (caducado, ya usado). */
  linkError: string | null;
  /** Consentimiento de medidas y pulso. Salvo con 'ok', nada se sincroniza ni se emite la key del reloj. */
  consent: 'ok' | 'checking' | 'required';
}

const ENV: CloudConfig = { url: import.meta.env.VITE_SUPABASE_URL ?? '', anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '' };

let cfg: CloudConfig = ENV;
// Supabase deja los tokens en el hash del enlace del email (#access_token=…&type=signup|recovery) y supabase-js lo consume al crear el cliente.
const authHash = typeof location === 'undefined' ? '' : /[#&](access_token|error)=/.test(location.hash) ? location.hash : '';
const hashType = new URLSearchParams(authHash.slice(1)).get('type');
/** ¿La página se abrió desde un enlace de email de Supabase? (el tour no debe taparlo) */
export const openedFromAuthLink = !!authHash;
let state: CloudState = {
  configured: !!(ENV.url && ENV.anonKey),
  email: null,
  name: null,
  avatar: null,
  status: 'off',
  pending: 0,
  lastSync: null,
  error: null,
  recovery: hashType === 'recovery',
  // Solo los enlaces de email llevan `type`; al volver de Google (OAuth) la sesión entra directa, sin pantalla de "cuenta confirmada".
  justConfirmed: /[#&]access_token=/.test(authHash) && !!hashType && hashType !== 'recovery',
  linkError: /[#&]error=/.test(authHash) ? 'El enlace ha caducado o ya se usó. Vuelve a pedirlo desde la app.' : null,
  consent: 'ok',
};
const subs = new Set<() => void>();
const emit = (p: Partial<CloudState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
export const useCloud = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  );

let client: SupabaseClient | null = null;
/** Arranque en curso: las acciones de cuenta lo esperan (si no, un envío muy rápido vería el cliente aún sin crear). */
let ready: Promise<unknown> = Promise.resolve();
let channel: RealtimeChannel | null = null;
let userId: string | null = null;
/** Mientras el diálogo de cambio de cuenta está abierto, nada se sube: iría a la cuenta nueva. */
let switching = false;
let pending = new Map<string, SyncRecord>();
let pendingLoad: 'loading' | 'failed' | 'ready' = 'loading';
const queueSync = createSyncQueue();
/** Cambios pendientes que el servidor rechaza por tamaño o cuota: no se reenvían hasta que cambien o se pida a mano. */
const blocked = new Map<string, { client_updated_at: string; code: SyncLimitCode }>();
let cursor = '1970-01-01T00:00:00Z';
// Desfase del reloj local respecto al servidor (ms) y subidas recientes con las que medirlo.
let clockOffset = 0;
const inflight = new Map<string, { client_updated_at: string; sentAt: number; receivedAt: number }>();
/** Hora "del servidor" para fechar los cambios locales. */
const serverNow = () => new Date(Date.now() + clockOffset).toISOString();
let getData: () => WorkstationData = () => {
  throw new Error('store no listo');
};
/** Aplica datos remotos sobre el estado más reciente del store (no sobre el del último render). */
let applyData: (fn: (d: WorkstationData) => WorkstationData) => void = () => {};

const savePending = async () => {
  if (pendingLoad === 'loading') return;
  if (pendingLoad === 'failed') {
    // Hasta completar setup, cada escritura debe preservar la cola que no pudimos leer.
    const local = new Map(pending);
    await update<SyncRecord[]>('cloud-pending', (stored) => [...mergePending(stored ?? [], local).values()]);
    return;
  }
  await set('cloud-pending', [...pending.values()]);
};

async function makeClient(): Promise<SupabaseClient | null> {
  if (!cfg.url || !cfg.anonKey) return null;
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ws-auth' } });
}

async function setup() {
  pendingLoad = 'loading';
  try {
    const stored = await get<CloudConfig>('cloud-config');
    if (stored?.url && stored.anonKey) cfg = stored;
    pending = mergePending((await get<SyncRecord[]>('cloud-pending')) ?? [], pending);
    pendingLoad = 'ready';
  } catch (error) {
    pendingLoad = 'failed';
    if (pending.size) await savePending();
    throw error;
  }
  await savePending();
  clockOffset = (await get<number>('cloud-clock-offset')) ?? 0;
  emit({ configured: !!(cfg.url && cfg.anonKey), pending: pending.size });
  client = await makeClient();
  if (!client) return emit({ status: 'off' });
  const setupClient = client;
  setupClient.auth.onAuthStateChange((e, session) => {
    if (client !== setupClient) return;
    if (e === 'PASSWORD_RECOVERY') emit({ recovery: true });
    const uid = session?.user.id ?? null;
    if (uid === userId) return;
    userId = uid;
    if (uid) {
      const m = session!.user.user_metadata ?? {};
      emit({ name: m.full_name ?? m.name ?? null, avatar: m.avatar_url ?? m.picture ?? null });
      onSignedIn(session!.user);
    } else {
      channel?.unsubscribe();
      channel = null;
      resumeConsent = null;
      emit({ email: null, name: null, avatar: null, status: 'signed-out', consent: 'ok' });
    }
  });
  const { data } = await client.auth.getSession();
  if (!data.session) emit({ status: 'signed-out' });
}

// La interfaz registra aquí su diálogo; sin él, se suben también los datos del dispositivo.
let askSwitch: (email: string | null) => Promise<'fresh' | 'merge'> = async () => 'merge';
export const setAccountSwitchPrompt = (fn: typeof askSwitch) => void (askSwitch = fn);

const PUBLIC_URL = 'https://adriarroyo08.github.io/WorkStation/';
/** Dónde abren los enlaces de los emails: en el APK la web publicada; en la web, esta misma (BASE_URL puede ser relativa). */
const redirectUrl = () => (isNative() ? PUBLIC_URL : new URL(import.meta.env.BASE_URL, location.origin + location.pathname).href);

const ES: [RegExp, string][] = [
  [/invalid login credentials/i, 'Email o contraseña incorrectos.'],
  [/email not confirmed/i, 'Aún no has confirmado tu email. Revisa tu bandeja de entrada.'],
  [/already registered|already been registered/i, 'Ya existe una cuenta con ese email. Inicia sesión.'],
  [/password should be|weak password|at least \d+ char/i, 'La contraseña es demasiado débil: usa 8 caracteres o más, con mayúsculas, minúsculas y números.'],
  [/different from the old/i, 'La nueva contraseña debe ser distinta de la anterior.'],
  [/rate limit|only request this after|too many/i, 'Demasiados intentos. Espera un momento y vuelve a probar.'],
  [/invalid email|unable to validate email/i, 'Ese email no parece válido.'],
  [/auth session missing/i, 'El enlace ha caducado. Vuelve a pedirlo desde la app.'],
  [/expired|invalid.*(token|otp|link)|otp/i, 'El enlace o el código ha caducado. Vuelve a pedirlo desde la app.'],
  [/signups? not allowed|signup.*disabled/i, 'Ahora mismo no se pueden crear cuentas nuevas.'],
  [/provider is not enabled|unsupported provider/i, 'Este método de inicio de sesión no está activado.'],
  [/user not found/i, 'No hay ninguna cuenta con ese email.'],
  [/failed to fetch|network ?error|networkerror|load failed/i, 'Sin conexión con el servidor. Revisa tu conexión.'],
];
// Supabase responde en inglés: lo traducimos y, si no lo reconocemos, damos un mensaje genérico en español.
const friendly = (m: string) => {
  const es = ES.find(([re]) => re.test(m))?.[1];
  if (!es) console.warn('Error de cuenta sin traducir:', m);
  return new Error(es ?? 'No se ha podido completar. Inténtalo de nuevo en un momento.');
};

// Lo marcado antes de salir a Google: la redirección recarga la app y signInWithIdToken no admite metadatos.
const CONSENT_PENDING = 'cloud-consent-pending';
/** Comprobación de consentimiento que no se pudo hacer (sin conexión): se repite al volver la red o al sincronizar a mano. */
let resumeConsent: (() => Promise<void>) | null = null;
const retryConsent = () => {
  const resume = resumeConsent;
  resumeConsent = null;
  return resume?.();
};

async function settleConsent(user: User): Promise<'allow' | 'ask' | 'unknown'> {
  const pending = pendingHealthConsent(await get(CONSENT_PENDING));
  await del(CONSENT_PENDING);
  const stepFor = (metadata: unknown) => healthConsentStep({ sharedProject: cloud.builtIn(), metadata, pending });
  let step = stepFor(user.user_metadata);
  if (step === 'ask') {
    // La sesión guardada puede ser anterior a aceptar en otro dispositivo: manda lo que diga el servidor.
    const { data, error } = await client!.auth.getUser();
    if (error) return 'unknown';
    step = stepFor(data.user.user_metadata);
  }
  if (step !== 'save') return step;
  const { error } = await client!.auth.updateUser({ data: healthConsentMetadata(pending!) });
  return error ? 'ask' : 'allow';
}

async function onSignedIn(user: User): Promise<void> {
  const uid = user.id;
  const email = user.email ?? null;
  // Antes del primer await: un cambio local no debe colarse mientras se comprueba.
  emit({ email, status: 'syncing', error: null, consent: cloud.builtIn() ? 'checking' : 'ok' });
  const result = cloud.builtIn() ? await settleConsent(user).catch(() => 'unknown' as const) : 'allow';
  if (userId !== uid) return;
  if (result === 'unknown') {
    resumeConsent = () => onSignedIn(user);
    return emit(navigator.onLine ? { status: 'error', error: 'No se ha podido comprobar tu consentimiento. Inténtalo de nuevo en un momento.' } : { status: 'offline' });
  }
  if (result === 'ask') {
    // La key que ya tuviera el móvil también sube datos del reloj: se revoca y se emite otra al aceptar.
    if (native.watchUploadUser()) native.setWatchUpload('');
    return emit({ status: 'consent', consent: 'required' });
  }
  emit({ consent: 'ok' });
  await startSync(uid, email);
}

const startSync = (uid: string, email: string | null) => queueSync(async () => {
  if (userId !== uid) return;
  // Otra cuenta en este dispositivo: no mezclar sus datos con los de la anterior sin preguntar.
  switching = true;
  try {
    const last = await get<string>('cloud-last-user');
    if (last && last !== uid && (await askSwitch(email)) === 'fresh') {
      await snapshotBackup(getData(), 'antes de cambiar de cuenta');
      pending.clear();
      await savePending();
      applyData(() => emptyData());
    }
  } finally {
    switching = false;
  }
  await set('cloud-last-user', uid);
  cursor = (await get<string>(`cloud-cursor:${uid}`)) ?? '1970-01-01T00:00:00Z';
  const firstTime = !(await get<boolean>(`cloud-init:${uid}`));
  try {
    const remoteKeys = await pull();
    if (firstTime) {
      // Primera vez en este dispositivo: sube lo que solo existe aquí.
      for (const r of initialUpload(getData(), remoteKeys)) if (!pending.has(recordKey(r.collection, r.id))) pending.set(recordKey(r.collection, r.id), r);
      await savePending(); // antes de marcar la primera vez como hecha: si la subida falla, la cola sobrevive
      await set(`cloud-init:${uid}`, true);
    }
    await flushPass();
  } catch (e) {
    emit({ status: 'error', error: (e as Error).message });
  }
  channel?.unsubscribe();
  channel = client!
    .channel(`records-${uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${uid}` }, () => schedule(pullOnly, 400))
    .subscribe();
});

// Descarga lo nuevo desde el último cursor y lo aplica. Devuelve las claves remotas vistas.
async function pull(): Promise<Set<string>> {
  const seen = new Set<string>();
  if (!client || !userId) return seen;
  // Se relee una pequeña ventana anterior al cursor: una transacción que empezó antes puede confirmarse después
  // de que otra haya movido el cursor. Aplicar dos veces la misma fila no cambia nada (gana la más reciente).
  let from = new Date(Math.max(0, Date.parse(cursor) - 60_000)).toISOString();
  for (;;) {
    const { data, error } = await client.from('records').select('*').gt('updated_at', from).order('updated_at', { ascending: true }).limit(1000);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as SyncRecord[];
    if (!rows.length) break;
    rows.forEach((r) => seen.add(recordKey(r.collection, r.id)));
    const pendingTs = new Map([...pending].map(([k, r]) => [k, r.client_updated_at]));
    applyData((d) => {
      const res = applyRemote(d, rows, pendingTs);
      return res.changed ? res.data : d;
    });
    // Si en la nube hay una versión igual o más nueva que un cambio pendiente, ese cambio ya no debe subirse.
    let dropped = false;
    for (const r of rows) {
      const k = recordKey(r.collection, r.id);
      const p = pending.get(k);
      if (p && Date.parse(p.client_updated_at) <= Date.parse(r.client_updated_at)) dropped = pending.delete(k) || dropped;
    }
    if (dropped) await savePending();
    // Filas que acabamos de subir: su updated_at (hora del servidor) permite medir el desfase del reloj.
    const samples = rows.flatMap((r) => {
      const f = inflight.get(recordKey(r.collection, r.id));
      return f && r.updated_at && f.client_updated_at === r.client_updated_at ? [{ serverAt: r.updated_at, sentAt: f.sentAt, receivedAt: f.receivedAt }] : [];
    });
    const off = estimateClockOffset(samples);
    if (off !== undefined) {
      clockOffset = Math.abs(off) < 2000 ? 0 : off; // por debajo de 2 s es solo latencia
      inflight.clear();
      await set('cloud-clock-offset', clockOffset);
    }
    from = rows[rows.length - 1].updated_at ?? from;
    if (Date.parse(from) > Date.parse(cursor)) cursor = from;
    await set(`cloud-cursor:${userId}`, cursor);
    if (rows.length < 1000) break;
  }
  emit({ lastSync: new Date().toISOString() });
  return seen;
}

async function flushPass(retryBlocked = false) {
  if (retryBlocked) blocked.clear();
  if (switching || state.consent !== 'ok' || !client || !userId) return;
  if (!navigator.onLine) return emit({ status: 'offline', pending: pending.size });
  emit({ status: 'syncing' });
  try {
    // Un bloqueo solo vale para la versión rechazada: si el registro cambia o desaparece de la cola, deja de aplicarse.
    for (const [k, b] of blocked) if (pending.get(k)?.client_updated_at !== b.client_updated_at) blocked.delete(k);
    const batch = [...pending].filter(([k]) => !blocked.has(k)).map(([, r]) => r);
    const { rejected, deferred } = await uploadRecords(batch, async (chunk) => {
      const sentAt = Date.now();
      const { error } = await client!.from('records').upsert(
        chunk.map((r) => ({ collection: r.collection, id: r.id, doc: r.doc, deleted: r.deleted, client_updated_at: r.client_updated_at })),
        { onConflict: 'user_id,collection,id' },
      );
      if (error) return error;
      const receivedAt = Date.now();
      for (const r of chunk.slice(0, 20)) inflight.set(recordKey(r.collection, r.id), { client_updated_at: r.client_updated_at, sentAt, receivedAt });
      // Solo se quitan si no han vuelto a cambiar mientras subían.
      for (const r of chunk) {
        const k = recordKey(r.collection, r.id);
        if (pending.get(k) === r) pending.delete(k);
      }
      await savePending();
      return null;
    });
    for (const { row: r, code } of rejected) blocked.set(recordKey(r.collection, r.id), { client_updated_at: r.client_updated_at, code });
    await pull();
    const limits = [...[...blocked.values()].map((b) => b.code), ...deferred];
    if (limits.length) emit({ status: 'error', pending: pending.size, error: syncLimitMessage(limits) });
    else emit({ status: 'idle', pending: pending.size, error: null });
  } catch (e) {
    emit({ status: 'error', pending: pending.size, error: (e as Error).message });
  }
}

const flush = () => queueSync(() => flushPass());

const canPullRealtime = () => navigator.onLine && !switching && state.consent === 'ok' && !!client && !!userId;
const pullOnly = async () => {
  if (!canPullRealtime()) return;
  const uid = userId;
  const realtimeClient = client;
  await queueSync(async () => {
    if (!canPullRealtime() || userId !== uid || client !== realtimeClient) return;
    try {
      await pull();
    } catch (e) {
      if (canPullRealtime() && userId === uid && client === realtimeClient) emit({ status: 'error', error: (e as Error).message });
    }
  });
};

const timers = new Map<() => Promise<void>, ReturnType<typeof setTimeout>>();
function schedule(fn: () => Promise<void>, ms: number) {
  clearTimeout(timers.get(fn));
  timers.set(fn, setTimeout(fn, ms));
}

// ---- API para la interfaz ----
export const WATCH_KEY_NAME = 'Reloj (subida automática)';

export const cloud = {
  config: () => cfg,
  configure(c: CloudConfig) {
    ready = queueSync(async () => {
      cfg = { url: c.url.trim().replace(/\/$/, ''), anonKey: c.anonKey.trim() };
      await set('cloud-config', cfg);
      channel?.unsubscribe();
      client = null;
      userId = null;
      resumeConsent = null;
      emit({ consent: 'ok' });
      await setup();
    });
    return ready;
  },
  async signUp(email: string, password: string, consent: HealthConsent | null = null) {
    await ready;
    if (!client) throw new Error('Configura primero la URL y la anon key');
    if (cloud.builtIn() && !consent) throw new Error('Marca la casilla de consentimiento para crear la cuenta.');
    const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl(), data: consent ? healthConsentMetadata(consent) : undefined } });
    if (error) throw friendly(error.message);
    // Con la confirmación activada, un email ya registrado no da error: devuelve un usuario sin identidades.
    if (data.user && !data.user.identities?.length) throw friendly('User already registered');
    return data.session ? 'ok' : 'confirm';
  },
  async signIn(email: string, password: string) {
    await ready;
    if (!client) throw new Error('Configura primero la URL y la anon key');
    await del(CONSENT_PENDING); // lo marcado para Google no vale para otra cuenta
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw friendly(error.message);
  },
  async resetPassword(email: string) {
    await ready;
    if (!client) throw new Error('Configura primero la URL y la anon key');
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
    if (error) throw friendly(error.message);
  },
  async updatePassword(password: string) {
    await ready;
    if (!client) throw new Error('Configura primero la URL y la anon key');
    const { error } = await client.auth.updateUser({ password });
    if (error) throw friendly(error.message);
  },
  /** Hay cliente OAuth Web configurado y la app va conectada al Supabase del build (el proveedor Google se configura allí). */
  googleAvailable: () => !!import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID && cloud.builtIn(),
  /** Android: Credential Manager → id_token → Supabase (entra por onSignedIn, como el email). Web: redirección OAuth. Cancelar no es error. Puede crear la cuenta, así que siempre lleva el consentimiento. */
  async signInWithGoogle(consent: HealthConsent) {
    await ready;
    if (!client) throw new Error('Configura primero la URL y la anon key');
    await set(CONSENT_PENDING, consent);
    try {
      if (isNative()) {
        const { raw, hashed } = await makeNonce();
        let token: string | null;
        try {
          token = await native.googleSignIn(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID!, hashed);
        } catch (e) {
          throw friendly((e as Error).message);
        }
        if (!token) return void (await del(CONSENT_PENDING));
        const { error } = await client.auth.signInWithIdToken({ provider: 'google', token, nonce: raw });
        if (error) throw friendly(error.message);
      } else {
        const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectUrl() } });
        if (error) throw friendly(error.message);
      }
    } catch (e) {
      await del(CONSENT_PENDING);
      throw e;
    }
  },
  /** Guarda en la cuenta la aceptación pedida al abrir la app y arranca la sincronización. */
  async acceptHealthConsent() {
    await ready;
    const uid = userId;
    if (!client || !uid) throw friendly('Auth session missing');
    const { error } = await client.auth.updateUser({ data: healthConsentMetadata(newHealthConsent()) });
    if (error) throw friendly(error.message);
    if (userId !== uid) return;
    emit({ status: 'syncing', error: null, consent: 'ok' });
    void startSync(uid, state.email);
  },
  /** Cierra las pantallas de "cuenta confirmada" / "nueva contraseña". */
  dismissLanding: () => emit({ recovery: false, justConfirmed: false, linkError: null }),
  /** ¿La configuración activa es la del build (no una propia del usuario)? */
  builtIn: () => !!ENV.url && cfg.url === ENV.url && cfg.anonKey === ENV.anonKey,
  async signOut() {
    // La key con la que el móvil sube los entrenos del reloj es de esta cuenta: el móvil la revoca con ella misma,
    // así que funciona aunque ahora no haya conexión y la sesión ya no exista cuando vuelva.
    if (native.watchUploadUser()) native.setWatchUpload('');
    await client?.auth.signOut();
  },
  /** Borra la cuenta en el servidor y cierra la sesión. Los datos locales se conservan; `cloud-last-user` también, para que otra cuenta pregunte antes de mezclarlos. */
  async deleteAccount() {
    await ready;
    if (!client || !userId) throw new Error('Inicia sesión para borrar la cuenta.');
    const uid = userId;
    switching = true; // nada se sube mientras se borra
    try {
      const { error } = await client.functions.invoke('delete-account', { method: 'POST' });
      if (error) throw new Error(deletionErrorMessage(error.context?.status));
      pending.clear();
      blocked.clear();
      await savePending();
      emit({ pending: 0 });
      await Promise.all([del(`cloud-cursor:${uid}`), del(`cloud-init:${uid}`)]);
      if (native.watchUploadUser()) native.setWatchUpload('');
      await client.auth.signOut({ scope: 'local' });
    } finally {
      switching = false;
    }
  },
  /** A petición del usuario se reintenta también lo rechazado (puede haber liberado espacio). Devuelve si ha ido bien. */
  async syncNow() {
    await retryConsent();
    await queueSync(() => flushPass(true));
    return state.status !== 'error';
  },
  /** ¿Hay sesión iniciada? (los cambios locales se replican en los demás dispositivos) */
  signedIn: () => !!userId,
  userId: () => userId,
  client: () => client,
  /** Crea una API key (en el servidor solo queda su SHA-256) y la devuelve en claro. */
  async createApiKey(name: string, scope: 'read' | 'write', expiresAt: string | null = null): Promise<string> {
    if (!client) throw new Error('Configura primero la URL y la anon key');
    const expires_at = apiKeyExpiry(expiresAt);
    const key = newKey();
    const { error } = await client.from('api_keys').insert({ name, key_hash: await sha256Hex(key), key_prefix: key.slice(0, 10), scope, expires_at });
    if (error) throw new Error(error.message);
    return key;
  },
  /** Borra una API key de esta cuenta a partir de su valor en claro. */
  async deleteApiKey(key: string) {
    const { error } = (await client?.from('api_keys').delete().eq('key_hash', await sha256Hex(key))) ?? {};
    if (error) throw new Error(error.message);
  },
  /** Keys de la cuenta. Un proyecto propio sin la migración de API keys no tiene ninguna. */
  async listApiKeys(): Promise<RecoveryApiKey[]> {
    await ready;
    if (!client) throw new Error('Configura primero la URL y la anon key');
    const { data, error } = await client.from('api_keys').select('id,name,key_prefix,expires_at').order('created_at', { ascending: false });
    if (error?.code === '42P01' || error?.code === 'PGRST205') return [];
    if (error) throw friendly(error.message);
    return (data ?? []) as RecoveryApiKey[];
  },
  /** Borra todas las keys de la cuenta: dejan de valer en la siguiente llamada, porque cada una se busca en la tabla. */
  async revokeAllApiKeys() {
    await ready;
    if (!client || !userId) throw friendly('Auth session missing');
    const { error } = await client.from('api_keys').delete().eq('user_id', userId);
    if (error) throw friendly(error.message);
    if (native.watchUploadUser()) native.setWatchUpload('');
  },
  /** ¿Sigue en el servidor la key del reloj? null si no se ha podido saber. */
  async watchKeyExists(): Promise<boolean | null> {
    if (!client) return null;
    const { data, error } = await client.from('api_keys').select('id').eq('name', WATCH_KEY_NAME).limit(1);
    return error ? null : (data?.length ?? 0) > 0;
  },
};

// Key aleatoria de 256 bits: ws_ + base64url.
function newKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return (
    'ws_' +
    btoa(String.fromCharCode(...b))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  );
}
async function sha256Hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Engancha el store: cada cambio local se encola; los cambios remotos se aplican sin volver a subirse.
export function useCloudSync() {
  const store = useStore();
  const prev = useRef<Map<string, string> | null>(null);
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    getData = () => storeRef.current.data;
    // Lo que llega de la nube se marca como ya sincronizado en la huella, registro a registro: una edición local
    // que coincida en el mismo render sigue siendo una diferencia y se encola.
    applyData = (fn) =>
      storeRef.current.apply((base) => {
        const next = fn(base);
        if (next !== base && prev.current) prev.current = rebaseSnapshot(prev.current, base, next);
        return next;
      });
    ready = queueSync(setup).catch((e) => emit({ status: 'error', error: String(e) }));
    const online = () => {
      void retryConsent();
      schedule(flush, 200);
    };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, []);

  useEffect(() => {
    const d = store.data;
    if (!prev.current) {
      prev.current = snapshot(d);
      return;
    }
    const changes = diff(prev.current, d, serverNow());
    prev.current = snapshot(d);
    if (!changes.length || (!state.configured && pendingLoad === 'ready')) return;
    for (const r of changes) pending.set(recordKey(r.collection, r.id), r);
    emit({ pending: pending.size });
    void savePending().catch((e) => emit({ status: 'error', error: String(e) }));
    schedule(flush, 1500);
  }, [store.data]);
}
