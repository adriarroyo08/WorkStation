import type { WorkstationData } from '../../shared/types';
import { snapshot } from './backups';
import { ask } from './dialog';

/** Abre un selector de ficheros y entrega el texto leído, capturando errores de lectura o del callback. */
export function readTextFile(accept: string, onText: (text: string) => void | Promise<void>) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () =>
    void input.files?.[0]
      ?.text()
      .then(onText)
      .catch((e) => ask.error(`Error: ${(e as Error).message}`));
  input.click();
}

/** Importa un CSV de Hevy desde disco y solo reemplaza el estado si hay entrenamientos válidos. */
export function importHevyCsvFile(data: WorkstationData, replace: (d: WorkstationData) => void) {
  readTextFile('.csv,text/csv', async (t) => {
    const { hevySummary, importHevyCsv } = await import('../../shared/hevy');
    const d = structuredClone(data);
    const r = importHevyCsv(d, t);
    if (!r.workouts) {
      ask.error(hevySummary(r));
      return;
    }
    await snapshot(data, 'antes de importar');
    replace(d);
    ask.notice(hevySummary(r));
  });
}
