import { describe, expect, it } from 'vitest';
import { FIGURES } from './exercise-figures';
import { exerciseImage } from './exercise-images';
import { DEFAULT_EXERCISES } from './exercises';
import { drawFigure, frameOf, poseAt, reachGap, stillsOf } from './figure-rig';

const TIMES = Array.from({ length: 41 }, (_, i) => i / 40);
const muscleOf = new Map(DEFAULT_EXERCISES.map((e) => [e.id, e.muscle]));
const entries = Object.entries(FIGURES);

describe('figuras propias', () => {
  it('cada ejercicio de la biblioteca tiene imagen de terceros o figura propia, no las dos', () => {
    const drawn = DEFAULT_EXERCISES.filter((e) => !exerciseImage(e)).map((e) => e.id);
    expect(Object.keys(FIGURES).sort()).toEqual(drawn.sort());
  });

  it.each(entries)('%s: los apoyos llegan a su sitio y los trazos son válidos en todo el ciclo', (id, fig) => {
    const muscle = muscleOf.get(id)!;
    const count = drawFigure(fig, muscle, 0).length;
    for (const p of [...TIMES, ...stillsOf(fig)]) {
      expect(reachGap(fig, p)).toBeLessThan(0.7);
      const shapes = drawFigure(fig, muscle, p);
      // La animación cambia cada trazo por su posición: siempre deben ser los mismos.
      expect(shapes.length).toBe(count);
      expect(shapes.map((s) => s.d).join('')).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(drawFigure(fig, muscle, 0).some((s) => s.tone === 'hot' || s.tone === 'full')).toBe(true);
  });

  it.each(entries)('%s: inicio y final son distintos y el ciclo se cierra sin saltos', (id, fig) => {
    const muscle = muscleOf.get(id)!;
    const [a, b] = stillsOf(fig).map((p) =>
      drawFigure(fig, muscle, p)
        .map((s) => s.d)
        .join(),
    );
    expect(a).not.toBe(b);
    const hip = (p: number) => poseAt(fig, p).hip;
    hip(0.9999).forEach((v, i) => expect(Math.abs(v - hip(0)[i])).toBeLessThan(0.2));
  });

  it('el encuadre contiene la figura entera con la proporción pedida', () => {
    const [x, y, w, h] = frameOf(FIGURES.burpees, 'cuerpo_completo', TIMES, 4 / 3)
      .split(' ')
      .map(Number);
    expect(w / h).toBeCloseTo(4 / 3, 1);
    for (const p of TIMES)
      for (const s of drawFigure(FIGURES.burpees, 'cuerpo_completo', p)) {
        expect(s.box[0]).toBeGreaterThanOrEqual(x);
        expect(s.box[1]).toBeGreaterThanOrEqual(y);
        expect(s.box[2]).toBeLessThanOrEqual(x + w);
        expect(s.box[3]).toBeLessThanOrEqual(y + h);
      }
  });
});
