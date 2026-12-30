# Pruebas de enero de 2027: entrenamiento, sincronización y reloj

Primera pasada de los recorridos 1, 3 y 7 del [plan de beta](plan-beta.md) (#274, parte de #272). Los fallos no se corrigen aquí.

Resultados: **Correcto**, **Fallido** o **No probado**.

## Estado a 28 de diciembre de 2026

**Los recorridos no se han ejecutado.** El PC no tuvo memoria libre para mantener un emulador abierto (solo cabe uno a la vez y había otras tareas usándolo). No hay capturas ni fallos que registrar, y por tanto tampoco issues nuevas.

Lo único comprobado:

- Los APK de depuración de teléfono y reloj compilan sobre `73a1321`.
- El APK de teléfono se instala en el emulador, abre y muestra la bienvenida.
- El AVD `Medium_Phone_API_36.1`, arrancado en solo lectura, no traía la app complementaria de Wear OS. Sin ella no se ve cómo emparejarlo con el reloj (pasos 7.1 a 7.5 y 7.9); probablemente haga falta un teléfono y un reloj reales.

Faltan las capturas de los tres recorridos.

## Entorno previsto

| | Teléfono | Reloj |
| --- | --- | --- |
| Modelo (emulador) | `Medium_Phone_API_36.1` | `TicWatch` |
| Sistema (imagen del AVD) | Android 16 (API 36.1) | Wear OS, API 33 |
| App | 1.25.0 (APK de depuración) | 1.25.0 (APK de depuración, sin instalar) |

Arrancar con `-read-only -no-snapshot` para no dejar datos en el AVD, y usar solo datos ficticios. El AVD del teléfono tiene forzada una pantalla de 1080×1500: `adb shell wm size reset` la devuelve a 1080×2400.

## Preparación

```bash
npm install && npm --prefix app install && npm --prefix mcp install && npm --prefix video install
npm --prefix app run build
cd android
keytool -genkeypair -keystore keystore/workstation.jks -storepass workstation -keypass workstation -alias workstation -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Workstation" -noprompt
./gradlew :phone:assembleDebug :wear:assembleDebug
```

## Recorrido 1: entrenamiento en vivo (teléfono)

| # | Paso | Resultado |
| --- | --- | --- |
| 1.1 | Empezar un entrenamiento vacío | No probado |
| 1.2 | Buscar un ejercicio por nombre en español y en inglés | No probado |
| 1.3 | Filtrar por grupo muscular y por patrón de movimiento | No probado |
| 1.4 | Anotar peso y repeticiones y completar la serie | No probado |
| 1.5 | Marcar series de calentamiento, al fallo y drop set | No probado |
| 1.6 | Anotar RIR o RPE con medios puntos | No probado |
| 1.7 | Ver la sugerencia de progresión y el rango objetivo | No probado |
| 1.8 | Descanso: cuenta atrás, aviso con la pantalla apagada y notificación | No probado |
| 1.9 | Cierre forzado a mitad del entrenamiento y reapertura | No probado |
| 1.10 | Terminar: volumen, 1RM estimado y récords en el resumen | No probado |
| 1.11 | Health Connect desactivado, permiso denegado y activado | No probado |

## Recorrido 3: sincronización y uso sin conexión

| # | Paso | Resultado |
| --- | --- | --- |
| 3.1 | La casilla de medidas y pulso empieza desmarcada en el registro | No probado |
| 3.2 | Cuenta sin consentimiento: no sincroniza hasta aceptar | No probado |
| 3.3 | Entrar con correo y contraseña de prueba | No probado |
| 3.4 | Entrar con Google | No probado |
| 3.5 | Modo avión: empezar y terminar un entrenamiento | No probado |
| 3.6 | Cortar la red a mitad de un entrenamiento | No probado |
| 3.7 | Sin red, cerrar a la fuerza y reabrir: la sesión sigue íntegra | No probado |
| 3.8 | Recuperar la red: se sube sin errores ni duplicados | No probado |
| 3.9 | Editar una rutina en dos sesiones sin sobrescritura destructiva | No probado |

## Recorrido 7: reloj

| # | Paso | Resultado |
| --- | --- | --- |
| 7.1 | Emparejar teléfono y reloj | No probado |
| 7.2 | Empezar en el teléfono y verlo en el reloj | No probado |
| 7.3 | Cambiar peso y repeticiones desde el reloj (botones y corona) | No probado |
| 7.4 | Completar una serie en el reloj y verla en el teléfono | No probado |
| 7.5 | Descanso y vibración en la muñeca | No probado |
| 7.6 | Pulso del sensor en la interfaz | No probado |
| 7.7 | Sin teléfono: empezar y completar series en el reloj | No probado |
| 7.8 | Sin teléfono: cerrar la app del reloj a la fuerza y reabrir | No probado |
| 7.9 | Recuperar la conexión: las series llegan sin pérdida ni duplicado | No probado |
