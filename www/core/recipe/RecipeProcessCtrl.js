/*
 * Edición del proceso dentro del editor de recetas: agua, macerado, hervido, fermentación, embotellado y otros datos.
 * Se abre desde RecipeEditorCtrl ($scope.openProcess) y trabaja sobre la misma $scope.recipe: todo cambio llama
 * a touch(), que recalcula $scope.flow y guarda el borrador. Los cálculos están en core/common/recipe-process.service.js.
 */
app.controller('RecipeProcessCtrl', function ($scope, $rootScope, Recipe, User, RecipeProcess) {
    var P = RecipeProcess;
    var SALT_NAMES = { CaSO4: 'CaSO₄', CaCl2: 'CaCl₂', MgSO4: 'MgSO₄', NaCl: 'NaCl', NaHCO3: 'NaHCO₃', CaCO3: 'CaCO₃' };

    $scope.ions = P.IONS;
    $scope.salts = P.SALTS.map(function (key) { return { key: key, formula: SALT_NAMES[key] }; });

    function touch() { $scope.touch(); }

    // Filas que se abren para editar: una sola a la vez.
    $scope.toggle = function (item) { $scope.proc.row = $scope.proc.row === item ? null : item; };
    $scope.moveItem = function (list, item, by) { P.move(list, item, by); touch(); };
    $scope.removeItem = function (list, item) {
        list.splice(list.indexOf(item), 1);
        $scope.proc.row = null;
        touch();
    };

    // ---------- Agua ----------

    $scope.useTotalWater = function () { $scope.recipe.water.liters = Math.round(P.totalWater($scope.recipe)); touch(); };
    $scope.pickProfile = function (side) {
        $scope.openPicker('water', function (report) {
            P.useProfile($scope.recipe, side, report);
            $scope.proc.names[side] = report.name;
            touch();
        });
    };
    $scope.suggestSalts = function () { P.suggestSalts($scope.recipe); touch(); };

    // ---------- Macerado ----------

    $scope.changeStrike = function () { P.setStrikeWater($scope.recipe); touch(); };
    $scope.changeRatio = function () { P.setRatio($scope.recipe); touch(); };
    $scope.addStep = function () { $scope.proc.row = P.addStep($scope.recipe); touch(); };
    $scope.changeStepTemp = function (step) { P.changeStepTemp($scope.recipe, step); touch(); };
    $scope.stepAction = P.stepAction;
    $scope.setStepAction = function (step, action) { P.setStepAction(step, action); touch(); };

    // ---------- Fermentación ----------

    $scope.addStage = function () { $scope.proc.row = P.addStage($scope.recipe); touch(); };
    $scope.litersAt = function (index) { return P.litersAt($scope.recipe, index); };
    $scope.changeStart = function () { P.setStart($scope.recipe, $scope.proc.start); touch(); };
    $scope.changeAlert = function () {
        if ($scope.proc.alert) $scope.recipe.fermentation.alertTime = 0;
        else delete $scope.recipe.fermentation.alertTime;
        touch();
    };
    // La temperatura final arranca igual que la inicial, como en la web.
    $scope.fillEndTemp = function (stage) {
        if (stage.temperatureEnd !== null && stage.temperatureEnd !== undefined) return;
        stage.temperatureEnd = stage.temperature;
        touch();
    };

    // ---------- Embotellado ----------

    $scope.addBottle = function () {
        $scope.openPicker('bottle', function (type) {
            var bottle = $scope.proc.row = P.addBottle($scope.recipe);
            P.setBottleType(bottle, type);
            touch();
        });
    };
    $scope.pickBottle = function (bottle) {
        $scope.openPicker('bottle', function (type) { P.setBottleType(bottle, type); touch(); });
    };
    $scope.changeBottleSize = function (bottle) { P.bottlesFromLiters(bottle); touch(); };
    $scope.changeBottleLiters = $scope.changeBottleSize;
    $scope.changeBottleAmount = function (bottle) { P.litersFromBottles(bottle); touch(); };
    $scope.changeCarbonation = function (bottle, type) {
        bottle.carbonatationType = type;
        touch();
    };
    $scope.sugarOf = function () { return $scope.recipe.bottling.sugar || {}; };
    $scope.setSugar = function (type) {
        var b = $scope.recipe.bottling;
        b.sugar = b.sugar || {};
        b.sugar.sugarType = type;
        touch();
    };
    $scope.changeSugar = function () {
        var s = $scope.recipe.bottling.sugar;
        if (s && !s.sugarType) s.sugarType = 'cane';
        touch();
    };
    $scope.useStyleCO2 = function (kind) {
        var b = $scope.recipe.bottling;
        b[kind] = b[kind] || {};
        b[kind].desiredVol = P.styleCO2($scope.style);
        $scope.changeSugar();
    };
    $scope.useFermentTemp = function () {
        var b = $scope.recipe.bottling;
        b.sugar = b.sugar || {};
        b.sugar.temperature = P.maxFermentTemp($scope.recipe);
        $scope.changeSugar();
    };
    $scope.styleCO2 = function () { return P.styleCO2($scope.style); };
    $scope.maxFermentTemp = function () { return $scope.recipe ? P.maxFermentTemp($scope.recipe) : 0; };

    // ---------- Otros datos ----------

    $scope.addTag = function (name) {
        var tag = (name || $scope.proc.tag || '').trim(), tags = $scope.recipe.tags;
        if (!name) $scope.proc.tag = '';
        if (!tag || tags.indexOf(tag) !== -1) return;
        tags.push(tag);
        touch();
    };
    $scope.removeTag = function (tag) { $scope.recipe.tags.splice($scope.recipe.tags.indexOf(tag), 1); touch(); };
    $scope.freeTags = function () {
        return $scope.proc.myTags.filter(function (t) { return $scope.recipe.tags.indexOf(t) === -1; }).slice(0, 12);
    };

    $scope.searchUsers = function () {
        var p = $scope.proc, query = (p.user || '').trim();
        p.usersNote = null;
        p.users = [];
        if (query.length < 3) { p.usersNote = I18n.t('pr.more.short'); return; }
        p.searching = true;
        // El servidor usa el texto como expresión regular.
        User.query({ name: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }).$promise.then(function (found) {
            var owner = $scope.recipe.owner, mine = (owner && owner._id) || ($rootScope.user || {})._id;
            var taken = $scope.recipe.collaborators.map(function (c) { return c._id || c; }).concat(mine);
            var free = found.filter(function (u) { return u.name && taken.indexOf(u._id) === -1; });
            p.users = free.slice(0, 20).map(function (u) { return { _id: u._id, name: u.name }; });
            p.usersNote = !free.length ? I18n.t('ed.noResults') : free.length > 20 ? I18n.t('ed.more', { n: free.length - 20 }) : null;
        }, function () { p.usersNote = I18n.t('common.checkConnection'); }).finally(function () { p.searching = false; });
    };
    $scope.addUser = function (user) {
        $scope.recipe.collaborators.push(user);
        $scope.proc.users = [];
        $scope.proc.user = '';
        touch();
    };
    $scope.removeUser = function (user) {
        $scope.recipe.collaborators.splice($scope.recipe.collaborators.indexOf(user), 1);
        touch();
    };

    // ---------- Abrir ----------

    $scope.$on('process:open', function () {
        var r = $scope.recipe, p = $scope.proc, f = r.fermentation;
        p.start = f.estimateDate ? new Date(f.estimateDate) : null;
        p.alert = f.alertTime !== undefined && f.alertTime !== null;
        p.names = {};
        p.myTags = [];
        if (p.section === 'water') {
            $scope.profileNames().then(function (names) {
                p.names.source = names[r.water.selectedSource];
                p.names.target = names[r.water.selectedTarget];
            }, angular.noop);
        }
        if (p.section === 'more') {
            Recipe.tags().$promise.then(function (list) {
                p.myTags = list.map(function (t) { return t._id; }).filter(Boolean);
            }, angular.noop);
        }
    });
});
