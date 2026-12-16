/*
 * Vigila las cocciones en curso desde cualquier pantalla de la app.
 *
 * - Alarma dentro de la app: con la app abierta suena y vibra en cada adición
 *   y al terminar cada timer, sin depender de las notificaciones de Android.
 * - Barra "Cocción en curso": muestra los timers activos aunque salgas del
 *   modo cocción, y te lleva de vuelta con un toque.
 *
 * El progreso de cada cocción vive en localStorage ('brewday-<id>', lo escribe
 * BrewDayCtrl). Lo que ya sonó se guarda aparte ('brewday-fired-<id>') para no
 * pisarse con el controlador ni volver a sonar después de reabrir la app.
 */
app.factory('BrewAlarm', function ($interval) {
    var ctx = null, loop = null;

    function unlock() {
        try {
            ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
            if (ctx.state === 'suspended') ctx.resume();
        } catch (e) { ctx = null; }
    }
    function beep(t0, freq, dur) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'square';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + dur + 0.05);
    }
    function pattern() {
        if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 700]);
        if (!ctx) return;
        var t = ctx.currentTime + 0.05;
        [0, 0.22, 0.44].forEach(function (d) { beep(t + d, 988, 0.16); });
        beep(t + 0.75, 1319, 0.4);
    }
    function stop() {
        if (loop) { $interval.cancel(loop); loop = null; }
        if (navigator.vibrate) navigator.vibrate(0);
    }
    // Suena cada 2,5 s durante un minuto o hasta que tocás "Listo".
    function start() {
        unlock();
        stop();
        pattern();
        var n = 0;
        loop = $interval(function () { if (++n >= 24) { stop(); return; } pattern(); }, 2500);
    }
    return { unlock: unlock, start: start, stop: stop };
});

app.factory('BrewMonitor', function (BrewDay, Fermentation, $rootScope) {
    var stepsCache = {};
    $rootScope.$on('languageChanged', function () { stepsCache = {}; });

    function firedKey(id) { return 'brewday-fired-' + id; }
    function loadFired(id) { return JSON.parse(window.localStorage.getItem(firedKey(id)) || '{}'); }
    function saveFired(id, f) { window.localStorage.setItem(firedKey(id), JSON.stringify(f)); }

    function recipeFor(id) {
        return Fermentation.cached(id) || JSON.parse(window.localStorage.getItem('recipe-' + id) || 'null');
    }
    function stepsFor(id) {
        if (!stepsCache[id]) {
            var r = recipeFor(id);
            if (!r) return null;
            stepsCache[id] = { name: r.NAME, steps: BrewDay.build(r) };
        }
        return stepsCache[id];
    }

    // Marca como "ya sonó" lo que vence antes de 'until' (p. ej. el lúpulo de 60' al arrancar el hervor).
    function markUpTo(id, stepIdx, end, until) {
        var info = stepsFor(id);
        if (!info) return;
        var step = info.steps[stepIdx], f = loadFired(id);
        (step.additions || []).forEach(function (a, k) {
            if (end - a.at * 60000 <= until) f[step.key + ':a' + k] = true;
        });
        saveFired(id, f);
    }

    function clearStep(id, stepKey) {
        var f = loadFired(id);
        Object.keys(f).forEach(function (k) { if (k.indexOf(stepKey + ':') === 0) delete f[k]; });
        saveFired(id, f);
    }

    function clearAll(id) { window.localStorage.removeItem(firedKey(id)); delete stepsCache[id]; }

    function brewIds() {
        var ids = [];
        for (var i = 0; i < window.localStorage.length; i++) {
            var k = window.localStorage.key(i);
            if (/^brewday-/.test(k) && !/^brewday-(fired|sparge)/.test(k)) ids.push(k.substr(8));
        }
        return ids;
    }

    // Revisa todas las cocciones: devuelve lo que vence ahora y los timers activos.
    // fire=false (app en segundo plano): solo calcula, no marca nada como sonado.
    function scan(now, fire) {
        var due = [], active = [];
        brewIds().forEach(function (id) {
            var state;
            try { state = JSON.parse(window.localStorage.getItem('brewday-' + id)); } catch (e) { return; }
            if (!state || !state.timers || !Object.keys(state.timers).length) return;
            var info = stepsFor(id);
            if (!info) return;
            var fired = loadFired(id), changed = false;
            var brew = { id: id, name: info.name, timers: [] };
            info.steps.forEach(function (step, idx) {
                var end = state.timers[step.key];
                if (!end) return;
                var done = end <= now;
                brew.timers.push({ label: step.timer ? step.timer.label : step.title, end: end, done: done });
                (step.additions || []).forEach(function (a, k) {
                    var at = end - a.at * 60000, key = step.key + ':a' + k;
                    if (fire && at <= now && !fired[key]) {
                        fired[key] = true; changed = true;
                        due.push({ recipeId: id, name: info.name, late: now - at, notif: BrewDay.notifId(idx, k + 1),
                                   title: I18n.t('alarm.add', { name: a.name }), detail: a.amount.split(' · ')[0] + ' · ' + a.kind, tech: a.tech });
                    }
                });
                var ek = step.key + ':end';
                if (fire && done && !fired[ek]) {
                    fired[ek] = true; changed = true;
                    due.push({ recipeId: id, name: info.name, late: now - end, notif: BrewDay.notifId(idx),
                               title: I18n.t('alarm.done', { timer: step.timer ? step.timer.label : step.title }), detail: I18n.t('alarm.next') });
                }
            });
            if (changed) saveFired(id, fired);
            if (brew.timers.length) active.push(brew);
        });
        return { due: due, active: active };
    }

    return { scan: scan, markUpTo: markUpTo, clearStep: clearStep, clearAll: clearAll, forget: function (id) { delete stepsCache[id]; } };
});

