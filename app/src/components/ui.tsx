import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, X } from 'lucide-react';
import { fromUnit, toUnit } from '../../../shared/units';
import { exerciseImage } from '../../../shared/exercise-images';
import { useExdbGif } from '../exdb';
import ExerciseArt from './ExerciseArt';
import { formatSeconds, PR_LABELS, type PrKind } from '../../../shared/stats';
import type { Exercise } from '../../../shared/types';

const openSheets: object[] = [];

// Hoja modal. Va en un portal a <body>: dentro de una pantalla con animación (transform) el
// position:fixed sería relativo a esa pantalla y la hoja saldría recortada.
// `full`: pantalla completa, con `header` y `footer` fijos y cuerpo con scroll propio.
export function Sheet({ title, onClose, children, full, header, footer }: { title?: string; onClose: () => void; children: ReactNode; full?: boolean; header?: ReactNode; footer?: ReactNode }) {
  // Escape (y el Atrás de Android) cierra solo la hoja de encima, no todas las abiertas.
  const close = useRef(onClose);
  close.current = onClose;
  // Registra Escape antes de pintar la hoja: un efecto pasivo deja una ventana sin listener.
  useLayoutEffect(() => {
    const me = {};
    openSheets.push(me);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openSheets.at(-1) === me && close.current();
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      openSheets.splice(openSheets.indexOf(me), 1);
    };
  }, []);
  return createPortal(
    <div className={`modal ${full ? 'full' : ''}`} onClick={onClose}>
      <div className={`sheet ${full ? 'full' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className={full ? 'sheet-top' : undefined}>
          <div className="row sheet-head">
            <b className="grow">{title}</b>
            <button className="ghost" onClick={onClose} aria-label="Cerrar">
              <X size={20} />
            </button>
          </div>
          {header}
        </div>
        {full ? <div className="sheet-body">{children}</div> : children}
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Back({ onClick, label = 'Volver', right }: { onClick: () => void; label?: string; right?: ReactNode }) {
  useScrollTop();
  return (
    <div className="row topbar">
      <button className="ghost back" onClick={onClick}>
        <ChevronLeft size={20} /> {label}
      </button>
      <span className="grow" />
      {right}
    </div>
  );
}

const mediaQuery = (q: string) => (typeof matchMedia === 'function' ? matchMedia(q) : null);
const useMedia = (q: string) =>
  useSyncExternalStore(
    (f) => {
      const mq = mediaQuery(q);
      mq?.addEventListener('change', f);
      return () => mq?.removeEventListener('change', f);
    },
    () => mediaQuery(q)?.matches ?? false,
  );
const themeSubs = new Set<() => void>();
let themeObserver: MutationObserver | null = null;
// Tema que se ve de verdad: el elegido en Ajustes o, en automático, el del sistema.
function useDark() {
  const system = useMedia('(prefers-color-scheme: dark)');
  const chosen = useSyncExternalStore(
    (f) => {
      themeSubs.add(f);
      if (!themeObserver) {
        themeObserver = new MutationObserver(() => themeSubs.forEach((g) => g()));
        themeObserver.observe(document.documentElement, { attributeFilter: ['data-theme'] });
      }
      return () => themeSubs.delete(f);
    },
    () => document.documentElement.getAttribute('data-theme'),
  );
  return chosen ? chosen === 'dark' : system;
}

// Imagen de un ejercicio. Por orden: GIF de ExerciseDB (si hay API key), imagen con licencia libre
// (shared/exercise-images.ts) y, si no hay o no carga, un dibujo propio. En grande lleva su crédito debajo.
// Las miniaturas no se mueven y solo usan GIFs ya descargados (para no gastar la cuota de la API en listas).
export function ExerciseMedia({ exercise, exdbId, size = 'large' }: { exercise?: Exercise; exdbId?: string; size?: 'thumb' | 'large' }) {
  const gif = useExdbGif(exdbId ?? exercise?.exdbId, size === 'thumb');
  const dark = useDark();
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [failed, setFailed] = useState<string | null>(null);
  const name = exercise?.name ?? '';
  const large = size === 'large';
  if (gif)
    return (
      <div className={`media ${size} gif`}>
        <img src={gif} alt={name} />
      </div>
    );
  if (!exercise) return null;
  const image = exerciseImage(exercise);
  if (!image || failed === exercise.id) return <ExerciseArt exercise={exercise} size={size} still={still} />;
  const onError = () => setFailed(exercise.id);
  const theme = dark ? 'dark' : 'light';
  let body: ReactNode;
  if (image.kind === 'animation') {
    const variant = !large ? '-mini' : still ? '-pasos' : '';
    body = <img src={`ejercicios/${image.file}${variant}-${theme}.webp`} alt={name} loading="lazy" decoding="async" onError={onError} />;
  } else {
    const all = image.kind === 'drawing' ? [1, 2].map((n) => `ejercicios/${image.file}-${n}.webp`) : image.urls;
    // En pequeño, una sola postura: la del esfuerzo en los dibujos y la principal en las fotos.
    const urls = large ? all : [image.kind === 'drawing' ? all[1] : all[0]];
    body = urls.map((u, i) => <img key={u} src={u} alt={i === 0 ? name : ''} loading="lazy" decoding="async" onError={onError} />);
  }
  return (
    <>
      <div className={`media ${size} ${image.kind}`}>{body}</div>
      {large && (
        <p className="media-credit">
          Imagen:{' '}
          <a href={image.credit.url} target="_blank" rel="noreferrer">
            {image.credit.text.replace(` · ${image.credit.license}`, '')}
          </a>{' '}
          ·{' '}
          <a href={image.credit.licenseUrl} target="_blank" rel="noreferrer">
            {image.credit.license}
          </a>
          {image.kind !== 'photo' && ' · adaptada'}
        </p>
      )}
    </>
  );
}

// Cifra que sube desde 0 al aparecer (800 ms). Con movimiento reducido se muestra directamente.
export function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const [still] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [v, setV] = useState(still ? value : 0);
  useEffect(() => {
    if (still) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 800);
      setV(value * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, still]);
  return <>{format(still ? value : v)}</>;
}

export function Delta({ cur, prev, unit = '' }: { cur: number; prev: number; unit?: string }) {
  if (!prev && !cur) return null;
  if (!prev) return <span className="delta up">nuevo</span>;
  const p = Math.round(((cur - prev) / prev) * 100);
  return (
    <span className={`delta ${p > 0 ? 'up' : p < 0 ? 'down' : ''}`} title={`Antes: ${Math.round(prev)}${unit}`}>
      {p > 0 ? '▲' : p < 0 ? '▼' : '='} {Math.abs(p)}%
    </span>
  );
}

export function Stat({ value, label, extra }: { value: ReactNode; label: string; extra?: ReactNode }) {
  return (
    <div className="stat">
      {/* Números con formato español (101,3 y no 101.3). */}
      <b>{typeof value === 'number' ? value.toLocaleString('es-ES', { maximumFractionDigits: 1 }) : value}</b>
      <small>{label}</small>
      {extra}
    </div>
  );
}

export function BarChart({
  bars,
  highlightLast = true,
  format = (v: number) => String(Math.round(v)),
}: {
  bars: { label: string; value: number }[];
  highlightLast?: boolean;
  format?: (v: number) => string;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  // Con muchas barras, una etiqueta sí y otra no (empezando por la última) para que quepan en móviles estrechos.
  const sparse = bars.length > 8;
  return (
    <div className="bars" role="img" aria-label="Gráfico de barras">
      {bars.map((b, i) => (
        <div key={i} className="bar-col" title={`${b.label}: ${format(b.value)}`}>
          <span className="bar-val">{b.value ? format(b.value) : ''}</span>
          <div className={`bar ${highlightLast && i === bars.length - 1 ? 'on' : ''}`} style={{ height: `${(b.value / max) * 100}%` }} />
          <span className="bar-lbl">{sparse && (bars.length - 1 - i) % 2 ? '' : b.label}</span>
        </div>
      ))}
    </div>
  );
}

export function HBars({ rows, format = (v: number) => String(v) }: { rows: { label: string; value: number; previous?: number }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.label} className="hbar">
          <span className="hbar-lbl">{r.label}</span>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
          <span className="hbar-val">
            {format(r.value)}
            {r.previous !== undefined && <Delta cur={r.value} prev={r.previous} />}
          </span>
        </div>
      ))}
    </div>
  );
}

// Calendario mensual con los días entrenados marcados.
export function MonthCalendar({ month, trained, mondayFirst, onDay }: { month: Date; trained: Map<string, number>; mondayFirst: boolean; onDay?: (d: Date) => void }) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = mondayFirst ? (first.getDay() + 6) % 7 : first.getDay();
  const names = mondayFirst ? ['L', 'M', 'X', 'J', 'V', 'S', 'D'] : ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  const today = new Date().toDateString();
  return (
    <div className="calendar">
      {names.map((n, i) => (
        <span key={`h${i}`} className="cal-h">
          {n}
        </span>
      ))}
      {Array.from({ length: offset }, (_, i) => (
        <span key={`e${i}`} />
      ))}
      {Array.from({ length: days }, (_, i) => {
        const d = new Date(month.getFullYear(), month.getMonth(), i + 1);
        const n = trained.get(d.toDateString()) ?? 0;
        return (
          <button key={i} className={`cal-d ${n ? 'on' : ''} ${d.toDateString() === today ? 'today' : ''}`} onClick={() => onDay?.(d)} disabled={!n}>
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="toggle">
      <span className="grow">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

// Récords agrupados por ejercicio: "Press de banca — Peso máximo 87,5 (antes 85) · 1RM estimado 110 (antes 108)".
export function PrList({ prs }: { prs: { exerciseName: string; kind: PrKind; value: number; previous: number }[] }) {
  const groups = new Map<string, typeof prs>();
  for (const p of prs) groups.set(p.exerciseName, [...(groups.get(p.exerciseName) ?? []), p]);
  return (
    <ul className="small prlist">
      {[...groups.entries()].map(([name, items]) => (
        <li key={name}>
          <b>{name}</b>
          <div className="muted">
            {items
              .map((p) => {
                // Récords de peso en la unidad del usuario; reps, tiempo y distancia tal cual.
                const v = (n: number) =>
                  p.kind === 'duration' ? formatSeconds(n) : p.kind === 'distance' ? `${n.toLocaleString('es-ES')} m` : (p.kind === 'reps' ? n : toUnit(n)).toLocaleString('es-ES');
                return `${PR_LABELS[p.kind]} ${v(p.value)} (antes ${v(p.previous)})`;
              })
              .join(' · ')}
          </div>
        </li>
      ))}
    </ul>
  );
}

// Semana en 7 casillas: las de los días entrenados en acento.
// Respuesta táctil corta al confirmar una acción (el móvil la ignora si el usuario la tiene desactivada en el sistema).
export const haptic = (ms = 10) => void navigator.vibrate?.(ms);

// Mantener pulsado (~0,45 s sin moverse) dispara onLong y anula el clic que vendría después.
export function useLongPress(onLong: () => void) {
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => (clearTimeout(t.current), (start.current = null));
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      t.current = setTimeout(() => ((fired.current = true), haptic(15), onLong()), 450);
    },
    onPointerMove: (e: React.PointerEvent) => start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8 && cancel(),
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClickCapture: (e: React.MouseEvent) => fired.current && (e.stopPropagation(), (fired.current = false)),
  };
}

export function WeekStrip({ days, goal, mondayFirst = true }: { days: boolean[]; goal: number; mondayFirst?: boolean }) {
  const letters = mondayFirst ? 'LMXJVSD' : 'DLMXJVS';
  const today = (new Date().getDay() + (mondayFirst ? 6 : 0)) % 7;
  return (
    <div className="weekstrip">
      <div className="weekstrip-head">
        <b className="week-count">
          {days.filter(Boolean).length}
          <span>/{goal}</span>
        </b>
        <span className="muted small">{days.filter(Boolean).length >= goal ? 'Objetivo semanal cumplido' : 'sesiones esta semana'}</span>
      </div>
      <div className="weekstrip-days" aria-hidden="true">
        {days.map((on, i) => (
          <i key={i} className={`${on ? 'on' : ''} ${i === today ? 'now' : ''}`}>
            {letters[i]}
          </i>
        ))}
      </div>
    </div>
  );
}

// Cada pantalla nueva empieza arriba (como al navegar en una app nativa).
export function useScrollTop(key?: unknown) {
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [key]);
}

const fmtNum = (v?: number) => (v === undefined || Number.isNaN(v) ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','));
const parseNum = (t: string) => (t === '' || t === ',' || t === '.' ? undefined : Number(t.replace(',', '.')));

/**
 * Campo numérico que conserva lo que escribes ("82," mientras tecleas 82,5) y acepta coma o punto.
 * Solo emite números válidos; si el valor cambia desde fuera (p. ej. "Aplicar sugerencia"), se actualiza.
 */
export function NumberField({
  value,
  onChange,
  decimals = true,
  ...rest
}: { value?: number; onChange: (v: number | undefined) => void; decimals?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(() => fmtNum(value));
  useEffect(() => {
    setText((t) => (parseNum(t) === value ? t : fmtNum(value)));
  }, [value]);
  return (
    <input
      inputMode={decimals ? 'decimal' : 'numeric'}
      {...rest}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/\s/g, '');
        if (!(decimals ? /^\d*([.,]\d{0,3})?$/ : /^\d*$/).test(t)) return;
        setText(t);
        onChange(parseNum(t));
      }}
    />
  );
}

/** Campo de peso en la unidad del usuario; guarda siempre kg. */
export function WeightField({ kg, onChange, ...rest }: { kg?: number; onChange: (kg: number | undefined) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <NumberField value={kg === undefined ? undefined : toUnit(kg)} onChange={(v) => onChange(v === undefined ? undefined : fromUnit(v))} {...rest} />;
}

/** Pinta una lista larga poco a poco: las siguientes filas aparecen solas al acercarse al final, sin botones. */
export function useGrowingList<T>(items: T[], step = 60) {
  // No vuelve a empezar al cambiar la lista (p. ej. cuando llega el catálogo): no salta mientras desplazas.
  const [count, setCount] = useState(step);
  const sentinel = useRef<HTMLDivElement>(null);
  const more = count < items.length;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !more) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setCount((c) => c + step), { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [more, count, step]);
  const end = more ? <div ref={sentinel} className="grow-sentinel" aria-hidden="true" style={{ height: 1 }} /> : null;
  return { shown: items.slice(0, count), end };
}
