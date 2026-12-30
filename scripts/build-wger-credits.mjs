// Autor y licencia de cada foto de wger que enlaza el catálogo (CC BY-SA exige citarlos) → shared/wger-credits.ts.
// Quita de app/public/catalog.json las fotos que wger ya no tiene y las que vienen de free-exercise-db (origen sin aclarar).
// Uso: node scripts/build-wger-credits.mjs [ruta-local-a-exerciseimage.json]   (después de build-catalog.mjs)
import { readFileSync, writeFileSync } from 'node:fs';

const API = 'https://wger.de/api/v2/exerciseimage/?limit=2000&format=json';
const LICENSES = {
  1: ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/'],
  2: ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  3: ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
};
const catalogUrl = new URL('../app/public/catalog.json', import.meta.url);
const catalog = JSON.parse(readFileSync(catalogUrl, 'utf8'));
const { results } = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : await (await fetch(API)).json();
const byUrl = new Map(results.map((r) => [r.image, r]));
const credits = {};
let removed = 0;
for (const item of catalog) {
  if (!item.images) continue;
  const keep = item.images.filter((url) => {
    const r = byUrl.get(url);
    return r && LICENSES[r.license] && !/free-exercise-db/.test(`${r.license_author} ${r.license_object_url} ${r.license_derivative_source_url}`);
  });
  removed += item.images.length - keep.length;
  if (keep.length) item.images = keep;
  else delete item.images;
  for (const url of keep) {
    const r = byUrl.get(url);
    const [license, licenseUrl] = LICENSES[r.license];
    credits[url] = { author: r.license_author.trim(), license, licenseUrl, ...(r.is_ai_generated ? { ai: true } : {}) };
  }
}
writeFileSync(catalogUrl, JSON.stringify(catalog));
const q = (s) => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const lines = Object.entries(credits).map(([url, c]) => `  ${q(url)}: { author: ${q(c.author)}, license: ${q(c.license)}, licenseUrl: ${q(c.licenseUrl)}${c.ai ? ', ai: true' : ''} },`);
writeFileSync(
  new URL('../shared/wger-credits.ts', import.meta.url),
  `// Generado por scripts/build-wger-credits.mjs: autor (vacío si wger no lo indica) y licencia de cada foto de wger del catálogo.\nexport const WGER_CREDITS: Record<string, { author: string; license: string; licenseUrl: string; ai?: boolean }> = {\n${lines.join('\n')}\n};\n`,
);
console.log(`${lines.length} fotos con crédito, ${removed} quitadas`);
