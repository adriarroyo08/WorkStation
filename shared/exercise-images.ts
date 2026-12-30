// Imágenes de ejercicios con licencia libre comprobada en su origen, servidas con la app (app/public/ejercicios).
// Aquí se dice qué dibujo lleva cada ejercicio; los ficheros los genera scripts/build-exercise-images.py.
// Regla: solo se asigna un dibujo si enseña ese ejercicio con ese material. Si no lo hay, la app pinta uno propio
// (ExerciseArt en app/src/components/ExerciseArt.tsx).
import { DEFAULT_EXERCISES } from './exercises';
import type { Exercise } from './types';
import { WGER_CREDITS } from './wger-credits';

export type ImageSource = 'robinjue' | 'everkinetic' | 'everkinetic-ia';

export interface Credit {
  text: string;
  license: string;
  licenseUrl: string;
  url: string;
}

// Atribución obligatoria de cada colección (CC BY 4.0 y CC BY-SA 4.0: autor, licencia, enlace y cambios).
export const SOURCES: Record<ImageSource, Credit & { name: string; changes: string }> = {
  robinjue: {
    name: 'Exercise Animations',
    text: '© 2026 Robin Jüngerich · Exercise Animations · CC BY 4.0',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    url: 'https://github.com/RobinJue/free-exercise-animations',
    changes: 'convertidas a WebP, reducidas y con menos fotogramas',
  },
  everkinetic: {
    name: 'Everkinetic',
    text: 'Everkinetic (Greg Priday) · CC BY-SA 4.0',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    url: 'https://github.com/everkinetic/data',
    changes: 'fondo quitado, reducidas y convertidas a WebP; en el tema oscuro se invierte el trazo. Los dibujos modificados se comparten con la misma licencia',
  },
  'everkinetic-ia': {
    name: 'Everkinetic (dibujo hecho con IA)',
    text: 'Everkinetic (dibujo hecho con IA) · CC BY-SA 4.0',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    url: 'https://github.com/everkinetic/data',
    changes: 'fondo quitado, reducidas y convertidas a WebP; en el tema oscuro se invierte el trazo. Los dibujos modificados se comparten con la misma licencia',
  },
};

