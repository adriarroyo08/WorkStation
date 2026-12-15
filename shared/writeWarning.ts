type Key = 'data' | 'active' | 'ai';

// Cada escritura sustituye el valor completo de su clave. Guardar otra clave no repara el fallo.
export function createLocalWriter(write: (key: Key, value: unknown) => Promise<void>, warn: (visible: boolean) => void) {
  const failed = new Set<Key>();
  return async (key: Key, value: unknown) => {
    try {
      await write(key, value);
    } catch {
      const first = failed.size === 0;
      failed.add(key);
      if (first) warn(true);
      return;
    }
    if (failed.delete(key) && failed.size === 0) warn(false);
  };
}
