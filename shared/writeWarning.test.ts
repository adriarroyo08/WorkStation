import { expect, it, vi } from 'vitest';
import { createLocalWriter } from './writeWarning';

it('avisa una sola vez por fallo continuo y vuelve a avisar tras recuperarse', async () => {
  const warn = vi.fn();
  const write = vi.fn().mockRejectedValue(new Error('QuotaExceededError'));
  const { save } = createLocalWriter(write, warn);
  await save({ active: {} });
  await save({ active: {} });
  expect(warn.mock.calls).toEqual([[true]]);
  write.mockResolvedValueOnce(undefined);
  await save({ active: null });
  await save({ active: {} });
  expect(warn.mock.calls).toEqual([[true], [false], [true]]);
});

it('mantiene el cierre atómico y reintenta solo los últimos valores', async () => {
  const write = vi.fn().mockRejectedValue(new Error('Sin espacio'));
  const warn = vi.fn();
  const { save, retry } = createLocalWriter(write, warn);
  await save({ data: 1, active: null });
  await save({ active: 'siguiente' });
  expect(write).toHaveBeenLastCalledWith([
    ['data', 1],
    ['active', 'siguiente'],
  ]);
  await save({ data: 2 });
  write.mockResolvedValue(undefined);
  retry();
  await Promise.resolve();
  expect(write).toHaveBeenLastCalledWith([
    ['data', 2],
    ['active', 'siguiente'],
  ]);
  expect(warn.mock.calls).toEqual([[true], [false]]);
  await save({ active: 'otra' });
  expect(write).toHaveBeenLastCalledWith([['active', 'otra']]);
});

it('mantiene el aviso hasta guardar todas las claves pendientes', async () => {
  const warn = vi.fn();
  const write = vi.fn().mockRejectedValue(new Error('Sin espacio'));
  const { save } = createLocalWriter(write, warn);
  await save({ data: {} });
  await save({ active: {} });
  write.mockResolvedValue(undefined);
  await save({ ai: {} });
  await save({ active: null });
  expect(warn.mock.calls).toEqual([[true]]);
  await save({ data: {} });
  expect(warn.mock.calls).toEqual([[true], [false]]);
});
