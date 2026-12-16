(function() {
    var index = angular.module('login');

    var RESEND_WAIT = 60; // segundos: el servidor no acepta otro pedido antes
    var EMAIL_REGEX = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/;

    /*
     * Cuentas con email: registro y recuperar contraseña.
     * - Registro: la cuenta queda activa en el momento y se entra directo. El mail solo confirma el email.
     * - Recuperar: manda un mail con un link que abre la web. Ahí se elige la contraseña nueva y
     *   después se entra con el login de siempre.
     */
    index.factory('EmailAccounts', function($http, $q) {
        function api(path) { return window.Native.apiBaseUrl() + path; }

        function message(r) {
            if (!(r.status > 0)) return I18n.t('login.noServerShort');
            if (r.data && typeof r.data.error === 'string' && r.data.error) return T(r.data.error);
            return r.status === 404 ? I18n.t('signup.notAvailable') : I18n.t('signup.fail');
        }

        function post(path, body) {
            return $http.post(api(path), body, { timeout: 30000 }).then(function(r) { return r.data; }, function(r) {
                return $q.reject({ status: r.status, known: !!(r.data && r.data.error), message: message(r) });
            });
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
            // Devuelve el usuario, igual que el login. Un servidor anterior devuelve { ok: true }: hay que activarla por mail.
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
     *   options.done(data): opcional; si devuelve true ya se ocupó del resultado y no se muestra "Revisá tu mail".
     *   options.offer: { status, state } ante esa respuesta, además del error, se ofrece ir a la otra pantalla.
     */
    index.factory('MailRequest', function($interval, $ionicHistory, $ionicLoading, $state, EmailAccounts) {
        return function($scope, request, options) {
            var timer = null;
            $scope.sent = false;
            $scope.resent = false;
            $scope.wait = 0;
            $scope.error = null;
            $scope.offer = false;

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
                $scope.offer = false;
                $scope.resent = false;
                $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
                request().then(function(data) {
                    if (options.done && options.done(data)) return;
                    $scope.sent = true;
                    $scope.resent = again;
                    countdown();
                }, function(failure) {
                    $scope.error = failure.message;
                    $scope.offer = failure.known && failure.status === options.offer.status;
                })['finally'](function() { $ionicLoading.hide(); });
            }

            $scope.send = function() { send(false); };
            $scope.resend = function() { if (!$scope.wait) send(true); };
            $scope.edit = function() { stop(); $scope.sent = false; $scope.error = null; $scope.offer = false; };
            $scope.goOffer = function() {
                EmailAccounts.email = ($scope.form.email || '').trim();
                $state.go(options.offer.state);
            };
            $scope.backToLogin = function() {
                EmailAccounts.email = ($scope.form.email || '').trim();
                var back = $ionicHistory.backView();
                if (back && back.stateName === 'login') return $ionicHistory.goBack();
                // Se llegó desde la otra pantalla: "atrás" no tiene que volver a ella desde el ingreso.
                $ionicHistory.nextViewOptions({ disableBack: true, historyRoot: true });
                $state.go('login');
            };
            $scope.$on('$destroy', stop);
        };
    });

    index.controller('SignupController', function($scope, $ionicPopup, EmailAccounts, MailRequest, Session) {
        $scope.form = { name: '', email: EmailAccounts.email, password: '', confirm: '' };

        MailRequest($scope, function() {
            return EmailAccounts.signup($scope.form.name.trim(), $scope.form.email.trim(), $scope.form.password);
        }, {
            done: function(user) {
                if (!user || !user._id) return false;
                EmailAccounts.email = user.email || '';
                Session.finish(user);
                $ionicPopup.alert({
                    title: I18n.t('signup.ready'),
                    template: I18n.t('signup.confirmMail') +
                        '<p class="bom-spam"><i class="icon ion-alert-circled"></i><span><b>' + I18n.t('signup.spam') + '</b> ' + I18n.t('signup.spamWhy') + '</span></p>',
                    okText: I18n.t('signup.start')
                });
                return true;
            },
            offer: { status: 409, state: 'forgot' }
        });

        $scope.tooShort = function() { return !!$scope.form.password && $scope.form.password.length < 6; };
        $scope.mismatch = function() { return !!$scope.form.confirm && $scope.form.password !== $scope.form.confirm; };

        $scope.submit = function() {
            var f = $scope.form;
            if (!(f.name || '').trim()) { $scope.error = I18n.t('signup.needName'); return; }
            if (!EmailAccounts.validEmail((f.email || '').trim())) { $scope.error = I18n.t('signup.badEmail'); return; }
            if (!f.password || f.password.length < 6) { $scope.error = I18n.t('register.short'); return; }
            if (f.password !== f.confirm) { $scope.error = I18n.t('register.mismatchDot'); return; }
            $scope.send();
        };
    });

    index.controller('ForgotController', function($scope, EmailAccounts, MailRequest) {
        $scope.form = { email: EmailAccounts.email };

        MailRequest($scope, function() { return EmailAccounts.forgot($scope.form.email.trim()); }, {
            offer: { status: 404, state: 'signup' }
        });

        $scope.submit = function() {
            if (!EmailAccounts.validEmail(($scope.form.email || '').trim())) { $scope.error = I18n.t('signup.badEmail'); return; }
            $scope.send();
        };
    });
})();