// id del ejercicio → «colección:fichero de origen».
export const IMAGE_BY_EXERCISE: Record<string, `${ImageSource}:${string}`> = {
  // Animaciones de Robin Jüngerich
  'press-banca': 'robinjue:chest_bench-press_barbell',
  'press-banca-mancuernas': 'robinjue:chest_bench-press_dumbbell',
  'press-inclinado-mancuernas': 'robinjue:chest_incline-press_dumbbell',
  aperturas: 'robinjue:chest_chest-fly_dumbbell',
  'pec-deck': 'robinjue:chest_pec-deck_leverage-machine',
  flexiones: 'robinjue:chest_push-up_body-weight',
  dominadas: 'robinjue:back_pull-up_body-weight',
  'dominadas-lastradas': 'robinjue:back_pull-up_body-weight',
  'jalon-pecho': 'robinjue:back_lat-pulldown_cable',
  'remo-barra': 'robinjue:back_row_barbell',
  'remo-sentado': 'robinjue:back_row_cable',
  'peso-muerto': 'robinjue:legs_deadlift_barbell',
  'press-hombro-mancuernas': 'robinjue:shoulders_seated-shoulder-press_dumbbell',
  'elevaciones-laterales': 'robinjue:shoulders_lateral-raise_dumbbell',
  'elevaciones-frontales': 'robinjue:shoulders_front-raise_dumbbell',
  pajaros: 'robinjue:shoulders_rear-delt-fly_dumbbell',
  'curl-barra': 'robinjue:biceps_curl_barbell',
  'curl-mancuernas': 'robinjue:biceps_curl_dumbbell',
  'curl-martillo': 'robinjue:biceps_hammer-curl_dumbbell',
  'curl-martillo-polea': 'robinjue:biceps_hammer-curl-with-rope_cable',
  'curl-spider': 'robinjue:biceps_lying-preacher-curl_barbell',
  'curl-polea': 'robinjue:biceps_curl_cable',
  'extension-triceps-polea': 'robinjue:triceps_tricep-pushdown_cable',
  'extension-triceps-cuerda': 'robinjue:triceps_rope-tricep-pushdown_cable',
  'fondos-banco': 'robinjue:triceps_bench-dip-knees-bent_body-weight',
  'curl-muneca': 'robinjue:forearms_wrist-curl_barbell',
  'curl-inverso': 'robinjue:biceps_reverse-curl_barbell',
  sentadilla: 'robinjue:legs_squat_barbell',
  prensa: 'robinjue:legs_leg-press_sled-machine',
  'extension-cuadriceps': 'robinjue:legs_leg-extension_leverage-machine',
  'peso-muerto-rumano': 'robinjue:legs_romanian-deadlift_barbell',
  'curl-femoral': 'robinjue:legs_leg-curl_leverage-machine',
  'gemelos-pie': 'robinjue:legs_standing-calf-raise_leverage-machine',
  plancha: 'robinjue:core_plank_weighted',
  crunch: 'robinjue:core_crunch-floor_body-weight',
  'elevacion-piernas': 'robinjue:core_hanging-leg-raise_body-weight',
  'crunch-polea': 'robinjue:core_crunch_cable',
  'dead-bug': 'robinjue:core_dead-bug_body-weight',
  'abduccion-lateral': 'robinjue:legs_straight-leg-outer-hip-abductor_body-weight',
  'aduccion-lateral': 'robinjue:legs_side-lying-hip-adduction_body-weight',
  'extension-lumbar-suelo': 'robinjue:back_lower-back-curl_body-weight',
  'puente-gluteo-suelo': 'robinjue:legs_glute-bridge_body-weight',
  'puente-gluteo-unilateral': 'robinjue:legs_single-leg-bridge-with-outstretched-leg_body-weight',
  // Dibujos de Everkinetic (inicio y fin)
  'press-inclinado': 'everkinetic:0043',
  'press-declinado': 'everkinetic:0051',
  'press-banca-smith': 'everkinetic:0078',
  'press-pecho-maquina': 'everkinetic:0066',
  'aperturas-inclinadas': 'everkinetic:0062',
  'cruce-poleas': 'everkinetic:0048',
  fondos: 'everkinetic:0054',
  'flexiones-declinadas': 'everkinetic:0075',
  'jalon-cerrado': 'everkinetic:0096',
  'jalon-brazos-rectos': 'everkinetic:0092',
  'remo-supino': 'everkinetic:0026',
  'remo-mancuerna': 'everkinetic:0024',
  'remo-t': 'everkinetic:0029',
  'remo-invertido': 'everkinetic:0086',
  pullover: 'everkinetic:0079',
  hiperextensiones: 'everkinetic:0103',
  'buenos-dias': 'everkinetic:0101',
  encogimientos: 'everkinetic:0030',
  'encogimientos-mancuernas': 'everkinetic:0005',
  'encogimientos-polea': 'everkinetic:0009',
  'press-militar-sentado': 'everkinetic:0004',
  'remo-al-menton': 'everkinetic:0016',
  'elevaciones-frontales-polea': 'everkinetic:0008',
  'curl-z': 'everkinetic:0226',
  'curl-inclinado': 'everkinetic:0214',
  'curl-predicador': 'everkinetic:0239',
  'curl-predicador-maquina': 'everkinetic:0236',
  'curl-concentrado': 'everkinetic:0220',
  'press-frances': 'everkinetic:0183',
  'extension-triceps-cabeza': 'everkinetic:0198',
  'extension-triceps-polea-una': 'everkinetic:0166',
  'press-cerrado': 'everkinetic:0049',
  'fondos-triceps': 'everkinetic:0172',
  'fondos-lastrados': 'everkinetic:0172',
  'sentadilla-frontal': 'everkinetic:0138',
  'sentadilla-smith': 'everkinetic:0124',
  'sentadilla-hack': 'everkinetic:0123',
  zancadas: 'everkinetic:0115',
  'zancadas-caminando': 'everkinetic:0114',
  'curl-femoral-sentado': 'everkinetic:0119',
  'curl-femoral-pie': 'everkinetic:0120',
  abductores: 'everkinetic:0156',
  aductores: 'everkinetic:0157',
  'gemelos-sentado': 'everkinetic:0279',
  'gemelos-sentado-barra': 'everkinetic:0272',
  'gemelos-sentado-unilateral': 'everkinetic:0276',
  'gemelos-prensa': 'everkinetic:0273',
  'gemelos-banda': 'everkinetic:0274',
  'plancha-lateral': 'everkinetic:0113',
  'crunch-bicicleta': 'everkinetic:0284',
  'codo-rodilla': 'everkinetic:0289',
  'flexion-lateral': 'everkinetic:0294',
  'press-declinado-maquina': 'everkinetic:0085',
  'cuello-isometrico-frontal-posterior': 'everkinetic:0001',
  'cuello-isometrico-lateral': 'everkinetic:0002',
  // Dibujos de Everkinetic hechos con IA (mismo repositorio y licencia)
  'dominadas-supinas': 'everkinetic-ia:0089',
  'press-hombro-maquina': 'everkinetic-ia:0003',
  'press-inclinado-maquina': 'everkinetic-ia:0084',
};

