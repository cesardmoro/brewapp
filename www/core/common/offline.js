/*
 * Offline + tema.
 * - $rootScope.isOffline: se actualiza con los eventos online/offline del sistema.
 * - $rootScope.downloadAllRecipes(): baja todas las recetas completas para usarlas sin conexión.
 * - $rootScope.setTheme('auto'|'light'|'dark'): modo oscuro, se recuerda en el teléfono.
 */
app.run(function ($rootScope, $window, $http, $q, $ionicLoading, $ionicPopup) {

    // ---------- Conectividad ----------
    $rootScope.isOffline = navigator.onLine === false;
    function setOnline(online) { $rootScope.$evalAsync(function () { $rootScope.isOffline = !online; }); }
    // Hace lugar para la barra de aviso, así no tapa el contenido.
    $rootScope.$watch(function () { return !!($rootScope.isOffline && $rootScope.loginSuccess); }, function (on) {
        document.body.classList.toggle('bom-has-offline', on);
    });
    $window.addEventListener('online', function () { setOnline(true); });
    $window.addEventListener('offline', function () { setOnline(false); });

    // ---------- Recetas offline ----------
    $rootScope.offlineCount = function (recipes) {
        return (recipes || []).filter(function (r) { return !!window.localStorage.getItem('recipe-' + r._id); }).length;
    };

    $rootScope.downloadAllRecipes = function (recipes) {
        recipes = recipes || [];
        if (!recipes.length) return $q.resolve(0);
        var base = window.Native.apiBaseUrl();
        var gid = $rootScope.user && $rootScope.user.google_id;
        var done = 0, failed = 0;
        $ionicLoading.show({ template: 'Descargando recetas… <span class="bom-dl-count">0/' + recipes.length + '</span>' });

        // De a 3 en paralelo para no saturar el backend.
        var queue = recipes.slice();
        function worker() {
            var r = queue.shift();
            if (!r) return $q.resolve();
            return $http.get(base + '/recipe/' + r._id, { params: { google_id: gid }, timeout: 30000 })
                .then(function (res) {
                    if (res.data && res.data._id) {
                        res.data.download_date = new Date();
                        window.localStorage.setItem('recipe-' + res.data._id, angular.toJson(res.data));
                        r.download_date = res.data.download_date;
                    }
                }, function () { failed++; })
                .finally(function () {
                    done++;
                    var el = document.querySelector('.bom-dl-count');
                    if (el) el.textContent = done + '/' + recipes.length;
                })
                .then(worker);
        }
        return $q.all([worker(), worker(), worker()]).then(function () {
            $ionicLoading.hide();
            $ionicPopup.alert({
                title: failed ? 'Descarga parcial' : 'Listo para usar sin conexión',
                template: failed ? (recipes.length - failed) + ' de ' + recipes.length + ' recetas descargadas. Probá de nuevo con mejor señal.'
                                 : 'Tus ' + recipes.length + ' recetas quedaron guardadas en el teléfono.',
                okText: 'Entendido'
            });
            return recipes.length - failed;
        });
    };

    // ---------- Tema ----------
    var media = $window.matchMedia ? $window.matchMedia('(prefers-color-scheme: dark)') : null;

    function apply() {
        var pref = $rootScope.theme;
        var dark = pref === 'dark' || (pref === 'auto' && media && media.matches);
        document.documentElement.classList.toggle('bom-dark', !!dark);
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', dark ? '#0F0B09' : '#1C1410');
    }

    $rootScope.theme = window.localStorage.getItem('theme') || 'auto';
    $rootScope.setTheme = function (t) {
        $rootScope.theme = t;
        window.localStorage.setItem('theme', t);
        apply();
    };
    if (media && media.addEventListener) media.addEventListener('change', apply);
    apply();
});
