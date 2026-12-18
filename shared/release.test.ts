import { expect, test } from 'vitest';
import { releaseTag } from './release';

test('no publica si la versión sigue igual aunque falte la etiqueta', () => {
  expect(releaseTag('1.25.0', '1.25.0', [])).toBeNull();
});

test('publica la versión nueva', () => {
  expect(releaseTag('1.25.0', '1.26.0', ['v1.25.0'])).toBe('v1.26.0');
});

test('respeta una etiqueta existente', () => {
  expect(releaseTag('1.25.0', '1.26.0', ['v1.26.0'])).toBeNull();
});

test('rechaza versiones inválidas', () => {
  expect(() => releaseTag('1.25.0', 'otra')).toThrow();
});
