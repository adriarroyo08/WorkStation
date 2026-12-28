import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const GUIDE_PATH = path.resolve(__dirname, '../docs/guia-probadores.md');
const PLAN_BETA_PATH = path.resolve(__dirname, '../docs/plan-beta.md');

describe('guía para probadores de la beta cerrada (issue #276)', () => {
  it('existe, es breve y está escrita en castellano', () => {
    expect(fs.existsSync(GUIDE_PATH)).toBe(true);
    const content = fs.readFileSync(GUIDE_PATH, 'utf8');
    const lines = content.split(/\r?\n/).length;
    expect(lines).toBeGreaterThan(40);
    expect(lines).toBeLessThanOrEqual(160);
  });

  it('todos los enlaces relativos existen en el repositorio', () => {
    const content = fs.readFileSync(GUIDE_PATH, 'utf8');
    const links = [...content.matchAll(/\[[^\]]+\]\(([^)#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]);
    const relative = links.filter((href) => !/^https?:\/\//.test(href));
    expect(relative.length).toBeGreaterThan(0);
    for (const rel of relative) {
      const target = path.resolve(path.dirname(GUIDE_PATH), rel);
      expect(fs.existsSync(target), `No existe el enlace relativo: ${rel}`).toBe(true);
    }
  });

  it('cubre los criterios obligatorios y deja pendientes de Adrián los datos que faltan', () => {
    const content = fs.readFileSync(GUIDE_PATH, 'utf8');
    expect(content).toContain('14 días');
    expect(content).toContain('12 probadores');
    expect(content).toContain('gratuita');
    expect(content).toContain('No da consejo médico');
    expect(content).toContain('PRIVACY.md');
    expect(content).toContain('https://github.com/adriarroyo08/WorkStation/issues/new?template=beta-feedback.yml');
    expect(content).not.toContain('.github/ISSUE_TEMPLATE/beta-feedback.yml');
    expect(fs.existsSync(path.resolve(__dirname, '../.github/ISSUE_TEMPLATE/beta-feedback.yml'))).toBe(true);
    expect(content).not.toContain('Si no la marcas, no se sincronizan esos datos');
    expect(content).toContain('no se puede crear la cuenta');
    expect(content).toContain('cierres sesión o borres la cuenta');
    expect(content).toContain('usar la app sin cuenta');
    expect(content).toContain('Coach IA');
    expect(content).toContain('análisis de informes');
    expect(content).toContain('resumen de tu entrenamiento y tu pregunta');
    expect(content).toContain('Borrar cuenta');
    expect(content).toContain('BORRAR');
    expect(content).toContain('Borrar todos los datos');
    expect(content).toContain('Salir');
    expect(content).toContain('Enlace de alta a la beta cerrada:** **[Pendiente de Adrián]**');
    expect(content).toContain('Correo de contacto de la beta:** **[Pendiente de Adrián]**');
    expect(content).not.toContain('play.google.com/apps/testing');
    expect(content).not.toContain('adriarroyo2002@gmail.com');
  });

  it('cita las páginas oficiales de Google Play con fecha de consulta', () => {
    const content = fs.readFileSync(GUIDE_PATH, 'utf8');
    expect(content).toContain('https://support.google.com/googleplay/android-developer/answer/14151465?hl=es');
    expect(content).toContain('https://support.google.com/googleplay/answer/7003180?hl=es');
    expect(content).toContain('28 de diciembre de 2026');
  });

  it('mantiene los nombres reales de pantallas y botones de app/src y android/wear', () => {
    const content = fs.readFileSync(GUIDE_PATH, 'utf8');
    const appTrain = fs.readFileSync(path.resolve(__dirname, '../app/src/components/Train.tsx'), 'utf8');
    const appLogger = fs.readFileSync(path.resolve(__dirname, '../app/src/components/WorkoutLogger.tsx'), 'utf8');
    const appSettings = fs.readFileSync(path.resolve(__dirname, '../app/src/components/Settings.tsx'), 'utf8');
    const appHealth = fs.readFileSync(path.resolve(__dirname, '../app/src/components/HealthConnectSettings.tsx'), 'utf8');
    const appAccount = fs.readFileSync(path.resolve(__dirname, '../app/src/components/Account.tsx'), 'utf8');
    const wearUi = fs.readFileSync(path.resolve(__dirname, '../android/wear/src/main/java/com/workstation/app/WatchUi.kt'), 'utf8');

    for (const label of ['Empezar entrenamiento vacío', 'Nueva rutina', 'Explorar', 'Noticias']) {
      expect(content).toContain(label);
      expect(appTrain).toContain(label);
    }
    for (const label of ['Añadir ejercicio', 'Terminar', 'Descanso', 'Saltar']) {
      expect(content).toContain(label);
      expect(appLogger).toContain(label);
    }
    for (const label of ['Exportar backup (JSON)', 'Exportar entrenamientos (CSV)', 'Importar CSV de Hevy', 'Importar CSV de Strong', 'Borrar todos los datos']) {
      expect(content).toContain(label);
      expect(appSettings).toContain(label);
    }
    expect(content).toContain('Exportar entrenamientos a Health Connect');
    expect(appHealth).toContain('Exportar entrenamientos a Health Connect');
    for (const label of ['Continuar con Google', 'Continuar con email', 'Sincronizar ahora', 'Borrar cuenta', 'Borrar definitivamente']) {
      expect(content).toContain(label);
      expect(appAccount).toContain(label);
    }
    for (const label of ['Entreno vacío', 'Empezar', 'Historial', 'Completar serie', 'Terminar entreno', 'Todo hecho', 'Revisar series', 'sin enviar']) {
      expect(content).toContain(label);
      expect(wearUi).toContain(label);
    }
  });

  it('está enlazada desde docs/plan-beta.md', () => {
    const plan = fs.readFileSync(PLAN_BETA_PATH, 'utf8');
    expect(plan).toContain('(guia-probadores.md)');
  });
});
