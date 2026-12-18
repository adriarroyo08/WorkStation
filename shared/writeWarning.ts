type Changes = Partial<Record<'data' | 'active' | 'ai', unknown>>;

export function createLocalWriter(write: (entries: [string, unknown][]) => Promise<void>, warn: (visible: boolean) => void) {
  const pending = new Map<string, Changes>();
  const failed = new Set<string>();
  const listeners = new Set<(data: unknown) => void>();

  async function save(changes: Changes) {
    // Hasta confirmar el cierre, incluso un nuevo entrenamiento debe guardarse
    // junto con el historial para no sobrescribir la única copia en disco.
    const closing = pending.get('active');
    if (closing && 'data' in closing && ('data' in changes || 'active' in changes)) changes = { ...closing, ...changes };
    const keys = Object.keys(changes);
    for (const key of keys) pending.set(key, changes);
    let success = true;
    try {
      await write(Object.entries(changes));
    } catch {
      success = false;
    }
    const wasVisible = failed.size > 0;
    for (const key of keys) {
      if (pending.get(key) !== changes) continue;
      if (success) {
        pending.delete(key);
        failed.delete(key);
      } else failed.add(key);
    }
    if (wasVisible !== failed.size > 0) warn(!wasVisible);
    if (success && 'data' in changes) listeners.forEach((f) => f(changes.data));
  }

  /** Avisa con los datos que acaban de escribirse, también tras un reintento. Devuelve cómo darse de baja. */
  function onDataSaved(f: (data: unknown) => void) {
    listeners.add(f);
    return () => void listeners.delete(f);
  }

  function retry() {
    for (const changes of new Set(pending.values())) {
      if (Object.keys(changes).some((key) => failed.has(key))) void save({ ...changes });
    }
  }
  return { save, retry, onDataSaved };
}
