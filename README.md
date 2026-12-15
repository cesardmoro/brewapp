# Brew-o-Matic Mobile

App complementaria del [Brew-o-Matic](https://brew-o-matic.com.ar) para el día de cocción:
consultar recetas, ajustar agua/pH/litros sobre la marcha, alertas y calculadoras.
La app no reemplaza a la web: los cambios no se guardan en la receta.

> **v2.0**: migrada de Cordova a **Capacitor 9** (Android target SDK 37), con
> tema visual nuevo, notificaciones nativas para las alertas y Google Sign-In con
> Credential Manager. El código de la UI sigue siendo Ionic 1 / AngularJS (un rework
> completo es el próximo paso).

## Requisitos

- Node.js 24+
- JDK 21
- Android SDK (platform 37)

## Desarrollo

```bash
npm install
npm run serve          # http://localhost:8765 en el navegador
```

En el navegador no hay plugins nativos: el login con Google se oculta y queda el
ingreso por código.

## Android

```bash
npm run sync           # copia www/ al proyecto nativo
npm run build:apk      # APK de debug
npm run open:android   # abrir en Android Studio
```

### Release (AAB para Play)

1. Crear `android/keystore.properties` (está en `.gitignore`):
   ```properties
   storeFile=/ruta/absoluta/upload-key.jks
   storePassword=...
   keyAlias=...
   keyPassword=...
   ```
2. Subir `versionCode` / `versionName` en `android/app/build.gradle`.
3. `npm run build:android` → `android/app/build/outputs/bundle/release/app-release.aab`

## Login con Google

Configuración en `www/js/app-config.js` → `googleWebClientId`.

En Google Cloud Console (proyecto del OAuth de Brew-o-Matic):
- Un client **Web application** → su ID va en `googleWebClientId`.
- Un client **Android** por cada firma, con package `com.ar.brew_o_matic.brewapp` y el
  SHA-1 correspondiente (el de *Play App Signing* para la versión del store y el de
  `~/.android/debug.keystore` para pruebas).

Si `googleWebClientId` está vacío, el botón de Google no aparece.

## Licencia

MIT. Desarrollada por Cesar Moro y Lautaro Cozzani (Somos Cerveceros).
Consultas: brewomatic@gmail.com
