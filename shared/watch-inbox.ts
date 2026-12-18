// Buzón de los entrenos hechos en el reloj. Confirmar uno borra el DataItem, que es la única copia completa fuera
// del móvil: el reloj solo se queda un resumen. Por eso la confirmación espera a que el entreno esté en disco.
// Sin confirmación, Android vuelve a entregarlo la próxima vez que se abre la web.
import { parseWatchWorkout } from './watch-library';
import type { WorkstationData } from './types';

interface WatchInboxActions {
  /** Confirma al reloj: a partir de aquí borra su copia. */
  ack: (id: string) => void;
  /** Un entreno nuevo ha quedado guardado. */
  saved: (name: string) => void;
  /** No se ha podido leer: no se confirma, para no perderlo. */
  unreadable: () => void;
}

export function createWatchInbox({ ack, saved, unreadable }: WatchInboxActions) {
  // id → nombre si es nuevo, null si ya estaba en los datos (un reenvío).
  const waiting = new Map<string, string | null>();

  /** Añade a `d` el entreno que llega del reloj. Hay que guardar `d` después: la confirmación sale de `persisted`. */
  function receive(json: string, d: WorkstationData) {
    let id: unknown;
    try {
      id = (JSON.parse(json) as { id?: unknown } | null)?.id;
    } catch {
      return unreadable();
    }
    if (typeof id !== 'string' || !id) return unreadable();
    // Antes que validarlo: si ya se guardó, hay que confirmarlo aunque sus ejercicios se hayan borrado después.
    if (d.workouts.some((x) => x.id === id)) {
      if (!waiting.has(id)) waiting.set(id, null);
      return;
    }
    const w = parseWatchWorkout(json, d);
    if (!w) return unreadable();
    d.workouts.push(w);
    waiting.set(w.id, w.name);
  }

  /** Se llama con lo que acaba de escribirse en disco. */
  function persisted(d: WorkstationData) {
    const stored = new Set(d.workouts.map((w) => w.id));
    for (const [id, name] of waiting) {
      if (!stored.has(id)) continue;
      waiting.delete(id);
      ack(id);
      if (name !== null) saved(name);
    }
  }

  return { receive, persisted };
}
