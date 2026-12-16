/*
 * Idiomas dentro de Angular (los textos y la lógica están en js/i18n.js y www/i18n/).
 * - Filtro t: {{'common.save' | t}}. Filtro tv: {{hop.USE | tv:'raw.use'}}, para mostrar un valor guardado.
 * - Filtro T: {{stage.action | T}}, para mostrar un texto del servidor. En JS es T(mensaje).
 * - $rootScope.setLanguage(código): cambia el idioma en el momento, sin reiniciar la app.
 * - onLanguageChange($scope, fn): para pantallas que arman textos en el controlador.
 */
app.filter('t', function () {
    function t(key, params) { return I18n.t(key, params); }
    t.$stateful = true;    // el resultado cambia con el idioma aunque la clave sea la misma
    return t;
});

app.filter('tv', function () {
    function tv(v, group) { return I18n.value(group, v); }
    tv.$stateful = true;
    return tv;
});

app.filter('T', function () {
    function translate(message, params) { return T(message, params); }
    translate.$stateful = true;
    return translate;
});

app.factory('onLanguageChange', function ($rootScope) {
    // Se escucha en $rootScope: Ionic desconecta los scopes de las pantallas que deja en memoria.
    return function (scope, fn) { scope.$on('$destroy', $rootScope.$on('languageChanged', fn)); };
});

app.run(function ($rootScope) {
    $rootScope.languages = I18n.list();
    $rootScope.language = I18n.language();
    $rootScope.setLanguage = function (code) {
        I18n.set(code);
        $rootScope.language = I18n.language();
        $rootScope.$emit('languageChanged');
    };
});
