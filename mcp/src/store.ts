import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { emptyData, normalizeData } from '../../shared/data';
import type { WorkstationData } from '../../shared/types';

export const dataPath = () => process.env.WORKSTATION_DATA ?? join(homedir(), '.workstation', 'data.json');

export function loadData(): WorkstationData {
  const p = dataPath();
  if (!existsSync(p)) return emptyData();
  try {
    return normalizeData(JSON.parse(readFileSync(p, 'utf8')));
  } catch (e) {
    throw new Error(`No se pudo leer el fichero de datos ${p}: ${e instanceof Error ? e.message : String(e)}. Corrígelo o bórralo.`, { cause: e });
  }
}

let writes = 0;

export function saveData(data: WorkstationData) {
  const p = dataPath();
  mkdirSync(dirname(p), { recursive: true });
  // Nombre único por escritura (PID + contador + aleatorio) para que guardados concurrentes no se pisen.
  const tmp = `${p}.${process.pid}.${++writes}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2));
    renameSync(tmp, p);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}