const split = (ref: string) => {
  const i = ref.indexOf(':');
  return { source: ref.slice(0, i) as ImageSource, file: ref.slice(i + 1) };
};

// Ejercicios cuyo dibujo no vale para la ficha del catálogo con la que comparten `media` (cambia el banco o la polea).
const NOT_FOR_CATALOG = new Set(['curl-polea', 'curl-muneca', 'extension-lumbar-suelo']);
const IMAGE_BY_MEDIA = new Map<string, string>();
for (const e of DEFAULT_EXERCISES) {
  const ref = IMAGE_BY_EXERCISE[e.id];
  if (ref && e.media && !NOT_FOR_CATALOG.has(e.id) && !IMAGE_BY_MEDIA.has(e.media)) IMAGE_BY_MEDIA.set(e.media, ref);
}
const BASE_IDS = new Set(DEFAULT_EXERCISES.map((e) => e.id));

export type ExerciseImage =
  | { kind: 'animation'; file: string; credit: Credit } // robinjue: <file>-{dark,light}.webp, -pasos- y -mini-
  | { kind: 'drawing'; file: string; credit: Credit } // everkinetic: <file>-1.webp y <file>-2.webp
  | { kind: 'photo'; urls: string[]; credit: Credit }; // fotos de wger enlazadas

/** Imagen con licencia comprobada de un ejercicio, con su crédito; null si no hay (la app pinta un dibujo propio). */
export function exerciseImage(e: Pick<Exercise, 'id' | 'media'>): ExerciseImage | null {
  // Un ejercicio de la biblioteca sin dibujo no hereda el de otro que comparta su ficha del catálogo.
  const ref = BASE_IDS.has(e.id) ? IMAGE_BY_EXERCISE[e.id] : e.media && IMAGE_BY_MEDIA.get(e.media);
  if (ref) {
    const { source, file } = split(ref);
    return { kind: source === 'robinjue' ? 'animation' : 'drawing', file, credit: SOURCES[source] };
  }
  const urls = (e.media?.split('|') ?? []).filter((u) => Object.hasOwn(WGER_CREDITS, u));
  if (!urls.length) return null;
  const credits = urls.map((u) => WGER_CREDITS[u]);
  const authors = [...new Set(credits.map((c) => `${c.author || 'autor sin indicar'}${c.ai ? ' (hecha con IA)' : ''}`))].join(', ');
  // Si las dos fotos tuvieran licencias distintas, solo se enseña la primera: así el crédito es exacto.
  const same = credits.every((c) => c.license === credits[0].license);
  const { license, licenseUrl } = credits[0];
  return { kind: 'photo', urls: same ? urls : urls.slice(0, 1), credit: { text: `${authors} · wger.de · ${license}`, license, licenseUrl, url: urls[0] } };
}
