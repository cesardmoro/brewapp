/*
 * Datos de "Acerca de" y "Sugerir funcionalidad".
 * bio: un párrafo por elemento. Si está vacía, la sección no se muestra.
 */
app.constant('ABOUT', {
    author: {
        name: 'Cesar Moro',
        email: 'cesar.d.moro@gmail.com',
        memberNumber: '0977',
        bio: [
            'Cesar Moro es cervecero casero desde 2015 y juez BJCP desde 2021, con rango National desde 2025. Vive en Buenos Aires y ha juzgado en Argentina y Brasil en competencias como la Copa Argentina de Cervezas, la South Beer Cup, el Concurso Brasileiro de Cervejas, la Copa Austral y la Copa 3 Ciudades.',
            'También integró mesas de Best of Show en concursos de Somos Cerveceros y fue proctor en tres exámenes de cata BJCP.',
            'Combina su interés por la cerveza y la tecnología en esta app, que desarrolló como complemento de Brew-o-Matic. Si puede elegir qué catar, se queda con una Flanders Red o una Oud Bruin.'
        ]
    },
    backend: {
        name: 'Lautaro Cozzani',
        memberNumber: '0618',
        url: 'https://www.brew-o-matic.com.ar'
    },
    suggestEmail: 'cesar.d.moro@gmail.com'
});

// Versión instalada, leída del APK. En el navegador no hay APK: devuelve null.
app.factory('appVersion', function ($q) {
    return function () {
        var cap = window.Capacitor;
        var App = window.Native.isNative && cap.Plugins ? cap.Plugins.App : null;
        if (!App) return $q.when(null);
        return $q.when(App.getInfo())
            .then(function (info) { return info.version; })
            .catch(function () { return null; });
    };
});

app.controller('infoCtrl', function ($scope, ABOUT, appVersion) {
    $scope.about = ABOUT;
    $scope.supportEmail = window.APP_CONFIG.supportEmail;
    $scope.siteLabel = ABOUT.backend.url.replace('https://', '');
    $scope.isNative = window.Native.isNative;

    appVersion().then(function (version) { $scope.version = version; });

    $scope.openSite = function () {
        window.Native.openExternal(ABOUT.backend.url);
    };

    $scope.writeTo = function (email) {
        window.Native.composeMail(email, 'Consulta sobre la app Brew-o-Matic', '');
    };
});

/*
 * El backend no guarda sugerencias: se arma un mail y lo envía la persona.
 * Android no avisa si falta una app de correo, así que después de intentar abrirla
 * siempre se muestra la dirección y el texto para copiar.
 */
app.controller('suggestCtrl', function ($scope, $timeout, ABOUT, appVersion) {
    var SUBJECT = 'Sugerencia para la app Brew-o-Matic';
    var version = null;

    $scope.to = ABOUT.suggestEmail;
    $scope.form = { what: '', why: '' };
    $scope.ui = { tried: false, copied: null };

    appVersion().then(function (v) { version = v; });

    $scope.mailText = function () {
        var text = 'Me gustaría que la app tenga:\n' + ($scope.form.what || '').trim() + '\n\n';
        var why = ($scope.form.why || '').trim();
        if (why) text += 'Me serviría para:\n' + why + '\n\n';
        return text + 'Versión de la app: ' + (version || 'navegador') + '\n';
    };

    $scope.send = function () {
        if (!($scope.form.what || '').trim()) return;
        $scope.ui.tried = true;
        $scope.ui.copied = null;
        window.Native.composeMail($scope.to, SUBJECT, $scope.mailText());
    };

    // Para los WebView sin navigator.clipboard o que rechazan el permiso.
    function copyWithSelection(text) {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:0;opacity:0';
        document.body.appendChild(area);
        area.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { /* queda en false */ }
        document.body.removeChild(area);
        return ok;
    }

    $scope.copy = function (what) {
        var text = what === 'email' ? $scope.to : $scope.mailText();
        function finish(ok) {
            $timeout(function () { $scope.ui.copied = ok ? what : 'error'; });
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(
                function () { finish(true); },
                function () { finish(copyWithSelection(text)); });
        } else {
            finish(copyWithSelection(text));
        }
    };
});
