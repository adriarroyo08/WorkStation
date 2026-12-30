// Dibujo propio para los ejercicios sin imagen con licencia: la figura en movimiento (shared/exercise-figures.ts) o,
// si no la hay (catálogo ampliado y ejercicios del usuario), el material y los músculos que trabajan.
import { useEffect, useMemo, useRef } from 'react';
import { FIGURES } from '../../../shared/exercise-figures';
import { drawFigure, frameOf, secondsOf, stillsOf, type Figure } from '../../../shared/figure-rig';
import type { Exercise } from '../../../shared/types';
import { MuscleThumb } from './BodyMap';

// Trazos en una caja de 48 × 48.
const GEAR: Record<string, string> = {
  barra: 'M2 24h44M9 13v22M14 17v14M39 13v22M34 17v14',
  mancuernas: 'M15 24h18M15 13v22M33 13v22M9 16v16M39 16v16M4 21v6M44 21v6',
  máquina: 'M8 4v40M24 4v40M8 4h16M4 44h24M11 24h10M11 29h10M11 34h10M11 39h10M16 4v20M24 12h12v8M31 20h10M34 44V32h8M42 24v20',
  polea: 'M10 4v40M4 44h14M10 6h14M28 10a4 4 0 1 0-8 0a4 4 0 1 0 8 0M28 11l8 17M28 32l15-7M10 24h6v14h-6',
  'peso corporal': 'M24 4a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M10 19h28M24 19v12M24 31l-8 13M24 31l8 13',
  kettlebell: 'M17 20c-6-14 20-14 14 0M24 18a12.5 12.5 0 1 0 0 25a12.5 12.5 0 1 0 0-25M17 42h14',
  bandas: 'M10 8c20 0-2 32 28 32M10 14c12 0-2 32 28 32M6 6v10M42 38v9',
  disco: 'M24 5a19 19 0 1 0 0 38a19 19 0 1 0 0-38M24 20a4 4 0 1 0 0 8a4 4 0 1 0 0-8M24 11a13 13 0 0 1 13 13M24 37a13 13 0 0 1-13-13',
  pelota: 'M24 6a18 18 0 1 0 0 36a18 18 0 1 0 0-36M8 18c10 6 22 6 32 0M8 30c10-6 22-6 32 0',
  pulso: 'M24 42C10 32 4 25 4 17a10 10 0 0 1 20-4a10 10 0 0 1 20 4c0 8-6 15-20 25M9 24h8l4-7l6 13l4-6h8',
  bici: 'M12 26a8 8 0 1 0 0 16a8 8 0 1 0 0-16M36 26a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 34l7-14h13l4 14M19 20l5 14l8-14M24 34H12M16 15h6M19 20l-1-5M32 20l-2-8h6',
  cinta: 'M4 40h34l4 4M38 40L44 12h-7M20 6a3 3 0 1 0 0 6a3 3 0 1 0 0-6M20 14l-3 11l7 5v8M17 25l-8 9M19 17l-8 3M20 17l8 5',
  comba: 'M24 5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M24 14v13M24 27l-4 12M24 27l4 12M24 17l-10 7M24 17l10 7M14 24C-2 6 50 -14 34 24M14 24c-8 26 28 26 20 0',
};
const BY_ID: Record<string, string> = { bici: 'bici', 'air-bike': 'bici', correr: 'cinta', 'caminar-cinta': 'cinta', comba: 'comba' };
const BY_EQUIPMENT: Record<string, string> = { fitball: 'pelota', 'balón medicinal': 'pelota', ninguno: 'peso corporal' };

const gearOf = (e: Exercise) => BY_ID[e.id] ?? (e.muscle === 'cardio' ? 'pulso' : (BY_EQUIPMENT[e.equipment] ?? (e.equipment in GEAR ? e.equipment : 'peso corporal')));

const SAMPLES = Array.from({ length: 13 }, (_, i) => i / 12);

/** Figura en el momento `p`. Con `moving`, repite el gesto mientras se ve en pantalla. */
function FigureSvg({ figure, muscle, p, frame, moving = false }: { figure: Figure; muscle: Exercise['muscle']; p: number; frame: string; moving?: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const shapes = useMemo(() => drawFigure(figure, muscle, p), [figure, muscle, p]);
  useEffect(() => {
    const el = svg.current;
    if (!moving || !el) return;
    let raf = 0;
    let last = 0;
    const drawn: string[] = [];
    let time = p * secondsOf(figure) * 1000;
    // Solo cambia el trazo de cada pieza, sin pasar por React, y a 30 imágenes por segundo como mucho.
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 30) return;
      time += last ? Math.min(now - last, 100) : 0;
      last = now;
      // El material quieto no se toca: así solo se repinta lo que se mueve.
      drawFigure(figure, muscle, (time / (secondsOf(figure) * 1000)) % 1).forEach((s, i) => {
        if (drawn[i] === s.d) return;
        drawn[i] = s.d;
        el.children[i]?.setAttribute('d', s.d);
      });
    };
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      last = 0;
      if (e.isIntersecting) raf = requestAnimationFrame(tick);
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [figure, muscle, p, moving]);
  return (
    <svg ref={svg} className="figure" viewBox={frame} aria-hidden>
      {shapes.map((s, i) => (
        <path key={i} className={s.w ? `fig-line fig-${s.tone}` : `fig-${s.tone}`} d={s.d} strokeWidth={s.w} />
      ))}
    </svg>
  );
}

/** En grande, la figura moviéndose (o inicio y final si se pide menos movimiento); en pequeño, la postura final. */
function FigureArt({ figure, muscle, large, still }: { figure: Figure; muscle: Exercise['muscle']; large: boolean; still: boolean }) {
  const [start, end] = stillsOf(figure);
  const split = large && still;
  const frame = useMemo(() => frameOf(figure, muscle, !large ? [end] : split ? [start, end] : SAMPLES, !large ? 1 : split ? 2 / 3 : 4 / 3), [figure, muscle, large, split, start, end]);
  if (!split) return <FigureSvg figure={figure} muscle={muscle} p={large ? start : end} frame={frame} moving={large} />;
  return [start, end].map((p) => <FigureSvg key={p} figure={figure} muscle={muscle} p={p} frame={frame} />);
}

export default function ExerciseArt({ exercise, size, still }: { exercise: Exercise; size: 'thumb' | 'large'; still: boolean }) {
  const large = size === 'large';
  const figure = Object.hasOwn(FIGURES, exercise.id) ? FIGURES[exercise.id] : undefined;
  if (figure)
    return (
      <div className={`media ${size} moves`} role="img" aria-label={large ? `${exercise.name}: dibujo del ejercicio` : exercise.name}>
        <FigureArt figure={figure} muscle={exercise.muscle} large={large} still={still} />
      </div>
    );
  return (
    <div className={`media ${size} art`} role="img" aria-label={large ? `${exercise.name}: dibujo del ejercicio` : exercise.name}>
      <svg className="art-gear" viewBox="0 0 48 48" aria-hidden>
        <path d={GEAR[gearOf(exercise)]} />
      </svg>
      {large && <MuscleThumb exercise={exercise} />}
    </div>
  );
}
