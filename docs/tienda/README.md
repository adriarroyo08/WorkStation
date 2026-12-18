# Recursos de Tienda de WorkStation (Google Play y Wear OS)

> **Referencia:** Issue [#162](https://github.com/adriarroyo08/WorkStation/issues/162) (Parte de [#125](https://github.com/adriarroyo08/WorkStation/issues/125)) · Especificación base: [docs/ficha-play.md](../ficha-play.md).  
> **Estado:** Capturas reales generadas y verificadas en emuladores locales Android y Wear OS con datos 100 % ficticios. **No publicar en Google Play Console sin revisión y aprobación expresa de [Adrián].**

---

## 1. Fuentes Oficiales Contrastadas

| Fuente oficial | URL | Aspectos verificados (consulta 7 de diciembre de 2026) |
| :--- | :--- | :--- |
| **Google Play Console Help — Add preview assets to showcase your app** | `https://support.google.com/googleplay/android-developer/answer/9866151` | Mínimo 2 y máximo 8 capturas para smartphone (aspecto entre 1:2 y 2:1, lado 320–3840 px, JPEG o PNG 24-bit sin alfa). Wear OS: mínimo 1 captura, relación 1:1 (mín. 384×384 px), sin alfa, sin marcos ni texto añadido. Icono 512×512 px PNG 32-bit; Gráfico de funciones 1024×500 px PNG/JPEG 24-bit sin alfa. |
| **Android Developers — Wear OS app quality guidelines** | `https://developer.android.com/docs/quality-guidelines/wear-app-quality` | Capturas reales de la app Wear OS en relación 1:1, sin marcos físicos de reloj, sin fondos transparentes ni máscaras circulares simuladas, fondo negro liso y representación fiel de la versión actual. |
| **Google Play Console Help — Metadata policy** | `https://support.google.com/googleplay/android-developer/answer/9898842` | Prohibición de promesas engañosas, funciones no disponibles o activos de competidores. |

---

## 2. Entorno, Versiones y Commit de Captura

| Parámetro | Móvil (`:phone`) | Reloj (`:wear`) |
| :--- | :--- | :--- |
| **Emulador (AVD)** | `Medium_Phone_API_36.1` (`1080 × 2400 px`, `420 dpi`, x86_64) | `TicWatch-test` (`454 × 454 px` nativos, `320 dpi`, `wearos_large_round`, x86_64) |
| **Sistema operativo** | Android 16 (API 36) | Wear OS / Android 13 (API 33) |
| **Paquete y versión** | `com.workstation.app` · `versionName 1.25.0` (`versionCode 3` local) | `com.workstation.app` · `versionName 1.25.0` (`versionCode 3` local) |
| **Commit base de código** | `15ac1ab` (`origin/main`) | `15ac1ab` (`origin/main`) |
| **Resolución final entregada** | `1080 × 2400 px` (relación 9:20, PNG 24-bit RGB sin canal alfa) | `450 × 450 px` (recorte central 2 px por lado desde `454 × 454 px`, relación 1:1, PNG 24-bit RGB sin canal alfa, fondo `#000000`) |
| **Datos en pantalla** | Perfil ficticio («Carlos Gómez», 78,5 kg, rutina «Torso Fuerza A» y «Pierna Fuerza - Sesión B»). Sin cuentas reales, emails, claves de API ni enlaces de sincronización. | Biblioteca ficticia generada con `buildWatchLibrary()` a partir del respaldo ficticio, más pulso simulado en el sensor Goldfish (`128` y `134 ppm`). |

---

## 3. Correspondencia Archivo → Pantalla → Formato de Tienda

### 3.1. Smartphone Android (`1080 × 2400 px`, PNG 24-bit RGB sin alfa)

| Archivo | Pantalla real y componente | Flujo real mostrado | Formato y canal de tienda |
| :--- | :--- | :--- | :--- |
| [movil-01-entreno-vivo.png](movil-01-entreno-vivo.png) | Diario de entrenamiento en vivo ([WorkoutLogger.tsx](../../app/src/components/WorkoutLogger.tsx)) | Sesión activa `Torso Fuerza A`, `Press de banca (barra)` con series de calentamiento, efectiva y al fallo, columna RIR, insignia de récord en vivo y barra inferior de descanso (`1:44`). | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |
| [movil-02-dominadas-peso-corporal.png](movil-02-dominadas-peso-corporal.png) | Ficha de ejercicio con peso corporal ([ExercisesTab.tsx](../../app/src/components/ExercisesTab.tsx), [bodyweight-load.ts](../../shared/bodyweight-load.ts)) | Ficha de `Dominadas` con desglose de carga total (`93,5 kg` = `78,5 kg` peso corporal + `15 kg` lastre) y `1RM estimado · mejor marca: 112,4 kg`. | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |
| [movil-03-catalogo-evidencia.png](movil-03-catalogo-evidencia.png) | Mapa anatómico y evidencia ([BodyMap.tsx](../../app/src/components/BodyMap.tsx), [exercise-evidence.ts](../../shared/exercise-evidence.ts)) | Ficha de `Sentadilla (barra)` con silueta muscular frontal/trasera, porcentajes de activación, patrón, insignia `Hipertrofia` y fuentes científicas citadas. | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |
| [movil-04-resumen-entreno.png](movil-04-resumen-entreno.png) | Resumen tras finalizar sesión ([WorkoutDetail.tsx](../../app/src/components/WorkoutDetail.tsx)) | Pantalla `¡Buen trabajo!` tras terminar `Torso Fuerza A`: silueta muscular, `8,4 t`, `57 min`, `22 series`, `186 reps`, récords batidos, logro desbloqueado y comparativa `Frente a la última vez`. | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |
| [movil-05-medidas-corporales.png](movil-05-medidas-corporales.png) | Evolución de medidas corporales ([Measurements.tsx](../../app/src/components/Measurements.tsx)) | Registro estrictamente local con tarjetas de peso (`78,5 kg`, `-1,7`), grasa corporal (`15,1 %`), pecho, cintura y gráfica lineal de 3 meses (`80,2` → `78,5 kg`). | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |
| [movil-06-biblioteca-cientifica.png](movil-06-biblioteca-cientifica.png) | Biblioteca científica offline ([Articles.tsx](../../app/src/components/Articles.tsx)) | Artículo integrado `Volumen semanal e hipertrofia` (`Evidencia: Metaanálisis`) con resumen, etiquetas y enlace bibliográfico DOI a Schoenfeld, Ogborn y Krieger (2017). | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |
| [movil-07-historial.png](movil-07-historial.png) | Historial de entrenamientos ([History.tsx](../../app/src/components/History.tsx)) | Listado mensual con resumen agregado (`3 entrenos en diciembre · 2 h 50 min · 26,4 t · 53 series`), tarjetas de sesión, siluetas musculares e insignias de récords. | Smartphone · `1080 × 2400` · PNG 24-bit sin alfa |

### 3.2. Smartwatch Wear OS (`450 × 450 px`, relación 1:1, PNG 24-bit RGB sin alfa, fondo `#000000`)

| Archivo | Pantalla real (`WatchUi.kt`) | Flujo real mostrado | Formato y canal de tienda |
| :--- | :--- | :--- | :--- |
| [wear-01-inicio.png](wear-01-inicio.png) | `HomeScreen` ([WatchUi.kt](../../android/wear/src/main/java/com/workstation/app/WatchUi.kt)) | Inicio en el reloj: botón `Entreno vacío` y acceso directo a la rutina `Torso Fuerza A` (`8 ejercicios`) con silueta muscular frontal/trasera. | Wear OS · `450 × 450` (1:1) · PNG 24-bit sin alfa, sin marco |
| [wear-02-serie-activa.png](wear-02-serie-activa.png) | `SetScreen` ([WatchUi.kt](../../android/wear/src/main/java/com/workstation/app/WatchUi.kt)) | Serie activa `Press de banca (barra)` (`Serie 2 de 3`), `85 kg × 6 reps`, referencia `Anterior 82.5 × 6`, pulso `128 ppm`, anillo de progreso y botón `Completar serie`. | Wear OS · `450 × 450` (1:1) · PNG 24-bit sin alfa, sin marco |
| [wear-03-descanso.png](wear-03-descanso.png) | `RestScreen` ([WatchUi.kt](../../android/wear/src/main/java/com/workstation/app/WatchUi.kt)) | Cuenta atrás circular de descanso (`1:44`), lectura en vivo `134 ppm`, siguiente ejercicio (`Press de banca (barra) · 85 kg × 5`) y controles `−15`, saltar y `+15`. | Wear OS · `450 × 450` (1:1) · PNG 24-bit sin alfa, sin marco |
| [wear-04-ejercicios-sesion.png](wear-04-ejercicios-sesion.png) | `ExercisesScreen` ([WatchUi.kt](../../android/wear/src/main/java/com/workstation/app/WatchUi.kt)) | Navegación de ejercicios en sesión autónoma en el reloj (`Press de banca` terminado, `Dominadas 1/3 series`, duración y contador `5/23`). | Wear OS · `450 × 450` (1:1) · PNG 24-bit sin alfa, sin marco |
| [wear-05-resumen-entreno.png](wear-05-resumen-entreno.png) | `SummaryScreen` ([WatchUi.kt](../../android/wear/src/main/java/com/workstation/app/WatchUi.kt)) | Resumen al terminar en el reloj: `Entreno terminado`, `Torso Fuerza A`, duración `52:26`, `22 series`, `8420 kg` y acción `Listo`. | Wear OS · `450 × 450` (1:1) · PNG 24-bit sin alfa, sin marco |

---

## 4. Pasos Reproducibles

### 4.1. Compilación de la app web y APKs de depuración

```bash
npm install && npm --prefix app install && npm --prefix mcp install
npm --prefix app run build
cd android
keytool -genkeypair -keystore keystore/workstation.jks -storepass workstation -keypass workstation -alias workstation -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Workstation" -noprompt
./gradlew :phone:assembleDebug :wear:assembleDebug
```

### 4.2. Captura en emulador Smartphone (`Medium_Phone_API_36.1`)

1. Arrancar `Medium_Phone_API_36.1` (`1080 × 2400`, `420 dpi`) e instalar `android/phone/build/outputs/apk/debug/phone-debug.apk`.
2. Configurar barra de estado limpia mediante `com.android.systemui.demo` (reloj `10:30`, batería 100 %, sin notificaciones).
3. Abrir `com.workstation.app/.MainActivity`, saltar el tour inicial y cargar en IndexedDB (`keyval-store` → `keyval` → clave `data`) un respaldo JSON v1 con datos ficticios de 3 meses (`theme: 'dark'`, `effortScale: 'rir'`, `showRpe: true`, peso corporal `80,2 → 78,5 kg`, rutinas `Torso Fuerza A` y `Pierna Fuerza - Sesión B`).
4. Recorrer en la app real:
   - Iniciar `Torso Fuerza A`, completar calentamiento y 2 series efectivas de `Press de banca (barra)` para activar récord en vivo y descanso (`1:44`) → `adb shell screencap -p` (`movil-01`).
   - Completar la sesión y pulsar `Terminar` → `adb shell screencap -p` (`movil-04`).
   - Abrir pestaña `Historial` → `adb shell screencap -p` (`movil-07`).
   - Abrir pestaña `Ejercicios` → `Dominadas` → `adb shell screencap -p` (`movil-02`); volver y abrir `Sentadilla (barra)` desplazando hasta mapa muscular y fuentes → `adb shell screencap -p` (`movil-03`); volver y abrir `Biblioteca de artículos` → `Volumen semanal e hipertrofia` → `adb shell screencap -p` (`movil-06`).
   - Abrir pestaña `Perfil` → `Medidas` → `adb shell screencap -p` (`movil-05`).
5. Convertir cada captura a PNG 24-bit RGB sin canal alfa (`Image.open(...).convert('RGB').save(..., 'PNG', optimize=True)`).

### 4.3. Captura en emulador Wear OS (`TicWatch-test`)

1. Arrancar `TicWatch-test` (`454 × 454`, `320 dpi`), instalar `android/wear/build/outputs/apk/debug/wear-debug.apk` y conceder `android.permission.BODY_SENSORS` y `POST_NOTIFICATIONS`.
2. Sincronizar la biblioteca generada con `buildWatchLibrary()` (`shared/watch-library.ts`) mediante Data Layer de Wear OS (`/workstation/library`, ya sea emparejado con `:phone` o cargándola en el emulador local).
3. Capturar `HomeScreen` (`wear-01`), iniciar `Torso Fuerza A`, inyectar pulso en el sensor emulado (`adb -s <serial> emu sensor set heart-rate 128` y `134`) y capturar `SetScreen` (`wear-02`), `RestScreen` (`wear-03`), `ExercisesScreen` (`wear-04`) y `SummaryScreen` (`wear-05`).
4. Recortar 2 px por borde (`454 × 454` → `450 × 450 px`, relación 1:1) y guardar en PNG 24-bit RGB sin canal alfa sobre fondo negro `#000000`.

---

## 5. Revisión Visual y Coherencia con `docs/diseno.md`

- **Paleta y contraste ([docs/diseno.md](../diseno.md)):** Todas las capturas móviles utilizan el tema oscuro oficial (`--bg: #141414`, `--surface: #1f1f1f`, `--accent-fill: #c2410c`, `--accent-ink: #ff7a2e`, `--text: #f2f2f2`) sin degradados decorativos, sin sombras de color y sin emojis en la interfaz. Wear OS usa `#000000` puro y acento `#F2600C` con tipografía de alto contraste.
- **Legibilidad y recortes:** Verificación visual directa de las 12 imágenes:
  - En `movil-01`, el título `TORSO FUERZA A`, las estadísticas en cabecera (`57min 5s`, `1,2 t`, `2/23`), la tabla RIR y la barra inferior de descanso `1:44` encajan sin truncamientos ni solapamientos.
  - En `movil-03`, `MuscleMap`, los porcentajes por grupo muscular, la insignia `Hipertrofia` y las `Fuentes (2)` aparecen íntegros sin líneas cortadas en el borde inferior.
  - En `wear-01`–`wear-05`, ningún botón ni etiqueta sale del área segura circular ni se superpone con la hora del sistema o el anillo de progreso.
- **Fidelidad funcional:** Todas las pantallas corresponden a código en `main`; no se incluyen funciones pendientes (sin Health Connect en texto de ficha ni mesociclos/suscripciones).

---

## 6. Recursos de Identidad y Marca Pendientes para [Adrián]

Los siguientes recursos quedan reservados exclusivamente para **[Adrián]** antes de subir la ficha a Google Play Console:

- [ ] **Icono oficial de la app (`512 × 512 px`, PNG 32-bit con alfa, sRGB, máx. 1024 KB):** versión definitiva de marca de WorkStation (cuadrado completo sin esquinas redondeadas preaplicadas).
- [ ] **Gráfico de funciones / Feature Graphic (`1024 × 500 px`, PNG/JPEG 24-bit sin alfa, máx. 1 MB):** banner promocional centrado para la cabecera de Google Play.
- [ ] **Firma de publicación (`workstation.jks`) y secretos CI:** keystore real de lanzamiento (distinto del keystore de prueba local usado en emuladores).
- [ ] **Datos personales de desarrollador en Play Console:** nombre público del desarrollador, correo de soporte, URL pública HTTPS de [PRIVACY.md](../../PRIVACY.md), web oficial y verificación DSA («No comerciante»).
- [ ] **Subida manual y publicación en pista cerrada:** cargar las capturas de `docs/tienda/` en los apartados *Teléfono* y *Wear OS* de Google Play Console (no automatizado).
