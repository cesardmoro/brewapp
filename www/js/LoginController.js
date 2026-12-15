(function() {
    var index = angular.module('login', []);

    index.run(function($rootScope, $state) {
        $rootScope.loginSuccess = false;
        var user = JSON.parse(window.localStorage.getItem("user"));
        if (user) {
            $rootScope.loginSuccess = true;
            $state.go('tabs.recipe');
        } else {
            $state.go('login');
        }
    });

    index.controller("LoginController", function($scope, $rootScope, User, $state, $ionicPopup, $http, $ionicLoading) {

        $scope.form = { code: '' };
        $scope.googleAvailable = window.Native.googleAvailable();
        $scope.webAppUrl = window.APP_CONFIG.webAppUrl;

        function enterWith(googleId, name) {
            User.getByGoogleId({ id: googleId, name: name }, function(user) {
                $ionicLoading.hide();
                $rootScope.user = user;
                $rootScope.loginSuccess = true;
                window.localStorage.setItem("user", JSON.stringify(user));
                $state.go('tabs.recipe');
            }, function() {
                $ionicLoading.hide();
                showError("No pudimos conectar con Brew-o-Matic. Revisá tu conexión e intentá de nuevo.");
            });
        }

        function showError(message) {
            $ionicPopup.alert({ title: "No se pudo ingresar", template: message, okText: "Entendido" });
        }

        $scope.loginWithCode = function() {
            var code = ($scope.form.code || '').trim();
            if (!code) {
                showError("Ingresá el código de acceso.");
                return;
            }
            $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
            $http({ method: 'GET', url: window.Native.apiBaseUrl() + '/user/accessCode/' + encodeURIComponent(code) })
                .then(function(r) {
                    if (r.data && r.data.google_id) {
                        enterWith(r.data.google_id, r.data.name);
                    } else {
                        $ionicLoading.hide();
                        showError("El código es incorrecto o venció. Generá uno nuevo desde la web.");
                    }
                }, function() {
                    $ionicLoading.hide();
                    showError("No pudimos validar el código. Revisá tu conexión.");
                });
        };

        $scope.loginWithGoogle = function() {
            $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
            window.Native.googleLogin().then(function(profile) {
                enterWith(profile.id, profile.name);
            }, function(err) {
                $ionicLoading.hide();
                console.log('Google login error', err);
                var msg = (err && err.message) || '';
                if (/cancel/i.test(msg)) return;
                showError("No se pudo ingresar con Google. Probá con el código de acceso.");
            });
        };

        $scope.openSettings = function() {
            window.Native.openExternal(window.APP_CONFIG.webAppUrl + '/#/settings');
        };
    });

})();
