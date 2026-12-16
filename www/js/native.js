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
            // Solo en el navegador (desarrollo): ?api=http://localhost:3000 apunta a otro backend.
            if (!isNative) {
                var m = /[?&]api=([^&#]+)/.exec(window.location.search);
                if (m) window.localStorage.setItem('dev-api', decodeURIComponent(m[1]));
                var dev = window.localStorage.getItem('dev-api');
                if (dev) return dev.replace(/\/$/, '');
            }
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
                    return { id: profile.id, name: profile.name, email: profile.email, imageUrl: profile.imageUrl, idToken: res.result.idToken || null };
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

        // Abre la app de correo con el mensaje listo; lo envía la persona.
        composeMail: function (to, subject, body) {
            window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) +
                '&body=' + encodeURIComponent(body);
        },

        /*
         * Avisos locales: los programa Android (AlarmManager) en el teléfono, no son push
         * ni pasan por ningún servidor. Llegan con la app minimizada, cerrada o el teléfono
         * bloqueado. Para que lleguen al minuto exacto Android 12+ pide el permiso
         * "Alarmas y recordatorios"; sin él, Android puede demorarlos varios minutos.
         */
        notifications: (function () {
            var channelsReady = null, channelsLanguage = null;
            var exactCache = null;

            function LN() { return plugin('LocalNotifications'); }

            function ensureChannels() {
                var ln = LN();
                if (!ln || !ln.createChannel) return Promise.resolve();
                // Crear un canal que ya existe solo le actualiza el nombre: así sigue al idioma elegido.
                if (!channelsReady || channelsLanguage !== I18n.language()) {
                    channelsLanguage = I18n.language();
                    channelsReady = Promise.all([
                        ln.createChannel({ id: 'brew-alerts', name: I18n.t('channel.alerts'), description: I18n.t('channel.alertsInfo'), importance: 5, visibility: 1, vibration: true }),
                        ln.createChannel({ id: 'brew-status', name: I18n.t('channel.status'), description: I18n.t('channel.statusInfo'), importance: 2, visibility: 1, vibration: false })
                    ]).catch(function () {});
                }
                return channelsReady;
            }

            function exactGranted() {
                var ln = LN();
                if (!ln || !ln.checkExactNotificationSetting) return Promise.resolve(true);
                return ln.checkExactNotificationSetting()
                    .then(function (r) { exactCache = r.exact_alarm === 'granted'; return exactCache; })
                    .catch(function () { return true; });
            }

            function ready() {
                var ln = LN();
                if (!ln) return Promise.resolve(false);
                return ln.requestPermissions().then(function (perm) {
                    if (perm.display !== 'granted') return false;
                    return ensureChannels().then(function () { return true; });
                });
            }

            // items: [{id, title, body, at}]. Una sola llamada para no repetir pedidos de permiso.
            function scheduleMany(items) {
                var ln = LN();
                if (!ln || !items.length) return Promise.resolve(false);
                return ready().then(function (ok) {
                    if (!ok) return false;
                    return exactGranted().then(function (exact) {
                        return ln.schedule({
                            notifications: items.map(function (it) {
                                return {
                                    id: it.id, title: it.title, body: it.body,
                                    channelId: 'brew-alerts',
                                    extra: it.extra || null,
                                    // Si no hay permiso de alarmas exactas no se marca como exacta:
                                    // así el plugin no abre Ajustes en cada aviso (lo pedimos nosotros).
                                    isExactNotification: exact,
                                    schedule: { at: it.at, allowWhileIdle: true }
                                };
                            })
                        }).then(function () { return true; });
                    });
                });
            }

            return {
                exactGranted: exactGranted,
                // {native, display: 'granted'|'denied'|'prompt'..., exact: bool}
                permissionStatus: function () {
                    var ln = LN();
                    if (!ln) return Promise.resolve({ native: false, display: 'granted', exact: true });
                    return ln.checkPermissions().then(function (p) {
                        return exactGranted().then(function (ex) { return { native: true, display: p.display, exact: ex }; });
                    }).catch(function () { return { native: true, display: 'granted', exact: true }; });
                },
                requestDisplay: function () {
                    var ln = LN();
                    if (!ln) return Promise.resolve({ display: 'granted' });
                    return ln.requestPermissions().catch(function () { return { display: 'denied' }; });
                },
                lastExact: function () { return exactCache; },
                openExactSettings: function () {
                    var ln = LN();
                    if (!ln || !ln.changeExactNotificationSetting) return Promise.resolve(true);
                    return ln.changeExactNotificationSetting()
                        .then(function (r) { exactCache = r.exact_alarm === 'granted'; return exactCache; })
                        .catch(function () { return false; });
                },
                schedule: function (id, title, body, at) {
                    return scheduleMany([{ id: id, title: title, body: body, at: at }]);
                },
                scheduleMany: scheduleMany,
                // Notificación silenciosa inmediata con el estado del timer.
                status: function (id, title, body, extra) {
                    var ln = LN();
                    if (!ln) return Promise.resolve(false);
                    return ready().then(function (ok) {
                        if (!ok) return false;
                        return ln.schedule({
                            notifications: [{ id: id, title: title, body: body, channelId: 'brew-status', ongoing: false, autoCancel: true, isExactNotification: false, extra: extra || null }]
                        }).then(function () { return true; });
                    });
                },
                // Al tocar una notificación con extra.recipeId se abre esa cocción.
                onOpen: function (fn) {
                    var ln = LN();
                    if (!ln || !ln.addListener) return;
                    ln.addListener('localNotificationActionPerformed', function (ev) {
                        var extra = ev && ev.notification && ev.notification.extra;
                        if (extra) fn(extra);
                    });
                },
                cancel: function (ids) {
                    var ln = LN();
                    if (!ln) return Promise.resolve();
                    ids = [].concat(ids).filter(function (x) { return x !== undefined && x !== null; });
                    if (!ids.length) return Promise.resolve();
                    return ln.cancel({ notifications: ids.map(function (id) { return { id: id }; }) }).catch(function () {});
                }
            };
        })(),

        isOnline: function () {
            return navigator.onLine !== false;
        }
    };

})();
