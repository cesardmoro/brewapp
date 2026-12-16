app.controller('FermentListCtrl', function ($scope, $rootScope, $state, $q, Fermentation, BrewHelper, onLanguageChange) {

    $scope.items = [];
    $scope.loading = false;
    $scope.offline = false;

    function googleId() { return $rootScope.user && $rootScope.user.google_id; }

    function build(list) {
        $scope.items = list.map(function (lite) {
            var full = Fermentation.cached(lite._id);
            var recipe = full || lite;
            return {
                recipe: recipe,
                status: Fermentation.status(recipe),
                last: Fermentation.lastReading(recipe),
                abv: Fermentation.currentAbv(recipe),
                hasFull: !!full
            };
        }).sort(function (a, b) {
            return (a.status.start || 0) - (b.status.start || 0);
        });
    }

    $scope.refresh = function () {
        $scope.loading = true;
        $scope.error = null;
        Fermentation.fetchRunning(googleId()).then(function (running) {
            build(running);
            // Completa cada receta con las lecturas del Tilt (no vienen en el listado).
            return $q.all(running.map(function (r) {
                return Fermentation.fetchFull(r._id, googleId()).catch(function () { return null; });
            })).then(function () { build(running); });
        }, function () {
            $scope.error = I18n.t('ferment.listError');
            build(Fermentation.runningFromCache());
        }).finally(function () {
            $scope.loading = false;
            $scope.$broadcast('scroll.refreshComplete');
        });
    };

    $scope.open = function (item) {
        $state.go('tabs.fermentDetail', { recipeId: item.recipe._id });
    };

    $scope.color = function (srm) { return BrewHelper.convertColor(srm); };

    onLanguageChange($scope, function () { build($scope.items.map(function (i) { return i.recipe; })); });

    $scope.$on('$ionicView.enter', function () {
        build(Fermentation.runningFromCache());
        if (!$scope.items.length || !$scope.items.every(function (i) { return i.hasFull; })) {
            $scope.refresh();
        }
    });
});

app.controller('FermentDetailCtrl', function ($scope, $rootScope, $state, $stateParams, $ionicPopup, $ionicLoading, Fermentation, BrewHelper, onLanguageChange) {

    var id = $stateParams.recipeId;
    $scope.reading = {};
    $scope.tiltUrl = Fermentation.tiltUrl(id);
    $scope.remindersOn = Fermentation.remindersOn(id);

    function googleId() { return $rootScope.user && $rootScope.user.google_id; }

    function render(recipe) {
        $scope.recipe = recipe;
        $scope.status = Fermentation.status(recipe);
        $scope.readings = Fermentation.readings(recipe);
        $scope.last = Fermentation.lastReading(recipe);
        $scope.abv = Fermentation.currentAbv(recipe);
        $scope.attenuation = Fermentation.apparentAttenuation(recipe);
        $scope.stable = Fermentation.isStable(recipe);
        $scope.recentReadings = $scope.readings.slice(-8).reverse();
    }

    $scope.refresh = function () {
        $scope.loading = true;
        Fermentation.fetchFull(id, googleId()).then(render, function () {
            $scope.error = I18n.t('ferment.detailError');
        }).finally(function () {
            $scope.loading = false;
            $scope.$broadcast('scroll.refreshComplete');
        });
    };

    $scope.saveReading = function () {
        var sg = parseFloat(String($scope.reading.sg || '').replace(',', '.'));
        if (sg > 1.2 && sg < 1200) sg = sg / 1000; // permite cargar "1012"
        if (!(sg > 0.98 && sg < 1.2)) {
            $ionicPopup.alert({ title: I18n.t('ferment.badSG'), template: I18n.t('ferment.badSGText'), okText: I18n.t('common.ok') });
            return;
        }
        var temp = $scope.reading.temp === undefined || $scope.reading.temp === null || $scope.reading.temp === '' ? null
            : parseFloat(String($scope.reading.temp).replace(',', '.'));
        $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
        Fermentation.addReading(id, sg.toFixed(3), temp).then(function () {
            $scope.reading = {};
            $scope.refresh();
        }, function () {
            $ionicPopup.alert({ title: I18n.t('ferment.saveFail'), template: I18n.t('common.checkConnection'), okText: I18n.t('common.ok') });
        }).finally(function () { $ionicLoading.hide(); });
    };

    $scope.toggleReminders = function () {
        if ($scope.remindersOn) {
            Fermentation.disableReminders(id);
            $scope.remindersOn = false;
            return;
        }
        Fermentation.enableReminders($scope.recipe).then(function (n) {
            $scope.remindersOn = n > 0;
            $ionicPopup.alert({
                title: n ? I18n.t('ferment.remindOn') : I18n.t('ferment.remindNone'),
                template: n ? I18n.t('ferment.remindText', { n: n }) : I18n.t('ferment.remindPast'),
                okText: I18n.t('common.done')
            });
        });
    };

    $scope.copyTilt = function () {
        var done = function () {
            $ionicPopup.alert({ title: I18n.t('ferment.copied'), template: I18n.t('ferment.copiedText'), okText: I18n.t('common.done') });
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText($scope.tiltUrl).then(done, done);
        } else {
            done();
        }
    };

    $scope.finish = function () {
        $ionicPopup.confirm({
            title: I18n.t('ferment.finish'),
            template: I18n.t('ferment.finishText', { name: $scope.recipe.NAME }),
            cancelText: I18n.t('common.cancel'),
            okText: I18n.t('ferment.finishOk')
        }).then(function (ok) {
            if (!ok) return;
            $ionicLoading.show({ template: '<ion-spinner></ion-spinner>' });
            Fermentation.setState(id, 'finished', googleId()).then(function () {
                Fermentation.disableReminders(id);
                var raw = window.localStorage.getItem('recipes');
                var list = raw ? JSON.parse(raw) : [];
                list.forEach(function (r) { if (r._id === id) r.state = 'finished'; });
                window.localStorage.setItem('recipes', angular.toJson(list));
                $state.go('tabs.ferment');
            }, function () {
                $ionicPopup.alert({ title: I18n.t('ferment.updateFail'), template: I18n.t('common.checkConnection'), okText: I18n.t('common.ok') });
            }).finally(function () { $ionicLoading.hide(); });
        });
    };

    $scope.openRecipe = function () {
        $state.go('tabs.recipeDetail', { recipeId: id });
    };

    $scope.color = function (srm) { return BrewHelper.convertColor(srm); };

    var cached = Fermentation.cached(id) || JSON.parse(window.localStorage.getItem('recipe-' + id) || 'null');
    if (cached) render(cached);
    onLanguageChange($scope, function () { if ($scope.recipe) render($scope.recipe); });
    $scope.refresh();
});
