/*
 * Botón "atrás" de Android.
 * Sin @capacitor/app, Android cierra la actividad al tocar atrás. Acá se toma el
 * evento nativo y se lo pasa al sistema de Ionic, que ya resuelve popups (400),
 * modales (200) y el menú lateral (150). Por encima de la acción por defecto de
 * Ionic (100, que intenta navigator.app.exitApp y en Capacitor no existe) se
 * registra la nuestra:
 *   1. si hay pantalla anterior en el historial, vuelve a esa;
 *   2. si no, y no estamos en Mis Recetas, va a Mis Recetas;
 *   3. en Mis Recetas, login o registro, minimiza la app (comportamiento estándar de Android).
 */
app.run(function ($ionicPlatform, $ionicHistory, $state, $rootScope, $timeout) {
    var cap = window.Capacitor;
    var App = window.Native && window.Native.isNative && cap && cap.Plugins ? cap.Plugins.App : null;

    var ROOTS = { 'tabs.recipe': true, 'login': true, 'register': true };

    function leaveApp() {
        if (!App) return;
        if (App.minimizeApp) App.minimizeApp().catch(function () { App.exitApp(); });
        else App.exitApp();
    }

    $ionicPlatform.registerBackButtonAction(function () {
        if ($ionicHistory.backView()) {
            $ionicHistory.goBack();
            return;
        }
        var current = $state.current && $state.current.name;
        if (!ROOTS[current] && $rootScope.loginSuccess) {
            $ionicHistory.nextViewOptions({ disableBack: true, historyRoot: true });
            $state.go('tabs.recipe');
            return;
        }
        leaveApp();
    }, 101);

    if (App && App.addListener) {
        App.addListener('backButton', function () {
            $timeout(function () { $ionicPlatform.hardwareBackButtonClick({}); });
        });
    }
});
