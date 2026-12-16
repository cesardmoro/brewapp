(function() {
    var index = angular.module('login', []);

    function api(path) { return window.Native.apiBaseUrl() + path; }

    function errorText(r, fallback) {
        return (r && r.data && r.data.error && typeof r.data.error === 'string') ? T(r.data.error) : fallback;
    }

    /*
     * Sesión del usuario en el teléfono.
     * - El usuario completo queda en localStorage "user" (la app usa su google_id en cada pedido).
     * - Si todavía no creó contraseña (hasPassword === false) no entra a la app: va a "Completá tu registro".
     */
    index.factory('Session', function($rootScope, $state, $ionicHistory) {
        // Al entrar o salir se corta el historial: "atrás" no tiene que volver al login ni a las recetas.
        function go(state) {
            $ionicHistory.nextViewOptions({ disableBack: true, historyRoot: true });
            $state.go(state);
        }

        return {
            finish: function(user) {
                $rootScope.user = user;
                window.localStorage.setItem("user", JSON.stringify(user));
                if (user.hasPassword === false) {
                    $rootScope.loginSuccess = false;
                    go('register');
                } else {
                    $rootScope.loginSuccess = true;
                    go('tabs.recipe');
                }
            },
            clear: function() {
                window.localStorage.removeItem("user");
                $rootScope.user = null;
                $rootScope.loginSuccess = false;
                window.Native.googleLogout();
                go('login');
            }
        };
    });

    index.run(function($rootScope, $state, $timeout, User, Session) {
        $rootScope.loginSuccess = false;
        var user = JSON.parse(window.localStorage.getItem("user"));
        if (!user) {
            $state.go('login');
            return;
        }
        if (user.hasPassword === true) {
            $rootScope.loginSuccess = true;
            $state.go('tabs.recipe');
            return;
        }
        if (user.hasPassword === false) {
            $state.go('register');
            return;
        }
        // Usuario guardado por una versión vieja de la app: no sabemos si tiene contraseña.
        // Lo dejamos entrar (puede estar sin conexión) y lo verificamos en segundo plano.
        $rootScope.loginSuccess = true;
        $state.go('tabs.recipe');
        $timeout(function() {
            User.getByGoogleId({ id: user.google_id }, function(fresh) {
                if (fresh && fresh.google_id) {
                    window.localStorage.setItem("user", JSON.stringify(fresh));
                    $rootScope.user = fresh;
                    if (fresh.hasPassword === false) Session.finish(fresh);
                }
            });
        }, 500);
    });

    index.controller("LoginController", function($scope, $rootScope, User, $state, $ionicPopup, $http, $ionicLoading, Session, EmailAccounts) {

        $scope.form = { code: '', email: '', password: '' };
        $scope.accounts = EmailAccounts;
        $scope.error = null;
        $scope.googleAvailable = window.Native.googleAvailable();
        $scope.webAppUrl = window.APP_CONFIG.webAppUrl;
        $scope.showCode = false;

        function busy() { $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' }); }
        function idle() { $ionicLoading.hide(); }

        function showError(message) {
            $ionicPopup.alert({ title: I18n.t('login.failTitle'), template: message, okText: I18n.t('common.ok') });
        }

        // Login heredado: confía en el google_id (lo sigue aceptando el backend).
        function enterWith(googleId, name, email) {
            var params = { id: googleId, name: name };
            if (email) params.email = email;
            User.getByGoogleId(params, function(user) {
                idle();
                Session.finish(user);
            }, function() {
                idle();
                showError(I18n.t('login.noServer'));
            });
        }

        // ---- Email y contraseña ----
        $scope.loginWithPassword = function() {
            $scope.error = null;
            var email = ($scope.form.email || '').trim();
            var password = $scope.form.password || '';
            if (!email || !password) {
                $scope.error = I18n.t('login.needBoth');
                return;
            }
            busy();
            $http.post(api('/user/login_password'), { email: email, password: password }, { timeout: 30000 })
                .then(function(r) {
                    idle();
                    $scope.form.password = '';
                    Session.finish(r.data);
                }, function(r) {
                    idle();
                    $scope.error = r.status === 401 ? errorText(r, I18n.t('login.wrong')).replace(/\.$/, '') + '.'
                                                   : I18n.t('login.noServerShort');
                });
        };

        // ---- Cuentas con email (registro y recuperar contraseña) ----
        $scope.$on('$ionicView.enter', function() {
            EmailAccounts.check();
            if (EmailAccounts.email) $scope.form.email = EmailAccounts.email;
        });

        function goWithEmail(state) {
            EmailAccounts.email = ($scope.form.email || '').trim();
            $scope.error = null;
            $state.go(state);
        }

        $scope.createAccount = function() { goWithEmail('signup'); };

        $scope.forgotPassword = function() {
            if (EmailAccounts.enabled) goWithEmail('forgot');
            else window.Native.openExternal(window.APP_CONFIG.webAppUrl);
        };

        // ---- Google ----
        $scope.loginWithGoogle = function() {
            $scope.error = null;
            busy();
            window.Native.googleLogin().then(function(profile) {
                if (!profile.idToken) {
                    enterWith(profile.id, profile.name, profile.email);
                    return;
                }
                $http.post(api('/user/login_google'), { credential: profile.idToken }, { timeout: 30000 })
                    .then(function(r) {
                        idle();
                        Session.finish(r.data);
                    }, function(r) {
                        if (r.status === 404) {
                            // Backend sin la ruta nueva: usamos el login de siempre.
                            enterWith(profile.id, profile.name, profile.email);
                            return;
                        }
                        idle();
                        showError(r.status === 401 ? errorText(r, I18n.t('login.googleInvalid'))
                                                   : I18n.t('login.noServer'));
                    });
            }, function(err) {
                idle();
                console.log('Google login error', err);
                var msg = (err && err.message) || '';
                if (/cancel/i.test(msg)) return;
                showError(I18n.t('login.googleFail'));
            });
        };

        // ---- Código de acceso (vía vieja, desde la web) ----
        $scope.loginWithCode = function() {
            var code = ($scope.form.code || '').trim();
            if (!code) {
                showError(I18n.t('login.needCode'));
                return;
            }
            busy();
            $http({ method: 'GET', url: api('/user/accessCode/' + encodeURIComponent(code)), timeout: 30000 })
                .then(function(r) {
                    if (r.data && r.data.google_id) {
                        enterWith(r.data.google_id, r.data.name);
                    } else {
                        idle();
                        showError(I18n.t('login.badCode'));
                    }
                }, function() {
                    idle();
                    showError(I18n.t('login.codeFail'));
                });
        };

        $scope.openSettings = function() {
            window.Native.openExternal(window.APP_CONFIG.webAppUrl + '/#/settings');
        };
    });

    /*
     * "Completá tu registro": el usuario entró con Google y todavía no tiene contraseña.
     */
    index.controller("RegisterController", function($scope, $rootScope, $http, $ionicLoading, Session) {
        var user = $rootScope.user || JSON.parse(window.localStorage.getItem("user") || 'null');
        if (!user) { Session.clear(); return; }

        $scope.user = user;
        $scope.firstName = (user.name || '').split(' ')[0];
        $scope.needsEmail = !user.email;
        $scope.form = { email: '', password: '', confirm: '' };
        $scope.error = null;

        $scope.mismatch = function() {
            return !!$scope.form.confirm && $scope.form.password !== $scope.form.confirm;
        };
        $scope.tooShort = function() {
            return !!$scope.form.password && $scope.form.password.length < 6;
        };

        $scope.submit = function() {
            $scope.error = null;
            if ($scope.needsEmail && !($scope.form.email || '').trim()) { $scope.error = I18n.t('register.needEmail'); return; }
            if (!$scope.form.password || $scope.tooShort()) { $scope.error = I18n.t('register.short'); return; }
            if ($scope.form.password !== $scope.form.confirm) { $scope.error = I18n.t('register.mismatchDot'); return; }

            var body = { password: $scope.form.password };
            if ($scope.needsEmail) body.email = $scope.form.email.trim();

            $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
            $http.put(api('/user/password'), body, { params: { google_id: user.google_id }, timeout: 30000 })
                .then(function(r) {
                    $ionicLoading.hide();
                    var updated = r.data || {};
                    if (updated.hasPassword === undefined) updated.hasPassword = true;
                    Session.finish(updated);
                }, function(r) {
                    $ionicLoading.hide();
                    $scope.error = r.status > 0 ? errorText(r, I18n.t('register.fail'))
                                                : I18n.t('login.noServerShort');
                });
        };

        $scope.logout = function() { Session.clear(); };
    });

})();
