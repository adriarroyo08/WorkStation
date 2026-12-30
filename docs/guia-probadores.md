# Guía para probadores de la beta de WorkStation

Gracias por probar **WorkStation**, una app para llevar tus entrenamientos de fuerza en el móvil (y, si tienes reloj, en Wear OS).

- **La beta es gratuita:** no hay pagos, ni suscripciones, ni anuncios.
- **No da consejo médico:** WorkStation es una herramienta deportiva con fines informativos. No es un dispositivo médico ni sustituye el criterio de un profesional sanitario.

## 1. Qué es la beta y por qué te pedimos 14 días

Antes de poder publicar la app en abierto en Google Play, Google exige a las cuentas personales nuevas pasar una **prueba cerrada** con al menos **12 probadores** que sigan apuntados de forma continua durante **14 días consecutivos**. Si alguien sale antes y bajamos de 12, la cuenta vuelve a empezar.

Por eso te pedimos que, si puedes, sigas apuntado **al menos 14 días** (mejor 16, por margen) e instales la app desde Google Play (no desde un archivo suelto).

- Requisitos oficiales de Google Play: [Requisitos de pruebas de aplicaciones para las nuevas cuentas personales de desarrollador](https://support.google.com/googleplay/android-developer/answer/14151465?hl=es) *(consultado el 28 de diciembre de 2026)*.

## 2. Cómo instalarla

- **Enlace de alta a la beta cerrada:** **[Pendiente de Adrián]**
- **Correo de contacto de la beta:** **[Pendiente de Adrián]**

### En el móvil (Android)

1. Abre el enlace de alta con la misma cuenta de Google que usas en Play Store y acepta participar.
2. Instala **WorkStation** desde **Google Play Store**.
3. Al entrar, puedes usarla sin cuenta (todo se guarda en tu móvil) o entrar desde **Perfil** con **Continuar con Google** o **Continuar con email** para sincronizar tus datos entre dispositivos.
   - Para crear una cuenta oficial o sincronizar tus datos en la nube tienes que marcar la casilla que autoriza guardar tus medidas corporales y tu pulso. Sin aceptarla no se puede crear la cuenta; y si ya tenías una cuenta sin haber aceptado, al entrar verás un aviso que tapa la app y no sincronizará nada hasta que aceptes, cierres sesión o borres la cuenta. Si no quieres aceptar, puedes usar la app sin cuenta (todo se queda en tu móvil).

### En el reloj (Wear OS, opcional)

1. Instala también la app de **WorkStation** en tu reloj desde Google Play (si tu reloj es compatible con Wear OS 3.0 o superior y está emparejado con el móvil).
2. Abre **WorkStation** en el móvil al menos una vez para que le pase tus rutinas y ejercicios al reloj. En el móvil puedes comprobar el estado en **Perfil → Ajustes → Reloj y sensores → Reloj Wear OS** (y tocar **Abrir Workstation en el reloj** o **↻ Buscar de nuevo**).
3. El reloj te pedirá permiso para leer el pulso la primera vez que empieces un entrenamiento (solo mide mientras entrenas para ahorrar batería).

## 3. Qué probar la primera semana

No hace falta probarlo todo de golpe; con entrenar como siempre ya ayudas mucho:

1. **Un entreno normal en el móvil:** en **Entrenar**, pulsa **Empezar entrenamiento vacío** (o **Nueva rutina** / **Explorar**). Usa **Añadir ejercicio**, marca series, usa el temporizador de **Descanso** (**−15**, **+15**, **Saltar**) y guarda con **Terminar**.
2. **Probar sin cobertura (modo avión):** completa una sesión entera sin conexión, ciérrala y ábrela de nuevo para comprobar que sigue en **Historial**. Al volver la conexión, si tienes cuenta, debería sincronizarse sola (**Perfil → Sincronizar ahora**).
3. **Importar tu historial (si usas otra app):** en **Perfil → Ajustes → Datos** tienes **Importar CSV de Hevy** y **Importar CSV de Strong**. También puedes hacer copia de seguridad con **Exportar backup (JSON)**.
4. **Explorar ejercicios, artículos y noticias:** en **Ejercicios** abre **Explorar catálogo completo** y **Biblioteca de artículos** (se lee sin conexión). En **Entrenar**, arriba, tienes **Noticias**.
5. **Solo si tienes reloj Wear OS:**
   - En la pantalla de inicio del reloj, abre una rutina (**Empezar**) o **Entreno vacío**.
   - Ajusta peso o repeticiones con **−** / **+** o la corona (toca la cifra para cambiar entre peso y reps) y pulsa el botón central para **Completar serie**.
   - Toca la pastilla superior (tiempo y pulso en `ppm`) para abrir la lista de ejercicios, **Añadir ejercicio** (**Buscar** con teclado o voz) o **Terminar entreno**.
   - Si completas todas las series, aparece **Todo hecho** con **Terminar** y **Revisar series**.
   - Prueba también a entrenar alejado del móvil (sin Bluetooth): los entrenos quedan en **Historial** del reloj como `· sin enviar` y se pasan al móvil al reconectar.
6. **Solo si quieres usar Health Connect (Android):** actívalo en **Perfil → Ajustes → Health Connect** (**Exportar entrenamientos a Health Connect**). Solo escribe los entrenos que termines en el móvil; nunca lee datos de Health Connect.

## 4. Qué datos guarda la app

Resumen coherente con [PRIVACY.md](../PRIVACY.md) (no hay analítica, ni publicidad, ni cookies de seguimiento):

- **Sin cuenta:** tus entrenamientos, rutinas, ejercicios, medidas y ajustes se guardan solo en tu móvil.
- **Con cuenta oficial:** se guarda una copia en el servidor de la app en la Unión Europea (Irlanda): tu correo (y nombre y foto si entras con Google), lo que sincronizas y las claves de acceso para IA que generes (solo su versión protegida). Otros usuarios no pueden ver tus datos. Las medidas corporales y el pulso requieren tu consentimiento explícito (obligatorio para crear la cuenta o sincronizar).
- **Fotos de progreso:** se quedan siempre en tu móvil; nunca se suben ni se envían.
- **Copias automáticas y claves de IA externas:** se quedan en tu dispositivo (las claves solo van al servicio que elijas).
- **Coach IA (opcional):** cuando usas el coach o el análisis de informes, se envía al proveedor que elijas (Gemini, Groq, OpenRouter, un modelo local…) un resumen de tu entrenamiento y tu pregunta, bajo la política de privacidad de ese proveedor.
- **Reloj Wear OS:** habla directamente con el móvil por Bluetooth/Wi-Fi, sin pasar por internet. Si activas la sincronización, el móvil guarda una clave automática protegida para subir los entrenos del reloj.
- **Health Connect (opcional):** solo si lo activas y das permiso; los datos van directamente de la app a Health Connect en tu móvil.

## 5. Cómo avisar de un fallo

No hace falta saber programar: basta con contar qué estabas haciendo y qué pasó.

- **Si tienes cuenta de GitHub (opción preferida):** abre un informe usando el [formulario de la beta](https://github.com/adriarroyo08/WorkStation/issues/new?template=beta-feedback.yml) (se etiqueta como `beta-feedback`). Usa datos ficticios y no subas capturas con datos personales, de salud ni claves.
- **Si no tienes cuenta de GitHub:**
  - Deja un **comentario privado** al desarrollador desde la ficha de WorkStation en **Google Play Store**.
  - O escribe al correo de contacto de la beta: **[Pendiente de Adrián]**.

Si puedes, incluye el modelo de móvil (y de reloj, si aplica), si estabas sin conexión y la versión que aparece abajo del todo en **Perfil → Ajustes → Acerca de**.

## 6. Cómo dejar la beta y borrar tu cuenta

### Dejar la beta en Google Play

1. Abre **Google Play Store** y toca tu **icono de perfil** (arriba a la derecha).
2. Entra en **Gestionar aplicaciones y dispositivos** → pestaña **Beta**.
3. Abre la ficha de **WorkStation**, baja a la sección **Eres verificador beta**, toca **Salir** y confirma **Salir**.
4. Si no quieres conservar la app, desinstálala.

Fuente oficial: [Probar aplicaciones en acceso anticipado o en fase beta (Google Play)](https://support.google.com/googleplay/answer/7003180?hl=es) *(consultado el 28 de diciembre de 2026)*.

### Borrar tu cuenta y tus datos

- **Cuenta y datos en la nube:** entra en **Perfil → Borrar cuenta**, escribe **`BORRAR`** y pulsa **Borrar definitivamente**. Se eliminan tu usuario, tus datos sincronizados y tus claves de IA/reloj (pueden quedar hasta 30 días en las copias de seguridad del proveedor).
- **Datos guardados en el móvil:** borrar la cuenta no los borra solos. Puedes eliminarlos en **Perfil → Ajustes → Datos → Borrar todos los datos** (antes puedes guardar una copia con **Exportar backup (JSON)** o **Exportar entrenamientos (CSV)**).
- **Health Connect:** lo que ya se haya exportado se borra desde la propia app **Health Connect**.

Más detalle sobre tus derechos en [PRIVACY.md](../PRIVACY.md).
