import { del, get, set, setMany } from 'idb-keyval';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AiConfig } from '../../shared/ai';
import { AI_PROVIDERS } from '../../shared/ai';
import { restoreTrainingState } from '../../shared/startup';
import { createLocalWriter } from '../../shared/writeWarning';
import type { Settings, Workout, WorkstationData } from '../../shared/types';
import { isNative, native } from './native';
import { dailySnapshot } from './backups';
import { setWeightUnit } from '../../shared/units';

// Todo se guarda en el navegador (IndexedDB). Nada sale del dispositivo salvo las llamadas a la IA que tú configures.
interface Store {
  finish: (done: Workout) => void;
  writeFailed: boolean;
  /** Se llama con los datos cada vez que quedan escritos en disco. Devuelve cómo darse de baja. */
  onDataSaved: (f: (d: WorkstationData) => void) => () => void;
  data: WorkstationData;
  settings: Settings;
  active: Workout | null;
  ai: AiConfig;
  update: (fn: (d: WorkstationData) => void) => void;
  replace: (d: WorkstationData) => void;
  /** Como `replace`, pero calculado sobre el estado más reciente (incluye cambios aún sin renderizar). Devolver el mismo objeto no cambia nada. */
  apply: (fn: (d: WorkstationData) => WorkstationData) => void;
  setActive: (w: Workout | null | ((w: Workout) => Workout)) => void;
  setAi: (c: AiConfig) => void;
  setSettings: (s: Partial<Settings>) => void;
}

const Ctx = createContext<Store | null>(null);

const defaultAi = (): AiConfig => ({ providerId: 'gemini', baseUrl: AI_PROVIDERS[0].baseUrl, model: AI_PROVIDERS[0].defaultModel, apiKey: '' });

function measureWarning(node: HTMLDivElement | null) {
  if (!node) return;
  const style = document.documentElement.style;
  const observer = new ResizeObserver(() => style.setProperty('--warning-height', node.offsetHeight + 'px'));
  observer.observe(node);
  return () => {
    observer.disconnect();
    style.removeProperty('--warning-height');
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ data: WorkstationData; active: Workout | null; ai: AiConfig } | null>(null);
  const [startupError, setStartupError] = useState<Error | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);
  const [{ save, retry, onDataSaved }] = useState(() => createLocalWriter(setMany, setWriteFailed));

  useEffect(() => {
    let cancelled = false;
    let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
    async function start() {
      try {
        const [rawData, rawActive, ai] = await Promise.all([get('data'), get('active'), get<AiConfig>('ai')]);
        if (cancelled) return;
        const { data, active } = restoreTrainingState(rawData, rawActive);
        await save({ data });
        if (cancelled) return;
        setState({ data, active, ai: ai ?? defaultAi() });
        snapshotTimer = setTimeout(() => void dailySnapshot(data).catch(() => {}), 3000);
      } catch (error) {
        if (!cancelled) setStartupError(error instanceof Error ? error : new Error('No se pudo abrir el almacenamiento local.'));
      }
    }
    void start();
    void navigator.storage?.persist?.().catch(() => {});
    return () => {
      cancelled = true;
      clearTimeout(snapshotTimer);
    };
  }, [save]);

  const finish = useCallback(
    (done: Workout) => {
      setState((s) => {
        if (!s || s.active?.id !== done.id) return s;
        const data = { ...s.data, workouts: [...s.data.workouts, done] };
        void save({ data, active: null });
        return { ...s, data, active: null };
      });
    },
    [save],
  );

  const update = useCallback(
    (fn: (d: WorkstationData) => void) => {
      setState((s) => {
        if (!s) return s;
        const d = structuredClone(s.data);
        fn(d);
        void save({ data: d });
        return { ...s, data: d };
      });
    },
    [save],
  );

  const replace = useCallback(
    (d: WorkstationData) => {
      void save({ data: d });
      setState((s) => (s ? { ...s, data: d } : s));
    },
    [save],
  );

  const apply = useCallback(
    (fn: (d: WorkstationData) => WorkstationData) => {
      setState((s) => {
        if (!s) return s;
        const d = fn(s.data);
        if (d === s.data) return s;
        void save({ data: d });
        return { ...s, data: d };
      });
    },
    [save],
  );

  const setActive = useCallback(
    (w: Workout | null | ((w: Workout) => Workout)) => {
      setState((s) => {
        if (!s) return s;
        const next = typeof w === 'function' ? (s.active ? w(s.active) : null) : w;
        void save({ active: next });
        return { ...s, active: next };
      });
    },
    [save],
  );

  const setAi = useCallback(
    (ai: AiConfig) => {
      void save({ ai });
      setState((s) => (s ? { ...s, ai } : s));
    },
    [save],
  );

  const setSettings = useCallback((p: Partial<Settings>) => update((d) => void (d.settings = { ...d.settings, ...p })), [update]);

  const theme = state?.data.settings.theme;
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    root.classList.add('theme-anim');
    if (theme === 'auto') root.removeAttribute('data-theme');
    else if (theme) root.setAttribute('data-theme', theme);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141414' : '#ffffff');
      native.setSystemBars(dark);
    };
    apply();
    if (theme === 'auto') mq.addEventListener('change', apply);
    const t = setTimeout(() => root.classList.remove('theme-anim'), 400);
    return () => {
      clearTimeout(t);
      mq.removeEventListener('change', apply);
    };
  }, [theme]);

  if (startupError) throw startupError;
  if (!state) return <div className="center muted">Cargando…</div>;
  // Unidad de peso activa para todo el árbol (se fija antes de renderizar a los hijos).
  setWeightUnit(state.data.settings.unit);
  return (
    <Ctx.Provider value={{ ...state, settings: state.data.settings, update, replace, apply, setActive, setAi, setSettings, finish, writeFailed, onDataSaved: onDataSaved as Store['onDataSaved'] }}>
      {writeFailed && (
        <div ref={measureWarning} role="alert" className="write-warning">
          No se pudo guardar en este dispositivo. Termina primero el entrenamiento en curso y luego exporta una copia JSON desde Ajustes.{' '}
          <button className="outline small" onClick={retry}>
            Reintentar
          </button>
        </div>
      )}
      {children}
    </Ctx.Provider>
  );
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}

