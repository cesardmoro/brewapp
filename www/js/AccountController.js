(function() {
    var index = angular.module('login');

    var RESEND_WAIT = 60; // segundos: el servidor no acepta otro pedido antes
    var EMAIL_REGEX = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/;

    /*
     * Cuentas con email: registro y recuperar contraseña.
     * Los dos pedidos mandan un mail con un link que abre la web. Ahí se activa la cuenta o se
     * elige la contraseña nueva, y después se entra con el login de siempre.
     */
    index.factory('EmailAccounts', function($http, $q) {
        function api(path) { return window.Native.apiBaseUrl() + path; }

        function message(r) {
            if (!(r.status > 0)) return 'No pudimos conectar con Brew-o-Matic. Revisá tu conexión.';
            if (r.status === 404) return 'Esta opción todavía no está disponible.';
            return (r.data && typeof r.data.error === 'string' && r.data.error) || 'Hubo un problema. Intentá nuevamente.';
        }

        function post(path, body) {
            return $http.post(api(path), body, { timeout: 30000 }).then(null, function(r) { return $q.reject(message(r)); });
        }

        var service = {
            enabled: false,
            email: '', // para no escribirlo de nuevo al pasar de una pantalla a otra

            // El servidor avisa si puede mandar mails. Si no puede, estas pantallas no se ofrecen.
            // Es un .js pensado para la web: se lee como texto, no se ejecuta.
            check: function() {
                if (service.enabled) return;
                $http.get(api('/js/google-config.js'), { timeout: 15000, transformResponse: function(t) { return t; } })
                    .then(function(r) { service.enabled = /BOM_MAIL_ENABLED\s*=\s*true\b/.test(r.data); }, angular.noop);
            },
            validEmail: function(email) { return EMAIL_REGEX.test(email); },
            signup: function(name, email, password) {
                return post('/user/register', { name: name, email: email, password: password });
            },
            forgot: function(email) { return post('/user/forgot_password', { email: email }); }
        };
        window.addEventListener('online', service.check);
        return service;
    });

    /*
     * Lo que comparten las dos pantallas: mandar el pedido, mostrar "Revisá tu mail" y reenviar.
     */
    index.factory('MailRequest', function($interval, $ionicHistory, $ionicLoading, $state, EmailAccounts) {
        return function($scope, request) {
            var timer = null;
            $scope.sent = false;
            $scope.resent = false;
            $scope.wait = 0;
            $scope.error = null;

            function stop() { if (timer) { $interval.cancel(timer); timer = null; } }

            // Se calcula contra el reloj: con la app en segundo plano los intervalos se frenan.
            function countdown() {
                var end = Date.now() + RESEND_WAIT * 1000;
                stop();
                $scope.wait = RESEND_WAIT;
                timer = $interval(function() {
                    $scope.wait = Math.max(0, Math.ceil((end - Date.now()) / 1000));
                    if (!$scope.wait) stop();
                }, 1000);
            }

            function send(again) {
                $scope.error = null;
                $scope.resent = false;
                $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
                request().then(function() {
                    $scope.sent = true;
                    $scope.resent = again;
                    countdown();
                }, function(message) {
                    $scope.error = message;
                })['finally'](function() { $ionicLoading.hide(); });
            }

            $scope.send = function() { send(false); };
            $scope.resend = function() { if (!$scope.wait) send(true); };
            $scope.edit = function() { stop(); $scope.sent = false; $scope.error = null; };
            $scope.backToLogin = function() {
                EmailAccounts.email = ($scope.form.email || '').trim();
                if ($ionicHistory.backView()) $ionicHistory.goBack();
                else $state.go('login');
            };
            $scope.$on('$destroy', stop);
        };
    });

    index.controller('SignupController', function($scope, EmailAccounts, MailRequest) {
        $scope.form = { name: '', email: EmailAccounts.email, password: '', confirm: '' };

        MailRequest($scope, function() {
            return EmailAccounts.signup($scope.form.name.trim(), $scope.form.email.trim(), $scope.form.password);
        });

        $scope.tooShort = function() { return !!$scope.form.password && $scope.form.password.length < 6; };
        $scope.mismatch = function() { return !!$scope.form.confirm && $scope.form.password !== $scope.form.confirm; };

        $scope.submit = function() {
            var f = $scope.form;
            if (!(f.name || '').trim()) { $scope.error = 'Ingresá tu nombre.'; return; }
            if (!EmailAccounts.validEmail((f.email || '').trim())) { $scope.error = 'Ingresá un email válido.'; return; }
            if (!f.password || f.password.length < 6) { $scope.error = 'La contraseña debe tener al menos 6 caracteres.'; return; }
            if (f.password !== f.confirm) { $scope.error = 'Las contraseñas no coinciden.'; return; }
            $scope.send();
        };
    });

    index.controller('ForgotController', function($scope, EmailAccounts, MailRequest) {
        $scope.form = { email: EmailAccounts.email };

        MailRequest($scope, function() { return EmailAccounts.forgot($scope.form.email.trim()); });

        $scope.submit = function() {
            if (!EmailAccounts.validEmail(($scope.form.email || '').trim())) { $scope.error = 'Ingresá un email válido.'; return; }
            $scope.send();
        };
    });
})();
