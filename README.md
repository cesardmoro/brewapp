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

## Idiomas

La app está en español (original), inglés y portugués de Brasil. Los textos viven en `www/i18n/`,
un archivo por idioma; el motor es `www/js/i18n.js` (sin dependencias, sin build y sin conexión).

- La primera vez se usa el idioma del teléfono, sin mirar el país (es-MX → español,
  pt-PT → portugués). Si no es ninguno de los tres, inglés.
- El idioma se cambia desde el menú o desde el login, en el momento, y queda guardado.
- En los templates: `{{'common.save' | t}}`. En JS: `I18n.t('common.save')`.
- Los valores que se guardan o comparan (`'Dias'`, `'Boil'`, `'running'`) no se traducen: solo lo que se muestra.

Para sumar un idioma:

1. Copiar `www/i18n/en.js` con el código nuevo (por ejemplo `it.js`) y traducirlo.
2. Agregar su `<script>` en `www/index.html`, al lado de los otros.
3. Correr `npm run check:i18n`: avisa si falta o sobra alguna clave, y si quedó texto fijo en un template.

Pendiente de traducir, porque se cambia en otras ramas. Hacerlo al juntarlas:

- `www/core/info/` y su entrada "Información" en el menú de `www/index.html`.
- El registro con email (`feature/registro-con-email`): `www/core/signup.tpl.html`,
  `www/core/forgot.tpl.html`, `www/js/AccountController.js` y lo que cambia en `www/js/LoginController.js`.

### Mensajes del servidor: `T()`

Lo que no escribe la app (errores del servidor, nombres de envases, acciones de fermentación) pasa por
`T(mensaje)`: la clave es el mensaje mismo. Si está en `messages` de `www/i18n/<idioma>.js` vuelve
traducido; si no, vuelve igual.

- En JS: `T(res.data.error)`. En los templates: `{{stage.action | T}}`.
- Las partes que cambian van entre llaves: `'debe tener al menos {n} caracteres'`.
- Si el servidor suma un mensaje, agregarlo en `en.js` y `pt-BR.js`. En `es.js` van solo los que llegan en inglés.

No se traducen: lo que escribe cada persona (nombres de recetas, escalones, notas) ni los nombres de
maltas, lúpulos, levaduras, estilos y aguas.

### Glosario cervecero

Para que los textos nuevos usen las mismas palabras:

| Español | Inglés | Portugués (BR) |
|---|---|---|
| Olla | kettle (nunca "pot") | panela de fervura |
| Macerador | mash tun | panela de mostura (no "tina") |
| Macerado | mash | mostura |
| Empaste | dough-in | arriada |
| Agua de macerado / inicial | strike water | água de mostura / inicial |
| Relación agua/grano | mash thickness | relação água/malte |
| Escalón | step | rampa |
| Recirculado | vorlauf | recirculação |
| Primer mosto | first runnings (lúpulo: first wort) | primeiro mosto (lúpulo: first wort) |
| Lavado (continuo / por tandas) | sparge (fly / batch) | lavagem (fly / batch sparge) |
| Lecho de granos | grain bed | cama de grãos |
| Bolsa (BIAB) | bag | bag |
| Hervor | boil | fervura |
| Apagar el fuego | flameout | desligar o fogo |
| Evaporación | boil-off | evaporação |
| Pérdida de trub y enfriador | trub/chiller loss | perda de trub e chiller |
| Densidad inicial / final | original / final gravity (OG / FG) | densidade inicial / final (OG / FG) |
| Inocular la levadura | pitch the yeast | inocular o fermento |
| Levadura (ingrediente) | yeast | fermento ("levedura" para las células) |
| Sobre | packet | sachê |
| Trasvasar | rack / transfer | trasfegar |
| Envasar | package | envasar |
| Cocción | brew day | brassagem |
| Clonar una receta | copy ("clone" es imitar una cerveza comercial) | clonar |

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
