import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DOC_PATH = path.resolve(__dirname, '../docs/declaraciones-play.md');
const PLAN_BETA_PATH = path.resolve(__dirname, '../docs/plan-beta.md');

describe('declaraciones de seguridad de los datos y salud para Google Play (issues #160 y #241)', () => {
  it('el documento docs/declaraciones-play.md existe y tiene contenido sustancial', () => {
    expect(fs.existsSync(DOC_PATH)).toBe(true);
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content.length).toBeGreaterThan(5000);
  });

  it('incluye el inventario trazable con todas las categorías requeridas', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    const requiredCategories = [
      'Cuenta, Autenticación y Borrado',
      'Entrenamientos y Planificación',
      'Medidas Corporales',
      'Frecuencia Cardíaca',
      'Supabase',
      'Credenciales del Protocolo MCP',
      'Google Identity',
      'Proveedores del Módulo Coach IA',
      'Consentimiento Explícito de Salud y Exportación a Health Connect',
    ];

    for (const cat of requiredCategories) {
      expect(content).toContain(cat);
    }

    // Comprueba que distingue taxativamente entre almacenamiento local, transferencia y terceros
    expect(content).toContain('Almacenamiento local');
    expect(content).toContain('Transferencia / Tránsito');
    expect(content).toContain('Terceros involucrados');
  });

  it('refleja el almacenamiento local real sin referencias obsoletas a SQLite/Room', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content).toContain('IndexedDB');
    expect(content).toContain('SharedPreferences');
    expect(content).toContain('android/wear/src/main/java/com/workstation/app/Local.kt');
    expect(content).not.toContain('SQLite');
    expect(content).not.toContain('Room');
  });

  it('todos los ficheros del repositorio citados en el documento existen físicamente', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    const linkMatches = [...content.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)];
    const docsDir = path.dirname(DOC_PATH);

    for (const match of linkMatches) {
      const target = match[2];
      if (target.startsWith('#') || target.startsWith('http://') || target.startsWith('https://')) {
        continue;
      }

      const cleanTarget = target.split('#')[0];
      if (!cleanTarget) continue;

      const resolved = path.resolve(docsDir, cleanTarget);
      expect(fs.existsSync(resolved), `El enlace relativo '${target}' no apunta a un fichero existente: ${resolved}`).toBe(true);
    }
  });

  it('contiene el borrador de Seguridad de los datos (Data safety) con desglose por categorías', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content).toContain('Seguridad de los datos');
    expect(content).toContain('Información Personal');
    expect(content).toContain('Salud y Actividad Física');
    expect(content).toContain('Rendimiento de la Aplicación');
    expect(content).toContain('Datos Expresamente NO Recopilados');

    // Comprueba preguntas clave
    expect(content).toContain('cifran en tránsito');
    expect(content).toContain('solicitar que se eliminen sus datos');
  });

  it('contiene la declaración de apps de salud con permisos biométricos, Health Connect y descargo médico', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content).toContain('Declaración de Aplicaciones de Salud');
    expect(content).toContain('Actividad y estado físico');
    expect(content).toContain('android.permission.BODY_SENSORS');
    expect(content).toContain('android.permission.health.READ_HEART_RATE');
    expect(content).toContain('android.permission.FOREGROUND_SERVICE_HEALTH');
    expect(content).toContain('android.permission.health.WRITE_EXERCISE');
    expect(content).toContain('android.permission.health.WRITE_HEART_RATE');
    expect(content).toContain('HealthRationaleActivity');
    expect(content).toContain('ViewPermissionUsageActivity');
    expect(content).toContain('Descargo de Responsabilidad Médica');
    expect(content).toContain('no es un dispositivo médico ni un software clínico');
  });

  it('refleja Health Connect (#163) implementado y la obligación de declararlo en Google Play Console', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content).toContain('#163');
    expect(content).toContain('docs/health-connect.md');
    expect(content).toContain('android/phone/src/main/AndroidManifest.xml');
    expect(content).toContain('sí debe declararse');
    expect(content).not.toContain('NO declarar integración con Health Connect en esta fase');
    expect(content).not.toContain('no se solicita ningún permiso de Health Connect');
  });

  it('refleja el borrado de cuenta implementado (#146), el consentimiento de salud y marca [Adrián] donde falta validación o URL externa', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content).toContain('#146');
    expect(content).toContain('supabase/functions/delete-account/handler.ts');
    expect(content).toContain('cloud.deleteAccount()');
    expect(content).toContain('DeleteAccountSheet');
    expect(content).toContain('shared/health-consent.ts');
    expect(content).toContain('HealthConsentGate');
    expect(content).toContain('app/src/components/Account.tsx');
    expect(content).toContain('Borrar todos los datos');
    expect(content).toContain('answer/13327111');
    expect(content).toContain('[Adrián]');
    expect(content).toContain('responsable del tratamiento');
    expect(content).toContain('Buzón oficial');
    expect(content).not.toContain('Pendiente de implementación en issue [#146]');
  });

  it('no presenta los borradores como asesoramiento legal', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    expect(content).toContain('No constituye asesoramiento legal');
  });

  it('todas las fuentes oficiales incluyen URL canónica HTTPS y fecha de consulta', () => {
    const content = fs.readFileSync(DOC_PATH, 'utf8');
    const requiredSources = [
      'https://support.google.com/googleplay/android-developer/answer/10787469',
      'https://support.google.com/googleplay/android-developer/answer/16679511',
      'https://support.google.com/googleplay/android-developer/answer/14738291',
      'https://support.google.com/googleplay/android-developer/answer/12991134',
      'https://developer.android.com/health-and-fitness/health-connect/publish',
      'https://support.google.com/googleplay/android-developer/answer/13327111',
      'https://support.google.com/googleplay/android-developer/answer/10144311',
      'https://developer.android.com/health-and-fitness/health-connect',
      'https://developer.android.com/docs/quality-guidelines/wear-app-quality',
    ];

    for (const url of requiredSources) {
      expect(content).toContain(url);
    }

    expect(content).toContain('14 de diciembre de 2026');
  });

  it('docs/plan-beta.md enlaza a docs/declaraciones-play.md como material pendiente de validación', () => {
    expect(fs.existsSync(PLAN_BETA_PATH)).toBe(true);
    const planContent = fs.readFileSync(PLAN_BETA_PATH, 'utf8');
    expect(planContent).toContain('declaraciones-play.md');
  });
});
