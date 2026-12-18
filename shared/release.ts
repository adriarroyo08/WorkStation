/** Devuelve la etiqueta que falta para la versión del push a main. */
export function releaseTag(previous: string, current: string, tags: string[]): string | null {
  if (previous === current) return null;
  if (!/^\d+\.\d+\.\d+$/.test(current)) throw new Error('Versión de la app inválida');
  const tag = `v${current}`;
  return tags.includes(tag) ? null : tag;
}