app.run(function ($rootScope, $interval, $state, BrewMonitor, BrewAlarm) {
    var N = window.Native.notifications;
    function pad(x) { return (x < 10 ? '0' : '') + x; }
    function fmt(ms) {
        var t = Math.max(0, Math.round(ms / 1000));
        var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
        return (h ? h + ':' + pad(m) : m) + ':' + pad(s);
    }

    $rootScope.$on('$stateChangeSuccess', function (e, to) { $rootScope.onBrewday = to.name === 'tabs.brewday'; });

    $rootScope.openBrew = function (id) {
        $state.go('tabs.brewday', { recipeId: id });
    };

    $rootScope.ackBrewAlarm = function (open) {
        BrewAlarm.stop();
        var id = $rootScope.brewAlarm && $rootScope.brewAlarm.recipeId;
        $rootScope.brewAlarm = null;
        if (open && id) $rootScope.openBrew(id);
    };

    function check() {
        var now = Date.now();
        var visible = document.visibilityState !== 'hidden';
        // En segundo plano no se marca nada: avisa Android y, al volver, se muestra acá.
        var res = BrewMonitor.scan(now, visible);

        // Barra global: la primera cocción con timers.
        var b = res.active[0];
        if (b) {
            var running = b.timers.filter(function (t) { return !t.done; }).sort(function (x, y) { return x.end - y.end; });
            var t = running[0];
            $rootScope.activeBrew = { id: b.id, name: b.name, label: t ? t.label : b.timers[0].label, left: t ? fmt(t.end - now) : I18n.t('common.ready'), done: !t };
        } else {
            $rootScope.activeBrew = null;
        }

        // Hasta 2 min tarde suena; hasta 30 min se muestra sin sonar; más viejo, solo se marca.
        var shown = res.due.filter(function (d) { return d.late < 30 * 60000; });
        if (!shown.length) return;
        var fresh = shown.filter(function (d) { return d.late < 120000; });
        var items = ($rootScope.brewAlarm && $rootScope.brewAlarm.items || []).concat(shown);
        $rootScope.brewAlarm = {
            recipeId: shown[0].recipeId,
            name: shown[0].name,
            title: fresh.length ? I18n.t('alarm.now') : I18n.t('alarm.missed'),
            items: items
        };
        // La notificación del sistema ya no hace falta: ya lo estás viendo.
        N.cancel(shown.map(function (d) { return d.notif; }));
        if (fresh.length) BrewAlarm.start();
    }

    // Hace lugar arriba para la barra para que no tape el contenido.
    $rootScope.$watch(function () { return !!($rootScope.activeBrew && !$rootScope.onBrewday && $rootScope.loginSuccess); }, function (on) {
        document.body.classList.toggle('bom-has-brewbar', on);
    });

    $interval(check, 1000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') $rootScope.$applyAsync(check); });
});
