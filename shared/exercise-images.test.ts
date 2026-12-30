import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exerciseImage, IMAGE_BY_EXERCISE, SOURCES } from './exercise-images';
import { DEFAULT_EXERCISES } from './exercises';
import { WGER_CREDITS } from './wger-credits';

const dir = new URL('../app/public/ejercicios/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('../app/public/catalog.json', import.meta.url), 'utf8')) as { id: string; images?: string[] }[];
const filesOf = (ref: string) => {
  const [source, file] = ref.split(':');
  return source === 'robinjue' ? ['', '-pasos', '-mini'].flatMap((v) => [`${file}${v}-dark.webp`, `${file}${v}-light.webp`]) : [`${file}-1.webp`, `${file}-2.webp`];
};

describe('imágenes de ejercicios', () => {
  it('solo asigna dibujos a ejercicios que existen, con todos sus ficheros y sin ficheros sueltos', () => {
    const ids = new Set(DEFAULT_EXERCISES.map((e) => e.id));
    expect(Object.keys(IMAGE_BY_EXERCISE).filter((id) => !ids.has(id))).toEqual([]);
    const files = Object.values(IMAGE_BY_EXERCISE).flatMap(filesOf);
    expect(files.filter((f) => !existsSync(new URL(f, dir)))).toEqual([]);
    expect(readdirSync(dir).filter((f) => !files.includes(f))).toEqual([]);
  });

  it('cada imagen lleva autor, licencia y enlaces', () => {
    for (const e of DEFAULT_EXERCISES) {
      const image = exerciseImage(e);
      if (!image) continue;
      expect(image.credit.text).toContain(image.credit.license);
      expect(image.credit.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\//);
      expect(image.credit.url).toMatch(/^https:\/\//);
    }
    expect(SOURCES.robinjue.text).toBe('© 2026 Robin Jüngerich · Exercise Animations · CC BY 4.0');
  });

  it('un ejercicio del catálogo usa el dibujo del mismo ejercicio de la biblioteca', () => {
    expect(exerciseImage({ id: 'cat-x', media: 'Barbell_Squat' })).toMatchObject({ kind: 'animation', file: 'legs_squat_barbell' });
    // Air_Bike es el crunch bicicleta: la bici de aire comparte ficha, pero no dibujo.
    expect(exerciseImage({ id: 'cat-x', media: 'Air_Bike' })).toMatchObject({ kind: 'drawing', file: '0284' });
    expect(exerciseImage({ id: 'air-bike', media: 'Air_Bike' })).toBeNull();
    expect(exerciseImage({ id: 'cat-x', media: 'Overhead_Cable_Curl' })).toBeNull();
  });

  it('nunca devuelve una foto de free-exercise-db ni una URL sin crédito', () => {
    expect(exerciseImage({ id: 'cat-x', media: '3_4_Sit-Up' })).toBeNull();
    expect(exerciseImage({ id: 'mio' })).toBeNull();
    expect(exerciseImage({ id: 'cat-x', media: 'https://ejemplo.com/a.png' })).toBeNull();
    expect(JSON.stringify(WGER_CREDITS)).not.toContain('free-exercise-db');
  });

  it('todas las fotos de wger del catálogo tienen crédito', () => {
    const urls = catalog.flatMap((c) => c.images ?? []);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => !WGER_CREDITS[u])).toEqual([]);
    const image = exerciseImage({ id: 'cat-x', media: urls[0] });
    expect(image).toMatchObject({ kind: 'photo', urls: [urls[0]] });
    expect(image?.credit.text).toContain('wger.de');
  });
});
