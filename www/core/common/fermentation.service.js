/*
 * Lógica de fermentación, alineada con la web (DashboardCtrl.currentState):
 * - recipe.fermentation.estimateDate = fecha de inicio de la fermentación.
 * - recipe.fermentation.stages[] = etapas con duración en 'Dias' u 'Horas'.
 * - recipe.tiltValues[] = lecturas {date, sg, temp} (Tilt o carga manual vía /tilt/:id).
 */
app.factory('Fermentation', function ($http, $q) {

    var DAY = 24 * 60 * 60 * 1000;
    var HOUR = 60 * 60 * 1000;
    var CACHE_PREFIX = 'ferment-';

    function stageMs(stage) {
        var d = parseFloat(stage.duration) || 0;
        return stage.durationMode === 'Horas' ? d * HOUR : d * DAY;
    }

    function actionLabel(stage) {
        if (!stage) return '';
        if (stage.action && stage.action !== 'Otro') return T(stage.action);
        return stage.title || I18n.t('stage.generic');
    }

    /**
     * Calcula en qué punto de la fermentación está la receta.
     */
    function status(recipe, now) {
        now = now || Date.now();
        var f = recipe && recipe.fermentation;
        var stages = (f && f.stages) || [];
        var res = {
            hasPlan: !!(f && f.estimateDate && stages.length),
            started: false,
            finished: false,
            stages: [],
            progress: 0
        };
        if (!res.hasPlan) return res;

        var start = new Date(f.estimateDate).getTime();
        var cursor = start;
        stages.forEach(function (stage, i) {
            var from = cursor;
            var to = cursor + stageMs(stage);
            cursor = to;
            res.stages.push({
                index: i,
                title: stage.title || I18n.t('stage.n', { n: i + 1 }),
                action: actionLabel(stage),
                rawAction: stage.action,
                transferring: stage.transferring,
                temperature: stage.temperature,
                temperatureEnd: stage.temperatureEnd,
                duration: stage.duration,
                durationMode: stage.durationMode || 'Dias',
                from: new Date(from),
                to: new Date(to),
                done: now >= to,
                current: now >= from && now < to
            });
        });

        var end = cursor;
        res.start = new Date(start);
        res.end = new Date(end);
        res.started = now >= start;
        res.finished = now >= end;
        res.totalDays = Math.max(1, Math.round((end - start) / DAY));
        res.day = res.started ? Math.min(res.totalDays, Math.floor((now - start) / DAY) + 1) : 0;
        res.progress = res.started ? Math.min(100, Math.round((now - start) / (end - start) * 100)) : 0;
        res.daysToStart = res.started ? 0 : Math.ceil((start - now) / DAY);

        for (var i = 0; i < res.stages.length; i++) {
            if (res.stages[i].current) { res.current = res.stages[i]; break; }
        }
        // Próxima acción: el inicio de la siguiente etapa (dry hop, trasvase, cold crash...)
        for (var j = 0; j < res.stages.length; j++) {
            if (res.stages[j].from.getTime() > now) { res.next = res.stages[j]; break; }
        }
        if (res.current && res.current.transferring && !res.next) {
            res.next = { action: I18n.t('ferment.package'), from: res.current.to };
        }
        return res;
    }

    function readings(recipe) {
        return ((recipe && recipe.tiltValues) || [])
            .filter(function (r) { return r && r.date && (r.sg || r.temp); })
            .map(function (r) {
                return { date: new Date(r.date), sg: r.sg ? parseFloat(r.sg) : null, temp: (r.temp === null || r.temp === undefined) ? null : parseFloat(r.temp) };
            })
            .sort(function (a, b) { return a.date - b.date; });
    }

    function lastReading(recipe) {
        var r = readings(recipe);
        return r.length ? r[r.length - 1] : null;
    }

    /** ABV aparente a partir de la OG de la receta y la última densidad medida. */
    function currentAbv(recipe) {
        var last = lastReading(recipe);
        var og = parseFloat(recipe && recipe.OG);
        if (!last || !last.sg || !og) return null;
        return Math.max(0, (og - last.sg) * 131.25);
    }

    function apparentAttenuation(recipe) {
        var last = lastReading(recipe);
        var og = parseFloat(recipe && recipe.OG);
        if (!last || !last.sg || !og || og <= 1) return null;
        return Math.max(0, Math.min(100, (og - last.sg) / (og - 1) * 100));
    }

    /** Densidad estable: 3 lecturas en las últimas 48 h con diferencia < 0.002. */
    function isStable(recipe) {
        var r = readings(recipe).filter(function (x) { return x.sg; });
        var since = Date.now() - 2 * DAY;
        var recent = r.filter(function (x) { return x.date.getTime() >= since; });
        if (recent.length < 3) return false;
        var sgs = recent.map(function (x) { return x.sg; });
        return Math.max.apply(null, sgs) - Math.min.apply(null, sgs) < 0.002;
    }

    function cache(recipe) {
        if (recipe && recipe._id) {
            recipe.download_date = new Date();
            window.localStorage.setItem(CACHE_PREFIX + recipe._id, angular.toJson(recipe));
        }
    }

    function cached(id) {
        var raw = window.localStorage.getItem(CACHE_PREFIX + id);
        return raw ? JSON.parse(raw) : null;
    }

    function api(path) { return window.Native.apiBaseUrl() + path; }

    /** Descarga la receta completa (incluye tiltValues) y la guarda para uso offline. */
    function fetchFull(id, googleId) {
        return $http.get(api('/recipe/' + id), { params: { google_id: googleId }, timeout: 30000 })
            .then(function (r) {
                if (!r.data || !r.data._id) return $q.reject({ notFound: true });
                cache(r.data);
                window.localStorage.setItem('recipe-' + r.data._id, angular.toJson(r.data));
                return r.data;
            });
    }

    /** Lista de recetas del usuario con estado 'running' (usa el listado liviano). */
    function fetchRunning(googleId) {
        return $http.get(api('/recipe'), { params: { google_id: googleId }, timeout: 30000 })
            .then(function (r) {
                var list = r.data || [];
                window.localStorage.setItem('recipes', angular.toJson(list));
                return list.filter(function (x) { return x.state === 'running'; });
            });
    }

    function runningFromCache() {
        var raw = window.localStorage.getItem('recipes');
        var list = raw ? JSON.parse(raw) : [];
        return list.filter(function (x) { return x.state === 'running'; });
    }

    /**
     * Carga una lectura manual usando el mismo endpoint que el Tilt.
     * El backend espera la temperatura en °F (la convierte a °C).
     */
    function addReading(recipeId, sg, tempC) {
        var body = { SG: String(sg), Beer: 'manual', Comment: 'Carga manual desde la app' };
        if (tempC !== null && tempC !== undefined && tempC !== '') {
            body.Temp = String(parseFloat(tempC) * 9 / 5 + 32);
        }
        return $http.post(api('/tilt/' + recipeId), body, { timeout: 30000 });
    }

    function tiltUrl(recipeId) {
        return window.APP_CONFIG.apiBaseUrl + '/tilt/' + recipeId;
    }

    function setState(recipeId, state, googleId) {
        return $http.post(api('/recipe/state_' + recipeId), null, { params: { state: state, google_id: googleId }, timeout: 30000 });
    }

    // ----- Recordatorios (notificaciones locales por etapa) -----
    function reminderKey(id) { return 'ferment-reminders-' + id; }

    function remindersOn(id) {
        return !!window.localStorage.getItem(reminderKey(id));
    }

    function notificationId(recipeId, idx) {
        var h = 0;
        for (var i = 0; i < recipeId.length; i++) { h = ((h << 5) - h + recipeId.charCodeAt(i)) | 0; }
        return Math.abs(h % 1000000) * 100 + idx;
    }

    function enableReminders(recipe) {
        var st = status(recipe);
        var now = Date.now();
        var ids = [];
        var jobs = [];
        st.stages.forEach(function (s, i) {
            if (s.from.getTime() > now && i > 0) {
                var id = notificationId(recipe._id, i);
                ids.push(id);
                jobs.push(window.Native.notifications.schedule(id, recipe.NAME + ': ' + s.action,
                    I18n.t('ferment.stageStarts', { stage: s.title }) + (s.temperature ? ' ' + I18n.t('ferment.atTemp', { temp: s.temperature }) : ''), s.from));
            }
        });
        var endId = notificationId(recipe._id, 99);
        if (st.end && st.end.getTime() > now) {
            ids.push(endId);
            jobs.push(window.Native.notifications.schedule(endId, I18n.t('ferment.endTitle', { name: recipe.NAME }),
                I18n.t('ferment.endText'), st.end));
        }
        window.localStorage.setItem(reminderKey(recipe._id), JSON.stringify(ids));
        return $q.all(jobs).then(function () { return ids.length; });
    }

    function disableReminders(recipeId) {
        var raw = window.localStorage.getItem(reminderKey(recipeId));
        var ids = raw ? JSON.parse(raw) : [];
        ids.forEach(function (id) { window.Native.notifications.cancel(id); });
        window.localStorage.removeItem(reminderKey(recipeId));
    }

    return {
        status: status,
        readings: readings,
        lastReading: lastReading,
        currentAbv: currentAbv,
        apparentAttenuation: apparentAttenuation,
        isStable: isStable,
        cached: cached,
        fetchFull: fetchFull,
        fetchRunning: fetchRunning,
        runningFromCache: runningFromCache,
        addReading: addReading,
        tiltUrl: tiltUrl,
        setState: setState,
        remindersOn: remindersOn,
        enableReminders: enableReminders,
        disableReminders: disableReminders
    };
});
