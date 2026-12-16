app.controller('BrewDayCtrl', function ($scope, $rootScope, $stateParams, $state, $interval, $ionicPopup, BrewDay, Fermentation, BrewMonitor, BrewAlarm, onLanguageChange) {

    var id = $stateParams.recipeId;
    var recipe = Fermentation.cached(id) || JSON.parse(window.localStorage.getItem('recipe-' + id) || 'null') || $rootScope.recipe;
    var N = window.Native.notifications;

    if (!recipe) {
        $ionicPopup.alert({ title: I18n.t('brew.noRecipeTitle'), template: I18n.t('brew.noRecipeText'), okText: I18n.t('common.back') })
            .then(function () { $state.go('tabs.recipe'); });
        return;
    }

    // La receta queda guardada en el teléfono: el modo cocción y sus alarmas funcionan sin conexión.
    if (!window.localStorage.getItem('recipe-' + id)) {
        var copy = angular.copy(recipe);
        copy.download_date = copy.download_date || new Date();
        try { window.localStorage.setItem('recipe-' + id, angular.toJson(copy)); } catch (e) {}
    }
    BrewMonitor.forget(id);

    $scope.recipe = recipe;
    $scope.steps = BrewDay.build(recipe);
    $scope.state = BrewDay.load(id);
    $scope.state.methods = $scope.state.methods || {};
    $scope.state.timerStarts = $scope.state.timerStarts || {};
    if ($scope.state.step >= $scope.steps.length) $scope.state.step = 0;

    function persist() { BrewDay.save(id, $scope.state); }
    function pad(x) { return (x < 10 ? '0' : '') + x; }
    function fmt(ms) {
        var t = Math.max(0, Math.round(ms / 1000));
        var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
        return (h ? h + ':' + pad(m) : m) + ':' + pad(s);
    }
    function clock(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

    $scope.current = function () { return $scope.steps[$scope.state.step]; };

    $scope.go = function (i) {
        if (i < 0 || i >= $scope.steps.length) return;
        $scope.state.step = i;
        persist();
        tick();
    };

    // ---- Método (lavado) ----
    var METHOD_PREF = 'brewday-sparge-method';
    $scope.method = function (step) {
        if (!step.methods) return null;
        var key = $scope.state.methods[step.key] || window.localStorage.getItem(METHOD_PREF) || step.methods[0].key;
        return step.methods.filter(function (m) { return m.key === key; })[0] || step.methods[0];
    };
    $scope.setMethod = function (step, key) {
        $scope.state.methods[step.key] = key;
        window.localStorage.setItem(METHOD_PREF, key);
        persist();
    };

    // ---- Notificaciones ----
    // Por paso: +0 fin del timer, +1..+48 adiciones, +49 estado "en curso".
    var notifId = BrewDay.notifId;
    function statusId(stepIdx) { return notifId(stepIdx, 49); }
    function stepIds(idx) {
        var s = $scope.steps[idx], ids = [notifId(idx), statusId(idx)];
        (s.additions || []).forEach(function (a, k) { ids.push(notifId(idx, k + 1)); });
        return ids;
    }
    var extra = { route: 'brewday', recipeId: id };

    function nextAddition(step, end, now) {
        if (!step.additions) return null;
        var minsLeft = (end - now) / 60000;
        return step.additions.filter(function (a) { return a.at < minsLeft; })[0] || null;
    }

    function statusBody(step, end, now) {
        var body = I18n.t('brew.endsAt', { h: clock(end) });
        var next = nextAddition(step, end, now);
        if (next) body += ' · ' + I18n.t('brew.nextAt', { name: next.name + ' ' + next.amount.split(' · ')[0], h: clock(end - next.at * 60000) });
        return body;
    }

    function postStatus(idx) {
        var step = $scope.steps[idx], end = $scope.state.timers[step.key];
        if (!end || end <= Date.now()) return;
        N.status(statusId(idx), '⏱ ' + I18n.t('brew.timerRunning', { timer: step.timer.label }) + ' · ' + recipe.NAME, statusBody(step, end, Date.now()), extra);
    }

    // Una sola vez: explicar el permiso de alarmas exactas antes de que Android lo pida.
    function ensureExact() {
        if (!window.Native.isNative) return Promise.resolve();
        return N.exactGranted().then(function (ok) {
            if (ok || window.localStorage.getItem('exact-asked')) return;
            window.localStorage.setItem('exact-asked', '1');
            return $ionicPopup.confirm({
                title: I18n.t('perm.exactTitle'),
                template: I18n.t('perm.exactText'),
                cancelText: I18n.t('perm.notNow'),
                okText: I18n.t('perm.enable')
            }).then(function (go) { if (go) return N.openExactSettings(); });
        });
    }

    // ---- Timer del paso ----
    $scope.startTimer = function () {
        var step = $scope.current();
        if (!step.timer) return;
        var idx = $scope.state.step;
        BrewAlarm.unlock(); // el audio se habilita con el toque del usuario
        var start = Date.now();
        var end = start + step.timer.minutes * 60000;
        $scope.state.timers[step.key] = end;
        $scope.state.timerStarts[step.key] = start;
        persist();
        BrewMonitor.clearStep(id, step.key);
        BrewMonitor.markUpTo(id, idx, end, start + 1000); // lo que va "al arrancar" no suena
        tick();

        ensureExact().then(function () {
            var items = [{ id: notifId(idx), title: I18n.t('brew.timerDone', { name: recipe.NAME, timer: step.timer.label.toLowerCase() }), body: I18n.t('alarm.next'), at: new Date(end), extra: extra }];
            (step.additions || []).forEach(function (a, k) {
                var at = end - a.at * 60000;
                if (at > Date.now() + 5000) {
                    items.push({ id: notifId(idx, k + 1), title: I18n.t('alarm.add', { name: a.name }) + ' · ' + a.amount.split(' · ')[0], body: a.kind + ' · ' + I18n.t('brew.boilLeft', { n: a.at }), at: new Date(at), extra: extra });
                }
            });
            N.scheduleMany(items);
            postStatus(idx);
        });
    };

    function stopAt(idx) {
        var step = $scope.steps[idx];
        delete $scope.state.timers[step.key];
        delete $scope.state.timerStarts[step.key];
        delete lastNext[idx];
        BrewMonitor.clearStep(id, step.key);
        N.cancel(stepIds(idx));
    }

    $scope.stopTimer = function (idx) {
        stopAt(idx === undefined ? $scope.state.step : idx);
        persist();
        tick();
    };

    var lastNext = {};
    function tick() {
        var now = Date.now();
        var step = $scope.current();

        // Timers de todos los pasos (para la barra de "en curso").
        $scope.running = [];
        $scope.steps.forEach(function (s, idx) {
            var end = $scope.state.timers[s.key];
            if (!end) return;
            var done = end <= now;
            if (done && lastNext[idx] !== 'done') { lastNext[idx] = 'done'; N.cancel(statusId(idx)); }
            if (!done && s.additions) {
                var nx = nextAddition(s, end, now), key = nx ? nx.name + nx.at : 'none';
                if (lastNext[idx] !== undefined && lastNext[idx] !== key) postStatus(idx);
                lastNext[idx] = key;
            }
            $scope.running.push({ idx: idx, label: s.timer.label, icon: s.icon, done: done, left: done ? I18n.t('common.ready') : fmt(end - now), current: idx === $scope.state.step });
        });

        var end = step && $scope.state.timers[step.key];
        $scope.view = { running: false, done: false, left: step && step.timer ? fmt(step.timer.minutes * 60000) : null, pct: 0 };
        if (end) {
            var total = step.timer.minutes * 60000;
            var started = $scope.state.timerStarts[step.key] || (end - total);
            $scope.view.running = end > now;
            $scope.view.done = end <= now;
            $scope.view.left = fmt(end - now);
            $scope.view.pct = Math.min(100, Math.round((1 - (end - now) / total) * 100));
            $scope.view.startClock = clock(started);
            $scope.view.endClock = clock(end);
            $scope.view.elapsed = fmt(Math.min(total, now - started));
            if (step.additions) {
                var minsLeft = (end - now) / 60000;
                step.additions.forEach(function (a) {
                    a.due = minsLeft <= a.at;
                    a.clock = clock(end - a.at * 60000);
                    a.inLabel = a.due ? (a.at - minsLeft < 1 ? I18n.t('alarm.now') : I18n.t('brew.added')) : I18n.t('brew.inTime', { t: fmt((minsLeft - a.at) * 60000) });
                });
                var nx = nextAddition(step, end, now);
                $scope.view.next = nx ? { name: nx.name, amount: nx.amount.split(' · ')[0], inLabel: fmt((minsLeft - nx.at) * 60000), clock: nx.clock } : null;
            }
        } else if (step && step.additions) {
            step.additions.forEach(function (a) { a.due = false; a.inLabel = null; a.clock = null; });
        }
    }

    $scope.isTiming = function (s) {
        var end = $scope.state.timers[s.key];
        return !!end && end > Date.now();
    };

    var ticker = $interval(tick, 1000);
    $scope.$on('$destroy', function () { $interval.cancel(ticker); });

    // ---- Permisos de avisos ----
    function checkPerm() {
        N.permissionStatus().then(function (p) { $scope.$applyAsync(function () { $scope.perm = p.native ? p : null; }); });
    }
    $scope.fixPerm = function () {
        var p = $scope.perm;
        if (!p) return;
        if (p.display !== 'granted') {
            N.requestDisplay().then(function (r) {
                if (r.display !== 'granted') {
                    $ionicPopup.alert({
                        title: I18n.t('perm.offTitle'),
                        template: I18n.t('perm.offText'),
                        okText: I18n.t('common.ok')
                    });
                }
                checkPerm();
            });
        } else if (!p.exact) {
            N.openExactSettings().then(checkPerm);
        }
    };
    function onVisible() { if (document.visibilityState === 'visible') checkPerm(); }
    document.addEventListener('visibilitychange', onVisible);
    $scope.$on('$destroy', function () { document.removeEventListener('visibilitychange', onVisible); });
    $scope.$on('$ionicView.enter', checkPerm);
    checkPerm();

    // ---- Checklist ----
    $scope.toggleCheck = function (stepKey, i) {
        var k = stepKey + ':' + i;
        $scope.state.checks[k] = !$scope.state.checks[k];
        persist();
    };
    $scope.isChecked = function (stepKey, i) { return !!$scope.state.checks[stepKey + ':' + i]; };

    function cancelAll() {
        $scope.steps.forEach(function (s, idx) { N.cancel(stepIds(idx)); });
    }

    $scope.finish = function () {
        $ionicPopup.confirm({
            title: I18n.t('brew.finishTitle'),
            template: I18n.t('brew.finishText'),
            cancelText: I18n.t('brew.stay'),
            okText: I18n.t('brew.finish')
        }).then(function (ok) {
            if (!ok) return;
            cancelAll();
            BrewDay.clear(id);
            BrewMonitor.clearAll(id);
            $state.go('tabs.recipeDetail', { recipeId: id });
        });
    };

    $scope.reset = function () {
        $ionicPopup.confirm({ title: I18n.t('brew.reset'), template: I18n.t('brew.resetText'), cancelText: I18n.t('common.no'), okText: I18n.t('brew.reset') })
            .then(function (ok) {
                if (!ok) return;
                cancelAll();
                lastNext = {};
                BrewDay.clear(id);
                BrewMonitor.clearAll(id);
                $scope.state = BrewDay.load(id);
                $scope.state.methods = {};
                $scope.state.timerStarts = {};
                tick();
            });
    };

    // Los pasos llevan los textos armados: se rearman en el idioma nuevo (los timers y los tildes se guardan aparte).
    onLanguageChange($scope, function () { $scope.steps = BrewDay.build(recipe); tick(); });

    tick();
});

// Tocar un aviso de cocción abre esa cocción.
app.run(function ($state, $timeout) {
    window.Native.notifications.onOpen(function (extra) {
        if (extra.route === 'brewday' && extra.recipeId) {
            $timeout(function () { $state.go('tabs.brewday', { recipeId: extra.recipeId }); });
        }
    });
});
