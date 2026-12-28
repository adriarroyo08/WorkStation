# Paquetes AAB para la prueba cerrada

Comprobado el 28 de diciembre de 2026 (#275) sobre `73a1321`, con una clave de prueba creada solo para esto.
La clave de lanzamiento no se ha usado. No se ha subido nada a Google Play.

## Comandos

En Git Bash, desde la raíz del repositorio. Hace falta `ANDROID_HOME` y
[`bundletool`](https://github.com/google/bundletool/releases) (probado con 1.18.3).

```bash
npm --prefix app ci && npm --prefix app run build   # el AAB del móvil empaqueta app/dist

# Clave de prueba desechable, fuera del repositorio
CLAVE="$(cygpath -m "$(mktemp -d)")/prueba.jks"
keytool -genkeypair -keystore "$CLAVE" -storepass prueba-aab -keypass prueba-aab -alias prueba \
  -keyalg RSA -keysize 2048 -validity 30 -dname "CN=Prueba AAB"

cd android
WS_KEYSTORE="$CLAVE" WS_KEYSTORE_PASSWORD=prueba-aab WS_KEY_ALIAS=prueba WS_KEY_PASSWORD=prueba-aab \
  ./gradlew :phone:bundleRelease :wear:bundleRelease

bundletool validate --bundle=phone/build/outputs/bundle/release/phone-release.aab
bundletool validate --bundle=wear/build/outputs/bundle/release/wear-release.aab
```

Para instalar en un emulador los APK que salen de cada AAB (cambiando `phone` por `wear` y el número de serie):

```bash
bundletool build-apks --bundle=phone/build/outputs/bundle/release/phone-release.aab --output=phone.apks \
  --connected-device --device-id=emulator-5580 \
  --ks="$CLAVE" --ks-pass=pass:prueba-aab --ks-key-alias=prueba --key-pass=pass:prueba-aab
bundletool install-apks --apks=phone.apks --device-id=emulator-5580
bundletool get-size total --apks=phone.apks
```

## Paquetes

| | Móvil (`:phone`) | Reloj (`:wear`) |
| --- | --- | --- |
| `applicationId` | `com.workstation.app` | `com.workstation.app` |
| `versionCode` | 3 | 3 |
| `versionName` | 1.25.0 | 1.25.0 |
| `minSdk` | 26 | 30 |
| `targetSdk` | 36 | 35 |
| Tamaño del AAB | 13 977 374 bytes (14,0 MB) | 8 111 890 bytes (8,1 MB) |
| Descarga estimada por `bundletool` | 13 606 025 bytes (13,6 MB) | 7 923 691 bytes (7,9 MB) |

- El `versionCode` 3 es el valor por defecto en local. El workflow usa `VERSION_CODE=${{ github.run_number }}`.
- La descarga estimada es para cada emulador usado: móvil API 36 (x86_64, xxhdpi, español) y reloj API 33
  (x86_64, xhdpi, inglés).
- Los APK ya instalados declaran `minSdk` 32, no el del AAB: `bundletool` genera una variante para la API del
  dispositivo conectado.

## Resultado

| Comprobación | Móvil | Reloj |
| --- | --- | --- |
| `bundleRelease` | Correcto | Correcto |
| `bundletool validate` | Correcto | Correcto |
| `install-apks` en emulador | Instalado (API 36) | Instalado (API 33) |
| Arranque de la app instalada | Correcto | Correcto |

| Móvil | Reloj |
| --- | --- |
| <img src="issue-275/movil.png" width="240" alt="Pantalla de bienvenida de la app del móvil instalada desde el AAB"> | <img src="issue-275/reloj.png" width="240" alt="App del reloj instalada desde el AAB, pidiendo conectar con el móvil"> |

No se ha probado la conexión entre móvil y reloj: cada paquete se instaló en un emulador suelto.

## `versionCode` compartido entre móvil y reloj

**No pueden compartirlo.** La documentación oficial de Android sobre
[empaquetado y distribución para Wear OS](https://developer.android.com/training/wearables/packaging)
(consultada el 28 de diciembre de 2026) dice:

> Since a watch APK's version code must be unique across all form factors, we recommend that its version code
> scheme is independent of any other form factor in your Play Console.

La página de [varios APK](https://developer.android.com/google/play/publishing/multiple-apks) (misma fecha) exige
además un código distinto para cada APK de una misma aplicación. La ayuda de Play Console sobre
[códigos de versión](https://support.google.com/googleplay/android-developer/answer/17367361?hl=en) no trata los
factores de forma.

Hoy móvil y reloj toman el mismo `VERSION_CODE`, así que Play rechazaría el segundo paquete.

### Esquema propuesto (sin aplicar, #280)

- Móvil: `VERSION_CODE`, como ahora.
- Reloj: `100_000_000 + VERSION_CODE`.

Ninguno baja en las instalaciones existentes, los dos rangos no se cruzan y quedan por debajo del máximo de Play
(2 100 000 000). Antes de aplicarlo hay que comprobar que MyStore lo admite.
