/*
 * Capa fina sobre Capacitor para que el código AngularJS no dependa de Cordova.
 * Sin bundler: los plugins nativos se exponen en window.Capacitor.Plugins.
 */
(function () {
    var cap = window.Capacitor;
    var isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());

    function plugin(name) {
        return isNative && cap.Plugins ? cap.Plugins[name] : null;
    }

    var googleReady = null;

    window.Native = {
        isNative: isNative,

        apiBaseUrl: function () {
            // El backend tiene CORS abierto, así que se usa la URL absoluta también en el navegador.
            return window.APP_CONFIG.apiBaseUrl;
        },

        googleAvailable: function () {
            return isNative && !!plugin('SocialLogin') && !!window.APP_CONFIG.googleWebClientId;
        },

        googleLogin: function () {
            var SocialLogin = plugin('SocialLogin');
            if (!SocialLogin) return Promise.reject(new Error('Google Sign-In no disponible'));
            if (!googleReady) {
                googleReady = SocialLogin.initialize({
                    google: { webClientId: window.APP_CONFIG.googleWebClientId, mode: 'online' }
                });
            }
            return googleReady
                .then(function () { return SocialLogin.login({ provider: 'google', options: {} }); })
                .then(function (res) {
                    var profile = res && res.result && res.result.profile;
                    if (!profile || !profile.id) throw new Error('Google no devolvió el perfil');
                    return { id: profile.id, name: profile.name, email: profile.email, imageUrl: profile.imageUrl };
                });
        },

        googleLogout: function () {
            var SocialLogin = plugin('SocialLogin');
            if (!SocialLogin || !googleReady) return Promise.resolve();
            return SocialLogin.logout({ provider: 'google' }).catch(function () {});
        },

        openExternal: function (url) {
            var Browser = plugin('Browser');
            if (Browser) return Browser.open({ url: url });
            window.open(url, '_blank');
            return Promise.resolve();
        },

        notifications: {
            schedule: function (id, title, body, at) {
                var LN = plugin('LocalNotifications');
                if (!LN) return Promise.resolve(false);
                return LN.requestPermissions().then(function (perm) {
                    if (perm.display !== 'granted') return false;
                    return LN.schedule({
                        notifications: [{
                            id: id,
                            title: title,
                            body: body,
                            schedule: { at: at, allowWhileIdle: true }
                        }]
                    }).then(function () { return true; });
                });
            },
            cancel: function (id) {
                var LN = plugin('LocalNotifications');
                if (!LN) return Promise.resolve();
                return LN.cancel({ notifications: [{ id: id }] });
            }
        },

        isOnline: function () {
            return navigator.onLine !== false;
        }
    };

})();