// --- Fotos de progreso: blobs en IndexedDB (no van en el backup JSON) ---
export const savePhoto = (id: string, blob: Blob) => set(`photo:${id}`, blob);
export const loadPhoto = (id: string) => get<Blob>(`photo:${id}`);
export const deletePhoto = (id: string) => del(`photo:${id}`);

export async function compressImage(file: File, maxSide = 1280, quality = 0.8): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', quality));
}

// --- Utilidades de UI ---
export function downloadFile(name: string, content: string | Blob, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  // En la app Android no hay descargas de blobs: se guarda/comparte con el selector del sistema.
  if (isNative()) return void native.saveFile(name, blob);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareOrDownload(blob: Blob, name: string, title: string) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch {
      /* cancelado: descargamos */
    }
  }
  downloadFile(name, blob);
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtShort = (iso: string | Date) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtNum = (n: number) => Math.round(n).toLocaleString('es-ES');
// 1234 → 1,2k (para tarjetas estrechas)
export const fmtCompact = (n: number) => (Math.abs(n) >= 10000 ? `${(n / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}k` : fmtNum(n));
// m:ss, y h:mm:ss a partir de una hora (un entreno olvidado no debe salir como "1331:06").
export const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const pad = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

// Mantiene la pantalla encendida durante el entrenamiento.
export function useWakeLock(enabled: boolean) {
  const lock = useRef<WakeLockSentinel | null>(null);
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    const acquire = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => (lock.current = l))
        .catch(() => {});
    acquire();
    const onVis = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock.current?.release().catch(() => {});
    };
  }, [enabled]);
}

let audio: AudioContext | null = null;
export function beep(times = 3) {
  try {
    audio ??= new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = i === times - 1 ? 1100 : 880;
      g.gain.setValueAtTime(0.25, audio.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + i * 0.25 + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + i * 0.25);
      o.stop(audio.currentTime + i * 0.25 + 0.2);
    }
  } catch {
    /* sin audio */
  }
}
