# Declaraciones de Seguridad de los Datos y Salud para Google Play

> **Documento normativo de privacidad, seguridad y cumplimiento regulatorio de Google Play Console**
>
> **Referencia:** Issue [#160](https://github.com/adriarroyo08/WorkStation/issues/160) actualizada en [#241](https://github.com/adriarroyo08/WorkStation/issues/241) (Parte de la épica [#125](https://github.com/adriarroyo08/WorkStation/issues/125): *Estabilidad y preparación de la beta*).
> **Ámbito:** Módulo móvil Android (`:phone`) y módulo de reloj Wear OS (`:wear`).
> **Estado:** Borrador técnico de ingeniería alineado con `main` (incluye [#163](https://github.com/adriarroyo08/WorkStation/issues/163) Health Connect, [#146](https://github.com/adriarroyo08/WorkStation/issues/146) borrado de cuenta y consentimiento explícito de salud); pendiente de validación legal, datos personales del titular y firma por **[Adrián]**.
> **Relación con otros documentos:** Complementa la auditoría de seguridad [#138](https://github.com/adriarroyo08/WorkStation/issues/138) ([docs/seguridad.md](seguridad.md)), la especificación de Health Connect ([docs/health-connect.md](health-connect.md)), la ficha de la tienda ([docs/ficha-play.md](ficha-play.md)) y la política de privacidad ([PRIVACY.md](../PRIVACY.md)).

> [!CAUTION]
> **Descargo de responsabilidad y naturaleza del documento:**  
> Este documento contiene especificaciones técnicas y un borrador preparatorio de respuestas para los cuestionarios de Google Play Console basado estrictamente en el código fuente y la arquitectura actual del repositorio. **No constituye asesoramiento legal, jurídico ni de cumplimiento normativo formal (RGPD / Google Play Developer Program Policies).** Ninguna declaración debe enviarse a Google Play Console ni publicarse sin la revisión, cumplimentación de los datos personales reservados y aprobación expresa de **[Adrián]**.

---

## 1. Inventario Trazable de Datos y Servicios del Repositorio

La arquitectura de WorkStation está diseñada con un enfoque prioritario en la soberanía de los datos del usuario y el funcionamiento sin conexión (*offline-first*). A continuación se inventaría cada categoría de datos tratada por el software, distinguiendo taxativamente entre **almacenamiento local**, **transferencia en tránsito** y **servicios de terceros**, con trazabilidad directa a los ficheros del repositorio.

```mermaid
flowchart TD
  subgraph Dispositivo_Usuario["Dispositivo del Usuario (Offline-First)"]
    IDB["IndexedDB (idb-keyval) en móvil/web\n(app/src/store.tsx, app/src/cloud.ts)"]
    WearPrefs["SharedPreferences (local_workout) en Wear OS\n(android/wear/src/main/java/com/workstation/app/Local.kt)"]
    SensorHR["Sensor Óptico de Pulso\n(android/wear/src/main/java/com/workstation/app/HeartRateService.kt)"]
    HealthConnect["Android Health Connect (optativo, solo escritura)\n(android/phone/.../HealthConnect.kt, HealthExport.kt)"]
  end

  subgraph Canal_Wear_OS["Comunicación Local Wear OS"]
    DataLayer["Wear OS Data Layer (Bluetooth / Wi-Fi)\n(PhoneLink.kt -> PhoneListenerService.kt)"]
  end

  subgraph Nube_Opcional["Servicios Externos (100 % Opcionales)"]
    Supabase["Supabase BaaS (TLS 1.3 / RLS + delete-account)\n(app/src/cloud.ts, shared/sync.ts, shared/health-consent.ts)"]
    GoogleAuth["Google Identity / Credential Manager\n(android/phone/src/main/java/com/workstation/app/GoogleSignIn.kt)"]
    CoachLLM["Proveedor IA Elegido por Usuario\n(shared/ai.ts, app/src/components/Coach.tsx)"]
    MCPClient["Clientes Externos MCP (Claude / Cursor)\n(shared/mcp-http.ts)"]
  end

  SensorHR --> DataLayer
  SensorHR --> WearPrefs
  WearPrefs -. "Al terminar entreno autónomo" .-> DataLayer
  DataLayer --> IDB
  IDB -. "Solo si el usuario activa Health Connect" .-> HealthConnect
  IDB -. "Solo con cuenta activa y HealthConsentGate aceptado" .-> Supabase
  GoogleAuth -. "Solo si elige Google" .-> Supabase
  IDB -. "Solo al pulsar Enviar en Coach" .-> CoachLLM
  Supabase -. "Solo con API key generada" .-> MCPClient
```

### 1.1. Cuenta, Autenticación y Borrado

- **Descripción y alcance:** Dirección de correo electrónico, contraseña (gestionada y almacenada exclusivamente en forma de hash seguro por Supabase Auth; nunca en claro), identificador único de usuario (`user_id` en formato UUID v4), tokens de sesión (access token JWT y refresh token), metadato de consentimiento explícito de salud (`health_consent`) y, en caso de acceso con Google, nombre y URL de avatar del perfil. El uso de cuenta es 100 % opcional: la app es plenamente funcional sin registrarse.
- **Trazabilidad en el repositorio:**
  - Lógica de cliente, estado de sesión y borrado: [app/src/cloud.ts](../app/src/cloud.ts) (`deleteAccount()`, `acceptHealthConsent()`, `signInWithGoogle()`).
  - Interfaz de cuenta, puerta de consentimiento y confirmación de borrado: [app/src/components/Account.tsx](../app/src/components/Account.tsx) (`AccountCard`, `EmailAuth`, `HealthConsentGate`, `DeleteAccountSheet`) y [app/src/components/AuthLanding.tsx](../app/src/components/AuthLanding.tsx).
  - Contrato compartido de borrado y consentimiento: [shared/account-deletion.ts](../shared/account-deletion.ts) y [shared/health-consent.ts](../shared/health-consent.ts).
  - Función de servidor para eliminación de cuenta: [supabase/functions/delete-account/handler.ts](../supabase/functions/delete-account/handler.ts) y [supabase/functions/delete-account/index.ts](../supabase/functions/delete-account/index.ts).
  - Tipos de datos sincronizados: [shared/types.ts](../shared/types.ts).
- **Almacenamiento local:** Clave de persistencia de sesión `ws-auth` gestionada por `@supabase/supabase-js` y claves en `IndexedDB` mediante `idb-keyval` (`cloud-config`, `cloud-pending`, `cloud-cursor:<uid>`, `cloud-init:<uid>`).
- **Transferencia / Tránsito:** Peticiones HTTPS cifradas bajo TLS 1.3 hacia los endpoints de autenticación y Edge Functions de Supabase (`/auth/v1`, `/functions/v1/delete-account`).
- **Terceros involucrados:** Supabase Inc. (proveedor de Backend-as-a-Service), Brevo (envío SMTP de correos de bienvenida, confirmación y recuperación de contraseña, según [PRIVACY.md](../PRIVACY.md)) y Google LLC (únicamente si el usuario elige autenticarse mediante Google OAuth / Credential Manager).

### 1.2. Entrenamientos y Planificación Deportiva

- **Descripción y alcance:** Identificador de sesión (`id`), nombre del entrenamiento, marca temporal de inicio (`startedAt`) y fin (`endedAt`), duración en segundos, notas personales del atleta, listado de ejercicios realizados, series planificadas y ejecutadas (peso en kilogramos, repeticiones efectivas, indicador de esfuerzo RIR o escala RPE, tipo de serie: normal, calentamiento, fallo o descendente, distancia o duración según corresponda).
- **Trazabilidad en el repositorio:**
  - Definiciones de modelo y contratos inmutables: [shared/types.ts](../shared/types.ts) (`Workout`, `WorkoutExercise`, `WorkoutSet`, `Routine`).
  - Almacén de datos y despachador de acciones: [app/src/store.tsx](../app/src/store.tsx).
  - Motor de cálculo de diferencias y sincronización: [shared/sync.ts](../shared/sync.ts).
  - Servicios nativos de fondo en smartphone: [android/phone/src/main/java/com/workstation/app/WorkoutService.kt](../android/phone/src/main/java/com/workstation/app/WorkoutService.kt) y [android/phone/src/main/java/com/workstation/app/PhoneListenerService.kt](../android/phone/src/main/java/com/workstation/app/PhoneListenerService.kt).
  - Modelo y almacenamiento autónomo en reloj: [android/wear/src/main/java/com/workstation/app/Local.kt](../android/wear/src/main/java/com/workstation/app/Local.kt) y [android/wear/src/main/java/com/workstation/app/PhoneLink.kt](../android/wear/src/main/java/com/workstation/app/PhoneLink.kt).
  - Exportación optativa a Health Connect: [shared/health-connect.ts](../shared/health-connect.ts), [android/phone/src/main/java/com/workstation/app/HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt) y [android/phone/src/main/java/com/workstation/app/HealthExport.kt](../android/phone/src/main/java/com/workstation/app/HealthExport.kt).
- **Almacenamiento local:** `IndexedDB` mediante `idb-keyval` (claves `data` y `active` en [app/src/store.tsx](../app/src/store.tsx)) en el smartphone Android y cliente web; `SharedPreferences` privadas (`"local_workout"`, claves `"session"` y `"pending"`) en el smartwatch Wear OS ([android/wear/src/main/java/com/workstation/app/Local.kt](../android/wear/src/main/java/com/workstation/app/Local.kt)). Si el usuario activa la exportación a Health Connect, la sesión pendiente se encola brevemente en `noBackupFilesDir/health-connect/<id>.json` hasta que `HealthExportWorker` completa la escritura local en Health Connect.
- **Transferencia / Tránsito:** Canal bidireccional local mediante *Wear OS Data Layer* (`Wearable.DataClient` / `MessageClient` por Bluetooth o Wi-Fi local); subida HTTPS (TLS 1.3) hacia Supabase (`/rest/v1/records` o llamada RPC `api_upsert`) únicamente si el usuario activa la sincronización voluntaria y cumple el consentimiento de salud cuando usa el proyecto común.
- **Terceros involucrados:** Ninguno en modo local desconectado. Supabase Inc. si la sincronización en la nube está activa. En Android, la app local de Health Connect en el dispositivo recibe la escritura únicamente si el usuario la activa y concede permiso explícito.

### 1.3. Medidas Corporales y Registro Físico

- **Descripción y alcance:** Fecha de registro, peso corporal en kilogramos y notas contextuales asociadas a la medición.
- **Fotos de progreso:** Las fotografías tomadas para comparar el estado físico se guardan **exclusivamente en el almacenamiento `IndexedDB` local del dispositivo**. En estricta conformidad con [PRIVACY.md](../PRIVACY.md), las fotos nunca se sincronizan, nunca se envían a Supabase ni se transmiten a ningún servidor externo.
- **Trazabilidad en el repositorio:**
  - Definición de tipos: [shared/types.ts](../shared/types.ts) (`Measurement`).
  - Interfaz de usuario: [app/src/components/Measurements.tsx](../app/src/components/Measurements.tsx).
  - Cálculo de métricas y tendencias: [shared/stats.ts](../shared/stats.ts).
  - Sincronización en la nube y consentimiento explícito (art. 9.2.a RGPD): [shared/sync.ts](../shared/sync.ts), [shared/health-consent.ts](../shared/health-consent.ts) y `HealthConsentGate` en [app/src/components/Account.tsx](../app/src/components/Account.tsx).
- **Almacenamiento local:** `IndexedDB` mediante `idb-keyval` ([app/src/store.tsx](../app/src/store.tsx)).
- **Transferencia / Tránsito:** HTTPS (TLS 1.3) hacia Supabase únicamente si la sincronización en la nube está habilitada y, en el proyecto común, tras registrar el consentimiento explícito en los metadatos de la cuenta (`health_consent`).
- **Terceros involucrados:** Ninguno en local; Supabase Inc. con sincronización activa.

### 1.4. Frecuencia Cardíaca (Pulso Biométrico)

- **Descripción y alcance:** Frecuencia cardíaca en pulsaciones por minuto (BPM) capturada en tiempo real durante la sesión de entrenamiento deportivo, pulso medio acumulado (`heartRateAvg` / `avg`), pulso máximo (`heartRateMax` / `max`), mínimo (`min`) y muestras temporales asociadas al entrenamiento (`samples` / `hr`). No se realiza análisis electrocardiográfico ni diagnóstico médico.
- **Trazabilidad en el repositorio:**
  - Declaración de permisos de hardware en Wear OS: [android/wear/src/main/AndroidManifest.xml](../android/wear/src/main/AndroidManifest.xml) (`android.permission.BODY_SENSORS`, `android.permission.health.READ_HEART_RATE`, `android.permission.FOREGROUND_SERVICE_HEALTH`).
  - Declaración de permiso de escritura en Health Connect (móvil): [android/phone/src/main/AndroidManifest.xml](../android/phone/src/main/AndroidManifest.xml) (`android.permission.health.WRITE_HEART_RATE`).
  - Servicio de lectura del sensor continuo en reloj: [android/wear/src/main/java/com/workstation/app/HeartRateService.kt](../android/wear/src/main/java/com/workstation/app/HeartRateService.kt).
  - Transmisión de muestras al teléfono: [android/wear/src/main/java/com/workstation/app/PhoneLink.kt](../android/wear/src/main/java/com/workstation/app/PhoneLink.kt) y [android/wear/src/main/java/com/workstation/app/Local.kt](../android/wear/src/main/java/com/workstation/app/Local.kt).
  - Recepción de pulso en el teléfono: [android/phone/src/main/java/com/workstation/app/PhoneListenerService.kt](../android/phone/src/main/java/com/workstation/app/PhoneListenerService.kt).
  - Integración en la sesión de entrenamiento y exportación optativa a Health Connect: [shared/types.ts](../shared/types.ts), [app/src/components/WorkoutLogger.tsx](../app/src/components/WorkoutLogger.tsx), [android/phone/src/main/java/com/workstation/app/HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt) y [android/phone/src/main/java/com/workstation/app/HealthExport.kt](../android/phone/src/main/java/com/workstation/app/HealthExport.kt).
  - Consentimiento explícito para sincronización en la nube común: [shared/health-consent.ts](../shared/health-consent.ts) y `HealthConsentGate` en [app/src/components/Account.tsx](../app/src/components/Account.tsx).
- **Almacenamiento local:** Lectura desde el sensor óptico del reloj -> persistencia en memoria y `SharedPreferences` (`"local_workout"`) del reloj ([android/wear/src/main/java/com/workstation/app/Local.kt](../android/wear/src/main/java/com/workstation/app/Local.kt)) -> transferido al teléfono e incrustado en el objeto JSON `Workout` en `IndexedDB` ([app/src/store.tsx](../app/src/store.tsx)). Si el usuario habilita Health Connect y concede `WRITE_HEART_RATE`, también se exportan las muestras reales como `HeartRateRecord` al sistema Health Connect del móvil.
- **Transferencia / Tránsito:** Transmisión local mediante *Wear OS Data Layer*; si el usuario tiene sincronización en la nube activa (y consentimiento aceptado en el proyecto común), el dato de pulso viaja integrado dentro del JSON del entrenamiento hacia Supabase vía HTTPS (TLS 1.3).
- **Terceros involucrados:** Ninguno por defecto. Supabase Inc. si la sincronización está activa.

### 1.5. Supabase (Backend como Servicio)

- **Descripción y alcance:** Base de datos relacional PostgreSQL con seguridad a nivel de fila (RLS), autenticación y Edge Functions. Aloja las colecciones `records` (entrenamientos, rutinas, carpetas, ejercicios personalizados, medidas y ajustes), hashes SHA-256 de API keys en `api_keys`, métricas de cuota en `api_key_usage`, registro `welcome_sent` y contadores de uso `records_usage`, todas ellas vinculadas a `auth.users` con `on delete cascade` (directamente o a través de `api_keys`).
- **Trazabilidad en el repositorio:**
  - Conexión de cliente, sincronización y borrado de cuenta: [app/src/cloud.ts](../app/src/cloud.ts).
  - Esquema y migraciones de seguridad: [supabase/migrations/](../supabase/migrations/) (`001_records.sql`, `002_api_keys.sql`, `005_welcome.sql`, `008_api_key_rate_limit.sql`, `010_records_limits.sql`).
  - Edge Function de borrado de cuenta: [supabase/functions/delete-account/handler.ts](../supabase/functions/delete-account/handler.ts).
  - Variables de entorno de compilación: [.github/workflows/pages.yml](../.github/workflows/pages.yml) y [.github/workflows/android.yml](../.github/workflows/android.yml) (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- **Almacenamiento local:** Caché de configuración, cola pendiente y cursores en `IndexedDB` (`cloud-config`, `cloud-pending`, `cloud-cursor:<uid>`, `cloud-init:<uid>`).
- **Transferencia / Tránsito:** HTTPS / WSS (TLS 1.3) directo entre cliente y Supabase.
- **Terceros involucrados:** Supabase Inc.

### 1.6. Credenciales del Protocolo MCP (Model Context Protocol)

- **Descripción y alcance:** Claves de API secretas (`ws_...`) creadas voluntariamente por el usuario para permitir que asistentes de inteligencia artificial de escritorio (como Claude Desktop o Cursor) consulten su historial de entrenamiento mediante el protocolo MCP, así como una clave delegada de escritura para la subida automática de entrenamientos desde el reloj.
- **Trazabilidad en el repositorio:**
  - Servidor HTTP JSON-RPC y validación de claves: [shared/mcp-http.ts](../shared/mcp-http.ts).
  - Gestión e interfaz de claves de usuario: [app/src/components/ApiKeys.tsx](../app/src/components/ApiKeys.tsx).
  - Adaptador de base de datos y control de límites de tasa: [shared/cloud-source.ts](../shared/cloud-source.ts), [docs/mcp-limites.md](mcp-limites.md) y [docs/auditoria-mcp-entrenador.md](auditoria-mcp-entrenador.md).
  - Esquema de claves en base de datos: [supabase/migrations/002_api_keys.sql](../supabase/migrations/002_api_keys.sql) y [supabase/migrations/014_api_key_revoke.sql](../supabase/migrations/014_api_key_revoke.sql).
- **Almacenamiento local:** La clave en texto claro se muestra una única vez al usuario al generarla; la app nativa almacena cifrada en `SharedPreferences` ([android/phone/src/main/java/com/workstation/app/DeviceCipher.kt](../android/phone/src/main/java/com/workstation/app/DeviceCipher.kt) y [android/phone/src/main/java/com/workstation/app/WatchWorkouts.kt](../android/phone/src/main/java/com/workstation/app/WatchWorkouts.kt)) la clave delegada de escritura para subir entrenos del reloj en segundo plano. En Supabase se almacena exclusivamente el hash SHA-256.
- **Transferencia / Tránsito:** Cabecera HTTP `Authorization: Bearer ws_...` cifrada bajo TLS 1.3.
- **Terceros involucrados:** Supabase Edge Functions (donde se ejecuta el servidor MCP).

### 1.7. Google Identity y Servicios de Play

- **Descripción y alcance:** Inicio de sesión único (*Single Sign-On*) mediante Google Credential Manager en Android. Se recibe un token de identidad criptográfico (ID Token) con el correo electrónico, nombre y foto de perfil para crear o vincular la sesión en Supabase.
- **Trazabilidad en el repositorio:**
  - Puente nativo en smartphone: [android/phone/src/main/java/com/workstation/app/GoogleSignIn.kt](../android/phone/src/main/java/com/workstation/app/GoogleSignIn.kt) y [android/phone/src/main/java/com/workstation/app/NativeBridge.kt](../android/phone/src/main/java/com/workstation/app/NativeBridge.kt).
  - Integración web: [app/src/native.ts](../app/src/native.ts) y [app/src/cloud.ts](../app/src/cloud.ts).
- **Almacenamiento local:** El token de Google es efímero en memoria y se descarta tras intercambiarlo por la sesión de Supabase.
- **Transferencia / Tránsito:** Comunicación interna IPC con Google Play Services y posterior envío del token a Supabase Auth por HTTPS.
- **Terceros involucrados:** Google LLC.

### 1.8. Proveedores del Módulo Coach IA

- **Descripción y alcance:** Asistente interactivo de entrenamiento que responde dudas y planifica rutinas. Si el usuario decide utilizarlo, debe introducir su propia clave de API personal (*Bring Your Own Key*). Al formular una consulta, se remite al proveedor elegido un extracto contextual del historial de entrenamientos (volumen de las últimas semanas, marcas 1RM estimadas, series por grupo muscular y biblioteca de ejercicios) junto con fragmentos de artículos científicos propios de WorkStation.
- **Trazabilidad en el repositorio:**
  - Definición de proveedores y cliente de chat: [shared/ai.ts](../shared/ai.ts).
  - Proveedores soportados: Google Gemini (`generativelanguage.googleapis.com`), Groq (`api.groq.com`), OpenRouter (`openrouter.ai`), Ollama local (`localhost:11434`, sin salida a internet) o endpoint compatible con OpenAI.
  - Componente de interfaz de Coach: [app/src/components/Coach.tsx](../app/src/components/Coach.tsx).
  - Extracción de métricas de entrenamiento para el prompt: [shared/stats.ts](../shared/stats.ts) (`trainingSummary`).
  - Inyección de contexto de artículos editoriales: [shared/article-search.ts](../shared/article-search.ts).
- **Almacenamiento local:** La clave de API del proveedor y la configuración se almacenan en `IndexedDB` mediante `idb-keyval` (clave `ai` en [app/src/store.tsx](../app/src/store.tsx)). El historial de mensajes se conserva en memoria durante la sesión.
- **Transferencia / Tránsito:** Peticiones HTTPS POST directas desde el dispositivo al proveedor seleccionado por el usuario.
- **Terceros involucrados:** El proveedor de IA específico configurado por el usuario (Google LLC, Groq Inc., OpenRouter o ninguno si se utiliza un modelo local con Ollama).

### 1.9. Proveedores de Medios y Servicios Complementarios

- **ExerciseDB (RapidAPI):** Descarga de animaciones GIF de ejercicios si el usuario proporciona su clave personal de RapidAPI ([shared/exercisedb.ts](../shared/exercisedb.ts)). No se transmiten datos de entrenamiento.
- **wger (wger.de):** Descarga de fotos de algunos ejercicios del catálogo, con licencia CC BY-SA o CC0. El servidor ve la petición web estándar. El resto de imágenes van dentro de la app.
- **Lector de noticias biomédicas:** Descarga periódica de feeds RSS/Atom abiertos de investigación deportiva ([shared/news.ts](../shared/news.ts)). No se envía información personal ni de actividad física.
- **Alojamiento web:** La aplicación PWA se aloja estáticamente en GitHub Pages (`adriarroyo08.github.io`).

### 1.10. Consentimiento Explícito de Salud y Exportación a Health Connect

- **Descripción y alcance:**
  - **Consentimiento de sincronización en nube común (`art. 9.2.a RGPD`):** Antes de subir medidas corporales o pulso al proyecto común de Supabase, el usuario debe aceptar de forma explícita y sin casilla premarcada el texto vigente de [shared/health-consent.ts](../shared/health-consent.ts).
  - **Exportación optativa a Android Health Connect:** Solo si el usuario activa el interruptor en *Ajustes → Health Connect* ([app/src/components/HealthConnectSettings.tsx](../app/src/components/HealthConnectSettings.tsx)) y concede permisos en el diálogo del sistema, las sesiones terminadas en el móvil se escriben localmente en Health Connect (nunca se leen datos desde Health Connect ni pasan por servidores de WorkStation).
- **Trazabilidad en el repositorio:**
  - Consentimiento: [shared/health-consent.ts](../shared/health-consent.ts) (`HEALTH_CONSENT_VERSION`, `HEALTH_CONSENT_TEXT`, `healthConsentStep`, `pendingHealthConsent`), `HealthConsentCheck` y `HealthConsentGate` en [app/src/components/Account.tsx](../app/src/components/Account.tsx), y flujo en [app/src/cloud.ts](../app/src/cloud.ts).
  - Health Connect: [android/phone/src/main/AndroidManifest.xml](../android/phone/src/main/AndroidManifest.xml), [android/phone/src/main/java/com/workstation/app/HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt), [android/phone/src/main/java/com/workstation/app/HealthExport.kt](../android/phone/src/main/java/com/workstation/app/HealthExport.kt), [android/phone/src/main/java/com/workstation/app/HealthRationaleActivity.kt](../android/phone/src/main/java/com/workstation/app/HealthRationaleActivity.kt), [shared/health-connect.ts](../shared/health-connect.ts) y [docs/health-connect.md](health-connect.md).
- **Almacenamiento local:** En el móvil, la preferencia y cola de exportación a Health Connect residen en `SharedPreferences` privadas y `noBackupFilesDir/health-connect/<id>.json` mientras dura la escritura (`HealthConnect.kt`). El consentimiento de nube se guarda en `user_metadata` de Supabase (`health_consent`) y temporalmente en memoria/almacenamiento de sesión antes del retorno de OAuth.
- **Transferencia / Tránsito:** La exportación a Health Connect es estrictamente local entre procesos Android del dispositivo; el registro del consentimiento hacia Supabase viaja bajo HTTPS (TLS 1.3).
- **Terceros involucrados:** Plataforma Android Health Connect en el dispositivo del usuario (cuando la activa); Supabase Inc. para almacenar `health_consent` en la cuenta.

---

## 2. Borrador de Respuestas para la Sección de Seguridad de los Datos (Data Safety)

Borrador estructurado para cumplimentar el cuestionario de **Seguridad de los datos** en Google Play Console (*App content > Data safety*), fundamentado en la documentación oficial de Google Play ([Google Play Help: answer/10787469](https://support.google.com/googleplay/android-developer/answer/10787469), consultada el 14 de diciembre de 2026).

### 2.1. Preguntas Iniciales Generales

| Pregunta en Play Console | Respuesta propuesta | Justificación técnica |
| :--- | :---: | :--- |
| **¿Tu aplicación recopila o comparte alguno de los tipos de datos de usuario requeridos?** | **Sí** | Aunque la app es *offline-first* y no requiere registro para funcionar localmente, la activación voluntaria de la sincronización en la nube (previo consentimiento explícito cuando aplica) o del módulo Coach transmite datos fuera del terminal. |
| **¿Todos los datos recopilados por la app se cifran en tránsito?** | **Sí** | Todas las comunicaciones de red hacia Supabase, Google y proveedores de IA emplean protocolos seguros HTTPS / WSS con TLS 1.3. La comunicación local Wear OS se realiza mediante *Wear OS Data Layer* de Google Play Services. |
| **¿Proporcionas a los usuarios un método para solicitar que se eliminen sus datos?** | **Sí** | Los datos locales se eliminan desde *Perfil → Ajustes → Datos → Borrar todos los datos* ([Settings.tsx](../app/src/components/Settings.tsx)). El borrado completo de cuenta y datos en la nube dentro de la app ya está implementado en `DeleteAccountSheet`, `cloud.deleteAccount()` y [supabase/functions/delete-account/handler.ts](../supabase/functions/delete-account/handler.ts) ([#146](https://github.com/adriarroyo08/WorkStation/issues/146)); queda pendiente que **[Adrián]** publique el enlace web externo exigido por Play Console. |

### 2.2. Desglose Detallado por Tipo de Datos

#### Categoría A: Información Personal

1. **Dirección de correo electrónico (*Email address*)**
   - **¿Se recopila?** Sí (Opcional; únicamente si el usuario decide crear una cuenta de sincronización en Supabase o iniciar sesión con Google).
   - **¿Se comparte?** No (no se comparte con terceros comerciales ni publicitarios; solo lo procesa el backend Supabase para la gestión de acceso y Brevo para correos transaccionales de la cuenta).
   - **Procesamiento efímero:** No (se almacena en el registro de autenticación mientras la cuenta exista).
   - **¿Es obligatorio para usar la app?** No (opcional; el usuario puede entrenar sin cuenta).
   - **Fines de recopilación:**
     - *Funcionalidad de la aplicación (App functionality)*: Autenticación, recuperación de contraseña y enlace de datos.
     - *Gestión de la cuenta (Account management)*: Identificación del titular de la cuenta.

2. **Nombre (*Name*)**
   - **¿Se recopila?** Sí (Opcional; obtenido automáticamente solo si el usuario inicia sesión mediante Google OAuth).
   - **¿Se comparte?** No.
   - **¿Es obligatorio?** No.
   - **Fines:** *Funcionalidad de la aplicación* (mostrar el nombre en la cabecera del perfil).

3. **Identificadores de usuario (*User IDs*)**
   - **¿Se recopila?** Sí (UUID interno generado por Supabase Auth al registrarse).
   - **¿Se comparte?** No.
   - **¿Es obligatorio?** No (solo existe si se activa la cuenta).
   - **Fines:** *Funcionalidad de la aplicación* y *Gestión de la cuenta*.

#### Categoría B: Salud y Actividad Física

1. **Información sobre actividad física (*Fitness info*)**
   - **Datos incluidos:** Historial de entrenamientos de gimnasio, series, ejercicios, repeticiones, peso levantado en kilogramos, tiempo de descanso y volumen de carga.
   - **¿Se recopila?** Sí (se transfiere a la nube únicamente si el usuario activa la sincronización en Supabase o realiza una consulta al Coach IA).
   - **¿Se comparte?** No (nunca se comparte con intermediarios publicitarios, aseguradoras ni redes de análisis).
   - **Procesamiento efímero:** No (se guarda en la base de datos del usuario).
   - **¿Es obligatorio?** No (en modo puramente local sin sincronización, el dato reside exclusivamente en `IndexedDB` del dispositivo o en `SharedPreferences` del reloj y no constituye recopilación remota bajo las directrices de Play Console).
   - **Fines:** *Funcionalidad de la aplicación* (registro deportivo, progresión de fuerza y cálculo de estadísticas).

2. **Otras mediciones de salud o estado físico (*Other health or fitness data*)**
   - **Datos incluidos:** Frecuencia cardíaca en pulsaciones por minuto (BPM) registrada mediante el smartwatch Wear OS, y peso corporal anotado en medidas.
   - **¿Se recopila?** Sí (transferido a Supabase solo si la sincronización está activa y con consentimiento explícito `HealthConsentGate` en el proyecto común; de lo contrario reside localmente en `IndexedDB` en móvil/web y en `SharedPreferences` en Wear OS, además de la escritura local optativa en Android Health Connect sin pasar por servidores de WorkStation).
   - **¿Se comparte?** No.
   - **¿Es obligatorio?** No (el uso del reloj, el registro de peso y la exportación a Health Connect son opcionales).
   - **Fines:** *Funcionalidad de la aplicación* (seguimiento del esfuerzo cardiovascular durante el entrenamiento y cálculo de ratios de fuerza relativa).

#### Categoría C: Rendimiento de la Aplicación y Diagnósticos

1. **Registros de fallos y diagnósticos (*Crash logs / Diagnostics*)**
   - **¿Se recopila activamente por código de la app?** **No**.
   - **Aclaración técnica:** WorkStation **no** integra SDKs de analítica de terceros (no incluye Firebase Crashlytics, Sentry, Mixpanel ni herramientas similares). Google Play Console recopila métricas operativas anónimas del sistema operativo Android (Android Vitals: tasas de ANR y cierres inesperados), las cuales están exentas de declaración como recopilación activa según las directrices de Google Play siempre que la app no use un SDK propio.

#### Categoría D: Datos Expresamente NO Recopilados

En el formulario de Play Console se marcarán explícitamente como **No recopilados** (*Not collected*) los siguientes tipos de datos:
- **Ubicación (*Location*):** Ni precisa ni aproximada (la app no solicita permisos de GPS).
- **Información financiera (*Financial info*):** Sin números de tarjeta, cuentas bancarias ni compras dentro de la app (la app es 100 % gratuita).
- **Fotos y vídeos (*Photos and videos*):** No recopilados remotamente. Como se especifica en [PRIVACY.md](../PRIVACY.md), las fotos de progreso son locales estrictas en `IndexedDB` y no salen del dispositivo.
- **Archivos y documentos (*Files and docs*):** No recopilados fuera de las copias de seguridad JSON/CSV generadas y guardadas por el propio usuario en su almacenamiento local.
- **Audio, mensajes, contactos, calendario y navegación web:** No se accede a ellos ni se recopilan.

---

## 3. Borrador de la Declaración de Aplicaciones de Salud (Health Apps Declaration)

Conforme a la política de **Contenido y servicios de salud** de Google Play ([Google Play Help: answer/16679511](https://support.google.com/googleplay/android-developer/answer/16679511), donde redirige `answer/12261419`, y [Google Play Help: answer/14738291](https://support.google.com/googleplay/android-developer/answer/14738291), consultadas el 14 de diciembre de 2026), todas las aplicaciones publicadas (incluidas pistas de prueba cerrada, abierta y producción) deben cumplimentar la declaración de salud en *Google Play Console > Monitor and improve > Policy and programs > App content > Health apps*.

### 3.1. Respuestas del Formulario

| Campo del formulario | Opción a marcar | Justificación técnica y normativa |
| :--- | :--- | :--- |
| **¿Tu aplicación ofrece funciones de salud o accede a datos de salud?** | **Sí** | La aplicación lee la frecuencia cardíaca mediante sensores ópticos en Wear OS, registra el peso corporal y entrenamientos deportivos, y exporta de forma optativa sesiones de entrenamiento y pulso a Android Health Connect. |
| **Categorías de salud aplicables** | **Actividad y estado físico (*Activity and fitness*)** | La app está concebida exclusivamente para el entrenamiento de fuerza, registro de sesiones deportivas, frecuencia cardíaca asociada al esfuerzo y seguimiento de peso corporal. |
| **Subcategoría / funciones específicas** | **Seguimiento de entrenamientos y ejercicio (*Workout and exercise tracking*)** | Registro de rutinas, series de musculación, tiempos de descanso, pulsaciones asociadas al esfuerzo deportivo y exportación voluntaria de sesiones terminadas a Health Connect. |
| **Categorías médicas o clínicas** | **Ninguna seleccionada** | La app no ofrece diagnóstico, dosificación farmacológica, triaje clínico ni monitorización de patologías médicas. |

### 3.2. Justificación de Permisos de Salud y Biométricos (Móvil y Wear OS)

Según [Google Play Help: answer/12991134](https://support.google.com/googleplay/android-developer/answer/12991134) (consultada el 14 de diciembre de 2026), la política de permisos de salud de Android cubre tanto los permisos de **Health Connect** como los de **sensores corporales**, incluidos los módulos **Wear OS**. Todos los permisos presentes en ambos manifiestos deben justificarse de forma específica:

#### Módulo Smartphone (`:phone` — [android/phone/src/main/AndroidManifest.xml](../android/phone/src/main/AndroidManifest.xml))

1. **`android.permission.health.WRITE_EXERCISE`:**
   - *Finalidad:* Exportar de forma optativa (activada manualmente en *Ajustes → Health Connect*) cada sesión de entrenamiento de fuerza completada en el móvil como `ExerciseSessionRecord` (`EXERCISE_TYPE_STRENGTH_TRAINING`) con título e instantes reales de inicio y fin ([HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt), [HealthExport.kt](../android/phone/src/main/java/com/workstation/app/HealthExport.kt)).
   - *Principio de minimización:* La app **no solicita ningún permiso de lectura** en Health Connect ni escribe calorías ni distancias inventadas.
2. **`android.permission.health.WRITE_HEART_RATE`:**
   - *Finalidad:* Escribir como `HeartRateRecord` las muestras reales de pulso por minuto capturadas durante el entrenamiento (p. ej. desde el reloj Wear OS), únicamente si el usuario concede este segundo permiso opcional; sin él, la sesión se exporta igualmente sin pulso.
3. **Justificación de privacidad in-app (`HealthRationaleActivity` y `ViewPermissionUsageActivity`):**
   - El manifiesto declara `HealthRationaleActivity` (`androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` para Android 13 e inferiores) y el alias `ViewPermissionUsageActivity` (`android.intent.action.VIEW_PERMISSION_USAGE` + categoría `HEALTH_PERMISSIONS` para Android 14+), que abren directamente [PRIVACY.md](../PRIVACY.md) (`https://github.com/adriarroyo08/WorkStation/blob/main/PRIVACY.md`) desde la pantalla de permisos de Health Connect ([HealthRationaleActivity.kt](../android/phone/src/main/java/com/workstation/app/HealthRationaleActivity.kt)).

#### Módulo Reloj (`:wear` — [android/wear/src/main/AndroidManifest.xml](../android/wear/src/main/AndroidManifest.xml))

1. **`android.permission.BODY_SENSORS` (hasta API 35):**
   - *Finalidad:* Acceder al sensor óptico de fotopletismografía (PPG) del reloj para leer el pulso en tiempo real durante la sesión de ejercicio mediante `Sensor.TYPE_HEART_RATE` ([HeartRateService.kt](../android/wear/src/main/java/com/workstation/app/HeartRateService.kt)).
   - *Restricción de uso:* Se activa únicamente durante un entrenamiento iniciado y se desactiva de forma inmediata al finalizar o descartar la sesión.
2. **`android.permission.health.READ_HEART_RATE` (Wear OS 6 / API 36+):**
   - *Finalidad:* Permiso granular de Android 16+ equivalente para acotar la lectura del sensor de frecuencia cardíaca durante el entrenamiento sin otorgar acceso a otros sensores corporales.
3. **`android.permission.FOREGROUND_SERVICE_HEALTH`:**
   - *Finalidad:* Ejecutar [HeartRateService.kt](../android/wear/src/main/java/com/workstation/app/HeartRateService.kt) como servicio en primer plano asociado a una notificación visible continua en el reloj, permitiendo mantener la lectura del pulso y la vibración al terminar el descanso cuando la pantalla pasa a modo ambiente.

### 3.3. Descargo de Responsabilidad Médica Obligatorio (*Medical Disclaimer*)

Para cumplir con las directrices de Google Play para aplicaciones de salud y bienestar, la descripción en Play Store y la pantalla de ajustes de la aplicación deben incorporar el siguiente descargo normativo:

> **Aviso médico:**  
> WorkStation es una herramienta deportiva orientada al registro personal de entrenamientos de fuerza y mejora de la condición física general. WorkStation **no es un dispositivo médico ni un software clínico**, y sus mediciones (incluidas la frecuencia cardíaca y la estimación de carga) se proporcionan con fines exclusivamente informativos y deportivos. La aplicación no debe emplearse para el diagnóstico, prevención, seguimiento, tratamiento ni alivio de enfermedades o alteraciones cardiovasculares. Consulte siempre con un profesional sanitario antes de comenzar cualquier plan de ejercicio físico intenso.

---

## 4. Integración Actual con Android Health Connect (#163) y Declaración en Play Console

La exportación voluntaria hacia **Android Health Connect** ya está implementada e integrada en `main` (issue [#163](https://github.com/adriarroyo08/WorkStation/issues/163), especificación técnica en [docs/health-connect.md](health-connect.md)), basada en la guía oficial de publicación de Google ([Android Developers: Publish your health app on Google Play](https://developer.android.com/health-and-fitness/health-connect/publish) y [Google Play Help: answer/12991134](https://support.google.com/googleplay/android-developer/answer/12991134), consultadas el 14 de diciembre de 2026):

```mermaid
flowchart LR
  subgraph Reloj["Wear OS (:wear)"]
    WearSensor["Sensor PPG\n(BODY_SENSORS / READ_HEART_RATE)"] --> WearLocal["SharedPreferences\n(Local.kt: local_workout)"]
    WearSensor --> DataLayerSync["Wear OS Data Layer\n(Bluetooth / Wi-Fi local)"]
    WearLocal -. "Entreno autónomo" .-> DataLayerSync
  end

  subgraph Movil["Smartphone Android (:phone)"]
    DataLayerSync --> AppLocal["IndexedDB (idb-keyval)\n(app/src/store.tsx)"]
    AppLocal -->|"Solo al terminar en móvil si está activado"| ColaHC["Cola privada + HealthExportWorker\n(HealthConnect.kt, HealthExport.kt)"]
    ColaHC -->|"WRITE_EXERCISE + WRITE_HEART_RATE\n(solo escritura, sin lectura)"| HealthConnect["Android Health Connect\n(ExerciseSessionRecord / HeartRateRecord)"]
  end

  subgraph Nube["Supabase (Opcional)"]
    AppLocal -. "Solo con cuenta y HealthConsentGate aceptado" .-> Supabase["Supabase BaaS (TLS 1.3)"]
  end
```

1. **Estado implementado en el repositorio (`#163`):**
   - [android/phone/src/main/AndroidManifest.xml](../android/phone/src/main/AndroidManifest.xml) declara explícitamente `android.permission.health.WRITE_EXERCISE` y `android.permission.health.WRITE_HEART_RATE`, el bloque `<queries>` de `com.google.android.apps.healthdata`, y los puntos de entrada de política de privacidad `HealthRationaleActivity` y `ViewPermissionUsageActivity`.
   - El puente nativo ([NativeBridge.kt](../android/phone/src/main/java/com/workstation/app/NativeBridge.kt), [app/src/native.ts](../app/src/native.ts)), la interfaz en *Ajustes* ([app/src/components/HealthConnectSettings.tsx](../app/src/components/HealthConnectSettings.tsx)) y los componentes Android ([HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt), [HealthExport.kt](../android/phone/src/main/java/com/workstation/app/HealthExport.kt)) escriben sesiones de entrenamiento de fuerza (`ExerciseSessionRecord`) y pulso real por minuto (`HeartRateRecord`) con deduplicación por `clientRecordId`.
   - **Alcance estricto:** La app nunca lee datos de Health Connect, no escribe calorías ni distancias estimadas, no exporta entrenamientos realizados de forma autónoma en el reloj y no envía datos de Health Connect a servidores de WorkStation.

2. **Instrucción obligatoria para Google Play Console (sí debe declararse antes de publicar):**
   - **En Google Play Console sí debe declararse el acceso de escritura a Health Connect antes de publicar** o enviar cualquier versión del binario `:phone` a revisión (pistas de prueba cerrada, abierta o producción), tal como exige [docs/health-connect.md](health-connect.md) y la documentación oficial ([Publish your health app on Google Play](https://developer.android.com/health-and-fitness/health-connect/publish), consultada el 14 de diciembre de 2026).
   - Al rellenar el formulario *Health apps* en *App content*, hay que marcar **Activity and fitness** y justificar exclusivamente los dos permisos de escritura presentes en el manifiesto (`WRITE_EXERCISE` y `WRITE_HEART_RATE`), explicando cómo benefician directamente al usuario (exportar de forma optativa sus entrenamientos de fuerza y pulso registrado en WorkStation a Health Connect).
   - **Coherencia exigida por revisión:** La URL de política de privacidad publicada en la ficha de Google Play Store debe coincidir con la URL que abre `HealthRationaleActivity` / `ViewPermissionUsageActivity` (`PRIVACY.md`), y la declaración de Health Connect debe ser coherente con la sección *Data safety* y el manifiesto compilado del APK/AAB.

---

## 5. Retención, Eliminación, Consentimiento y Tareas Pendientes del Responsable

### 5.1. Políticas de Retención y Supresión de Datos

| Ámbito | Periodo de retención | Procedimiento de eliminación | Estado en el repositorio |
| :--- | :--- | :--- | :--- |
| **Almacenamiento Local (Móvil y Web)** | Indefinido mientras el usuario conserve los datos de la app o el navegador. | *Perfil → Ajustes → Datos → Borrar todos los datos*. Guarda una copia automática previa en el propio dispositivo y sustituye los datos en `IndexedDB` (`idb-keyval`). También puede desinstalarse la app o limpiarse el almacenamiento del sitio. | **Completamente operativo e implementado** en [app/src/components/Settings.tsx](../app/src/components/Settings.tsx) y [app/src/store.tsx](../app/src/store.tsx). |
| **Almacenamiento Local (Reloj Wear OS)** | El entreno terminado (`/workstation/workout/<id>`) y su resumen pendiente se borran del reloj cuando el móvil confirma su recepción. | Acuse de recibo automático ([WatchWorkouts.kt](../android/phone/src/main/java/com/workstation/app/WatchWorkouts.kt)) y limpieza en `SharedPreferences` `"local_workout"` ([Local.kt](../android/wear/src/main/java/com/workstation/app/Local.kt)), o al desinstalar la app del reloj. | **Completamente operativo e implementado** en [android/wear/src/main/java/com/workstation/app/Local.kt](../android/wear/src/main/java/com/workstation/app/Local.kt). |
| **Health Connect (Android, optativo)** | Según la configuración de retención del usuario en Android Health Connect. La cola en `noBackupFilesDir/health-connect/` se borra al finalizar la escritura o al desactivar la opción. | Desactivar la exportación borra la cola pendiente ([HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt)); los registros ya exportados se gestionan y eliminan desde la app de Health Connect (no se borran al eliminar la cuenta en la nube). | **Completamente operativo e implementado** en [HealthConnect.kt](../android/phone/src/main/java/com/workstation/app/HealthConnect.kt) y [PRIVACY.md](../PRIVACY.md). |
| **Almacenamiento en Nube (Supabase)** | Mientras la cuenta de usuario esté activa. Tras borrar la cuenta, las copias de seguridad del proveedor pueden retener los datos hasta 30 días ([PRIVACY.md](../PRIVACY.md)). | *Perfil → Borrar cuenta* (o desde `HealthConsentGate`) abre `DeleteAccountSheet` con confirmación escrita (`BORRAR`), llama a `cloud.deleteAccount()` y ejecuta [supabase/functions/delete-account/handler.ts](../supabase/functions/delete-account/handler.ts) (`DELETE /auth/v1/admin/users/{id}`), eliminando en cascada (`on delete cascade`) `records`, `api_keys`, `api_key_usage`, `welcome_sent` y `records_usage`. | **Implementado en app y backend (`#146`)**; pendiente que **[Adrián]** publique la URL web externa de borrado. |

### 5.2. Trazabilidad del Consentimiento Explícito de Salud (RGPD art. 9.2.a)

De acuerdo con [PRIVACY.md](../PRIVACY.md) y [shared/health-consent.ts](../shared/health-consent.ts), el tratamiento en el proyecto común de Supabase de las medidas corporales y del pulso se apoya en el consentimiento explícito del usuario:

1. **Ámbito de exigencia:** Solo se solicita cuando la app usa el proyecto común de Supabase (`cloud.builtIn()`). Sin cuenta o con un proyecto propio configurado por el usuario, el dato no pasa por el proyecto administrado por WorkStation y no se pide este consentimiento (`healthConsentStep()` devuelve `'allow'`).
2. **Registro sin premarcar (`HealthConsentCheck`):** En [app/src/components/Account.tsx](../app/src/components/Account.tsx), tanto al registrarse por email como antes de continuar con Google, la casilla aparece sin premarcar junto al enlace directo a `PRIVACY_URL` y guarda `{ version: HEALTH_CONSENT_VERSION, accepted_at }` bajo la clave `health_consent` en los metadatos del usuario (`user_metadata`).
3. **Bloqueo para cuentas sin aceptación vigente (`HealthConsentGate`):** Si una cuenta inicia sesión en el proyecto común sin `health_consent` válido para la versión vigente (`2026-11-09`), `HealthConsentGate` en [app/src/components/Account.tsx](../app/src/components/Account.tsx) bloquea la aplicación en un diálogo modal (`role="dialog"`, `aria-modal="true"`) impidiendo la sincronización en la nube y la creación de la clave delegada de subida del reloj hasta que el usuario acepte, cierre sesión o pulse *Borrar cuenta* (abriendo `DeleteAccountSheet`).

### 5.3. Requisito de Google Play para Eliminación de Cuentas (URL Externa)

De conformidad con la política oficial de Google Play sobre eliminación de cuentas ([Google Play Help: answer/13327111](https://support.google.com/googleplay/android-developer/answer/13327111), consultada el 14 de diciembre de 2026), toda app que permita crear cuentas debe proporcionar:

1. **Mecanismo dentro de la aplicación (ya implementado en `#146`):** Disponible en *Perfil → Borrar cuenta* y dentro de `HealthConsentGate` mediante `DeleteAccountSheet` ([app/src/components/Account.tsx](../app/src/components/Account.tsx)), `cloud.deleteAccount()` ([app/src/cloud.ts](../app/src/cloud.ts)), [shared/account-deletion.ts](../shared/account-deletion.ts) y [supabase/functions/delete-account/handler.ts](../supabase/functions/delete-account/handler.ts).
2. **Un enlace web público accesible fuera de la app (pendiente):** Un recurso web donde cualquier usuario pueda solicitar la supresión completa de su cuenta y registros sin necesidad de reinstalar la aplicación en su terminal.

> [!IMPORTANT]
> **[Adrián] Tarea pendiente de publicación web:**  
> Aunque el borrado dentro de la app (`#146`) ya está operativo, **[Adrián]** debe designar y publicar la URL pública canónica para solicitar la eliminación de cuentas fuera de la app (por ejemplo, una página alojada en GitHub Pages bajo `https://adriarroyo08.github.io/WorkStation/borrar-cuenta.html` o un formulario de solicitud directo) e introducirla en la sección *Seguridad de los datos > Eliminación de datos* de Google Play Console.

### 5.4. Cuadro de Identidad del Responsable y Acciones Reservadas

Para preservar la integridad de la documentación y evitar dar por cerrados datos jurídicos no validados formalmente, se señalan explícitamente mediante **[Adrián]** todos los campos y aprobaciones que requieren asignación y revisión personal (aunque [PRIVACY.md](../PRIVACY.md) contiene un borrador inicial):

| Concepto legal / regulatorio | Valor actual / Estado | Acción requerida por Adrián |
| :--- | :--- | :--- |
| **Identidad del titular responsable del tratamiento** | **[Adrián]** (Pendiente de formalización legal; `PRIVACY.md` figura en borrador) | Aportar y validar nombre completo, documento de identidad (NIF/DNI) y domicilio legal de contacto para la política de privacidad formal. |
| **Buzón oficial de privacidad y ejercicio de derechos** | **[Adrián]** (Pendiente de validación; `PRIVACY.md` incluye borrador) | Confirmar o definir la dirección de correo electrónico oficial para atender solicitudes de acceso, rectificación y supresión (RGPD). |
| **URL web externa de borrado de cuenta** | **[Adrián]** (Pendiente; flujo in-app `#146` ya implementado) | Publicar la página/formulario externo accesible sin instalar la app y configurarla en Play Console. |
| **URL definitiva de la Política de Privacidad** | `https://github.com/adriarroyo08/WorkStation/blob/main/PRIVACY.md` (Borrador técnico enlazado en app) | Validar la versión definitiva y comprobar que la URL introducida en Google Play Store coincide exactamente con la abierta por `HealthRationaleActivity` y `HealthConsentCheck`. |
| **Validación legal de `PRIVACY.md` y este documento** | **[Adrián]** (Pendiente de revisión jurídica) | Revisar y aprobar formalmente `PRIVACY.md` y el presente borrador antes de publicar en Google Play. |
| **Cumplimentación en Play Console** | **[Adrián]** (No completado) | Trasladar las respuestas de *Data safety*, *Health apps* (incluyendo los permisos de escritura de Health Connect `WRITE_EXERCISE` y `WRITE_HEART_RATE`) y los enlaces legales a Play Console. |

---

## 6. Fuentes Oficiales y Normativas

Todas las declaraciones y respuestas estructuradas en este documento se han fundamentado en la documentación oficial para desarrolladores emitida por Google Play y Android (verificada con acceso HTTP 200 el 14 de diciembre de 2026):

| Fuente oficial | Organismo / Plataforma | URL canónica de referencia | Fecha de consulta |
| :--- | :--- | :--- | :--- |
| **Proporcionar información para la sección Seguridad de los datos de Google Play** (*Provide information for Google Play's Data safety section*) | Google Play Console Help | `https://support.google.com/googleplay/android-developer/answer/10787469` | 14 de diciembre de 2026 |
| **Política sobre Contenido y servicios de salud** (*Health Content and Services*; sustituye por redirección a `answer/12261419`) | Google Play Console Help | `https://support.google.com/googleplay/android-developer/answer/16679511` | 14 de diciembre de 2026 |
| **Formulario de declaración de Aplicaciones de salud** (*Provide information for the Health apps declaration form*) | Google Play Console Help | `https://support.google.com/googleplay/android-developer/answer/14738291` | 14 de diciembre de 2026 |
| **Permisos de salud de Android: guía y preguntas frecuentes** (*Android Health Permissions: Guidance and FAQs*) | Google Play Console Help | `https://support.google.com/googleplay/android-developer/answer/12991134` | 14 de diciembre de 2026 |
| **Publicar tu aplicación de salud en Google Play (declaración de tipos de datos de Health Connect)** (*Publish your health app on Google Play*) | Android Developers | `https://developer.android.com/health-and-fitness/health-connect/publish` | 14 de diciembre de 2026 |
| **Requisitos de eliminación de cuentas de aplicaciones de Google Play** (*Understanding Google Play’s app account deletion requirements*) | Google Play Console Help | `https://support.google.com/googleplay/android-developer/answer/13327111` | 14 de diciembre de 2026 |
| **Política de datos del usuario de Google Play** (*User Data*) | Google Play Console Help | `https://support.google.com/googleplay/android-developer/answer/10144311` | 14 de diciembre de 2026 |
| **Documentación para desarrolladores de Android Health Connect** (*Health Connect*) | Android Developers | `https://developer.android.com/health-and-fitness/health-connect` | 14 de diciembre de 2026 |
| **Directrices de calidad de aplicaciones para Wear OS** (*Wear OS app quality*) | Android Developers | `https://developer.android.com/docs/quality-guidelines/wear-app-quality` | 14 de diciembre de 2026 |
