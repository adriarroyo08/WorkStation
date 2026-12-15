import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

let dir;
let store;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ws-store-'));
  const outfile = join(dir, 'store.mjs');
  buildSync({
    entryPoints: [fileURLToPath(new URL('../src/store.ts', import.meta.url))],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    logLevel: 'silent',
  });
  store = await import(pathToFileURL(outfile).href);
});
after(() => rm(dir, { recursive: true, force: true }));

test('saveData concurrente no deja temporales ni rompe el fichero', async () => {
  const path = join(dir, 'data', 'data.json');
  process.env.WORKSTATION_DATA = path;
  const data = store.loadData();
  await Promise.all(Array.from({ length: 30 }, () => Promise.resolve().then(() => store.saveData(data))));
  assert.deepEqual(await readdir(join(dir, 'data')), ['data.json']);
  assert.ok(store.loadData());
});

test('saveData limpia el temporal si falla el renombrado', async () => {
  const target = join(dir, 'ocupado');
  await mkdir(join(target, 'dentro'), { recursive: true }); // rename de fichero sobre directorio no vacío falla
  process.env.WORKSTATION_DATA = join(dir, 'vacio.json');
  const data = store.loadData();
  process.env.WORKSTATION_DATA = target;
  assert.throws(() => store.saveData(data));
  assert.deepEqual((await readdir(dir)).filter((f) => f.startsWith('ocupado.') && f.endsWith('.tmp')), []);
});

test('loadData con JSON corrupto lanza error descriptivo con la ruta', async () => {
  const path = join(dir, 'corrupto.json');
  await writeFile(path, '{ no es json');
  process.env.WORKSTATION_DATA = path;
  assert.throws(() => store.loadData(), (e) => e.message.includes(path) && e.message.startsWith('No se pudo leer'));
});
