/*
 * Configuración pública de la app. NO poner secretos acá: este archivo viaja dentro del APK.
 *
 * googleWebClientId: Client ID de tipo "Aplicación web" del proyecto de Google Cloud.
 *   Además hay que tener creado un Client ID de tipo "Android" con el package
 *   com.ar.brew_o_matic.brewapp y el SHA-1 de la firma (el de Play App Signing para
 *   la versión del store, y el del keystore de debug para pruebas locales).
 *   Si queda vacío, el botón de Google se oculta y solo queda el ingreso por código.
 */
window.APP_CONFIG = {
    apiBaseUrl: 'https://brew-o-matic.com.ar',
    webAppUrl: 'https://brew-o-matic.com.ar',
    supportEmail: 'brewomatic@gmail.com',
    deleteAccountUrl: 'https://www.brew-o-matic.com.ar/eliminar-cuenta/',
    googleWebClientId: '364007043780-4d9iarpudskie4hlnppuk6s3rj65okae.apps.googleusercontent.com'
};
