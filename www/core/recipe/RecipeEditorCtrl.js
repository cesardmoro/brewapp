/*
 * Editor de recetas dentro de la app: crear, editar y clonar.
 * Los cálculos y el guardado están en core/common/recipe-editor.service.js.
 *
 * Todo cambio se guarda como borrador en el teléfono; recién con "Guardar" va al servidor.
 * Macerado, agua, hervido, fermentación y embotellado todavía se editan en la web (tabs.recipeEditWeb).
 */
app.controller('RecipeEditorCtrl', function ($scope, $rootScope, $state, $stateParams, $timeout, $q, $ionicModal, $ionicPopup, $ionicActionSheet,
                                             $ionicLoading, $ionicHistory, FermentableUses, HopUse, HopForm, MiscType, MiscUse, PitchRate, State, RecipeEditor) {
    var E = RecipeEditor;
    var mode = { 'tabs.newRecipe': 'new', 'tabs.recipeClone': 'clone' }[$state.current.name] || 'edit';
    var id = $stateParams.recipeId;
    var draftId = mode === 'new' ? 'new' : mode === 'clone' ? 'clone-' + id : id;
    var original = null;      // lo que había antes de editar, para poder descartar
    var leaving = false, writeTimer = null, styles = [];

    $scope.title = { 'new': 'Nueva receta', clone: 'Clonar receta', edit: 'Editar receta' }[mode];
    $scope.mode = mode;
    $scope.ui = { recovered: false, offline: false, saving: false, error: null };
    $scope.keepsOG = E.keepsOG;
    $scope.states = State.query();

    $scope.L = {
        grainUse: { 'Mash': 'Macerado', 'Recirculating': 'Recirculado', 'Boil': 'Hervor', 'Fermentation': 'Fermentación' },
        hopUse: { 'Boil': 'Hervor', 'First Wort': 'Primer mosto', 'Dry Hop': 'Dry hop', 'Aroma': 'Aroma / whirlpool', 'Mash': 'Macerado' },
        hopForm: { 'Pellet': 'Pellet', 'Whole Leaf': 'Flor', 'Plug': 'Plug' },
        miscType: { 'Fining': 'Clarificante', 'Water Agent': 'Corrector de agua', 'Spice': 'Especia', 'Other': 'Otro', 'Herb': 'Hierba', 'Flavor': 'Saborizante' },
        miscUse: { 'Boil': 'Hervor', 'Mash': 'Macerado', 'Secondary': 'Fermentación' }
    };
    function options(values, labels) { return values.map(function (v) { return { value: v, label: labels[v] || v }; }); }
    function names(list) { return list.map(function (x) { return x.name; }); }
    $scope.opts = {
        grainUse: options(names(FermentableUses.query()), $scope.L.grainUse),
        hopUse: options(names(HopUse.query()), $scope.L.hopUse),
        hopForm: options(names(HopForm.query()), $scope.L.hopForm),
        miscType: options(MiscType.query(), $scope.L.miscType),
        miscUse: options(MiscUse.query(), $scope.L.miscUse),
        pitchRate: PitchRate.query()
    };

    function toast(text) { $ionicLoading.show({ template: text, noBackdrop: true, duration: 1800 }); }
    function styleOf(r) { return styles.filter(function (s) { return s.name === r.STYLE.NAME; })[0]; }

    // ---------- Abrir ----------

    function begin(recipe, opts) {
        opts = opts || {};
        $scope.recipe = recipe;
        $scope.ui.recovered = !!opts.recovered;
        $scope.ui.dirty = !!opts.recovered;
        $scope.ui.error = null;
        refresh();
    }

    function leave() {
        leaving = true;
        if ($ionicHistory.backView()) $ionicHistory.goBack(); else $state.go('tabs.recipe');
    }

    function fail(title, text) {
        $ionicPopup.alert({ title: title, template: text, okText: 'Volver' }).then(leave);
    }

    function askClone(recipe) {
        $ionicPopup.confirm({
            title: 'Esta receta no es tuya',
            template: 'Podés hacer una copia en tu cuenta y editarla como quieras.',
            cancelText: 'Volver', okText: 'Clonar'
        }).then(function (yes) {
            if (!yes) return leave();
            leaving = true;
            replaceWith('tabs.recipeClone', { recipeId: recipe._id });
        });
    }

    function openExisting(recipe, fresh) {
        if (mode === 'edit' && !E.canEdit(recipe)) return askClone(recipe);
        original = mode === 'clone' ? E.clone(recipe) : E.prepare(recipe);
        var draft = E.readDraft(draftId);
        if (!draft) return begin(angular.copy(original));
        if (mode === 'clone' || !fresh || E.lastVersion(draft.recipe) === E.lastVersion(original)) {
            return begin(draft.recipe, { recovered: true });
        }
        // Había un borrador, pero la receta se guardó desde otro lado después de empezarlo.
        sheet({
            title: 'La receta cambió en otro lado desde que empezaste a editarla',
            actions: [{ text: 'Seguir con mi borrador', run: function () {
                draft.recipe.version = original.version;
                begin(draft.recipe, { recovered: true });
            } }],
            danger: { text: 'Usar la versión nueva', run: function () { E.dropDraft(draftId); begin(angular.copy(original)); } },
            cancel: leave
        });
    }

    function open() {
        if (mode === 'new') {
            original = E.blank();
            var draft = E.readDraft(draftId);
            return draft ? begin(draft.recipe, { recovered: true }) : begin(angular.copy(original));
        }
        $ionicLoading.show({ template: 'Abriendo la receta… <ion-spinner icon="lines"></ion-spinner>' });
        E.fetch(id).then(function (recipe) {
            $ionicLoading.hide();
            if (mode === 'edit' && E.canEdit(recipe)) E.remember(recipe);
            openExisting(recipe, true);
        }, function (err) {
            $ionicLoading.hide();
            var local = E.cached(id);
            if (err && err.missing) return fail('No encontramos la receta', 'Puede que la hayan borrado.');
            if (!local) return fail('No pudimos abrir la receta', 'Necesitás conexión la primera vez que la editás.');
            $scope.ui.offline = true;
            openExisting(local, false);
        });
    }

    E.catalog('style').then(function (list) { styles = list; if ($scope.recipe) refresh(); }, angular.noop);
    ['grain', 'hop', 'yeast', 'misc'].forEach(function (k) { E.catalog(k).catch(angular.noop); });

    // ---------- Cambios y borrador ----------

    function refresh() {
        var r = $scope.recipe;
        $scope.style = styleOf(r);
        $scope.metrics = E.metrics(r, $scope.style);
        $scope.outOfStyle = $scope.metrics.filter(function (m) { return m.state === 'low' || m.state === 'high'; }).length;
        $scope.yeastNeeded = E.num(r.OG) > 1 ? E.yeastNeeded(r) : 0;
        $scope.before = { batch: r.BATCH_SIZE, efficiency: r.EFFICIENCY };
    }

    function writeDraft() {
        $timeout.cancel(writeTimer);
        writeTimer = null;
        if (!$scope.ui.dirty || !$scope.recipe) return;
        $scope.ui.draftFailed = !E.writeDraft(draftId, $scope.recipe);
    }

    function touch() {
        $scope.ui.dirty = true;
        $scope.ui.error = null;
        refresh();
        $timeout.cancel(writeTimer);
        writeTimer = $timeout(writeDraft, 500);
    }
    $scope.touch = touch;

    $scope.changeBatch = function () { E.setBatch($scope.recipe, $scope.before.batch, $scope.recipe.BATCH_SIZE); touch(); };
    $scope.changeEfficiency = function () { E.setEfficiency($scope.recipe, $scope.before.efficiency, $scope.recipe.EFFICIENCY); touch(); };
    $scope.setKeepsOG = function (yes) { $scope.recipe.fixIngredients = yes ? '0' : '1'; touch(); };
    $scope.fixYeast = function () { $scope.recipe.YEASTS.YEAST[0].AMOUNT = $scope.yeastNeeded; touch(); };

    $scope.discardDraft = function () {
        $ionicPopup.confirm({
            title: 'Descartar el borrador', template: mode === 'new' ? 'Se borra lo que cargaste.' : 'La receta vuelve a como estaba guardada.',
            cancelText: 'Cancelar', okText: 'Descartar', okType: 'button-assertive'
        }).then(function (yes) {
            if (!yes) return;
            E.dropDraft(draftId);
            begin(angular.copy(original));
        });
    };

    // ---------- Textos de las listas ----------

    $scope.amount = function (kg) {
        var v = E.num(kg);
        if (!v) return 'Sin cantidad';
        return v < 1 ? Math.round(v * 10000) / 10 + ' g' : Math.round(v * 1000) / 1000 + ' kg';
    };
    $scope.grams = function (kg) { return E.num(kg) ? Math.round(kg * 10000) / 10 + ' g' : 'Sin cantidad'; };
    $scope.hopWhen = function (h) {
        var use = $scope.L.hopUse[h.USE] || h.USE;
        if (h.USE === 'Dry Hop') return use + (E.num(h.TIME) ? ' ' + h.TIME + (h.TIME === 1 ? ' día' : ' días') : '');
        return h.TIME + ' min · ' + use;
    };
    $scope.hopIBU = function (h) { return E.hopIBU($scope.recipe, h).toFixed(1); };
    $scope.join = function () { return Array.prototype.filter.call(arguments, Boolean).join(' · '); };

    // ---------- Buscador ----------

    // Sin tildes, espacios ni signos: así "us05" encuentra "US-05".
    var plain = function (s) { return (s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); };

    var PICKER = {
        grain: { title: 'Fermentables', hint: 'Buscar malta o fermentable' },
        hop: { title: 'Lúpulos', hint: 'Buscar lúpulo' },
        yeast: { title: 'Levaduras', hint: 'Buscar levadura' },
        misc: { title: 'Otros', hint: 'Buscar clarificante, especia…' },
        style: { title: 'Estilos', hint: 'Buscar estilo' }
    };

    function describe(kind, it) {
        if (kind === 'grain') return $scope.join(it.potential, it.colour !== undefined && it.colour + ' SRM', $scope.L.grainUse[it.use]);
        if (kind === 'hop') return it.alpha ? it.alpha + '% AA' : '';
        if (kind === 'yeast') return it.aa ? 'Atenuación ' + it.aa + '%' : '';
        if (kind === 'misc') return $scope.join($scope.L.miscType[it.type] || it.type, $scope.L.miscUse[it.use] || it.use);
        return $scope.join(it.OG_Max && 'OG ' + it.OG_Min + '–' + it.OG_Max, it.IBU_Max && 'IBU ' + it.IBU_Min + '–' + it.IBU_Max);
    }

    $scope.search = function () {
        var p = $scope.picker, words = p.query.split(/\s+/).map(plain).filter(Boolean);
        var found = p.all.filter(function (it) { return words.every(function (w) { return it.key.indexOf(w) !== -1; }); });
        p.more = Math.max(0, found.length - 60);
        p.items = found.slice(0, 60);
        p.exact = p.all.some(function (it) { return it.key === plain(p.query); });
        p.suggested = p.query ? [] : p.fits;
    };

    $scope.openPicker = function (kind, onPick) {
        var p = $scope.picker = { kind: kind, title: PICKER[kind].title, hint: PICKER[kind].hint, query: '', all: [], items: [], fits: [], loading: true, onPick: onPick };
        E.catalog(kind).then(function (list) {
            p.all = list.map(function (it) { return { name: it.name, key: plain(it.name), detail: describe(kind, it), data: it }; });
            if (kind === 'style' && $scope.recipe.FERMENTABLES.FERMENTABLE.length) {
                p.fits = p.all.filter(function (it) { return E.fitsStyle($scope.recipe, it.data); }).slice(0, 6);
            }
        }, function () { p.failed = true; }).finally(function () { p.loading = false; $scope.search(); });
        pickerModal.then(function (m) {
            var el = m.modalEl.querySelector('.scroll-content');
            if (el) el.scrollTop = 0;
            m.show().then(function () { var input = m.modalEl.querySelector('input'); if (input) input.focus(); });
        });
    };

    $scope.pick = function (it) {
        var p = $scope.picker;
        pickerModal.then(function (m) { m.hide(); });
        p.onPick(it ? it.data : { name: p.query.trim() });
    };

    $scope.pickStyle = function () {
        $scope.openPicker('style', function (s) { $scope.recipe.STYLE.NAME = s.name; touch(); });
    };
    $scope.clearStyle = function () { $scope.recipe.STYLE.NAME = ''; touch(); };

    // ---------- Ingredientes ----------

    function listOf(kind) {
        var r = $scope.recipe;
        return { grain: r.FERMENTABLES.FERMENTABLE, hop: r.HOPS.HOP, yeast: r.YEASTS.YEAST, misc: r.MISCS.MISC }[kind];
    }

    // Pasa los datos del catálogo al ingrediente. Con un nombre escrito a mano solo cambia el nombre.
    function apply(kind, item, data) {
        var known = Object.keys(data).length > 1;
        item.NAME = data.name;
        if (!known) return;
        if (kind === 'grain') {
            item.POTENTIAL = data.potential; item.COLOR = data.colour;
            item.USE = data.use || 'Mash'; item.excludeIBU = !!data.excludeIBU;
        } else if (kind === 'hop') {
            item.ALPHA = data.alpha;
        } else if (kind === 'yeast') {
            item.ATTENUATION = data.aa; item.density = data.density || 10; item.packageSize = data.packageSize || 11;
        } else {
            item.TYPE = data.type || item.TYPE; item.USE = data.use || item.USE;
        }
    }

    function recalc(kind) {
        if (kind === 'grain') E.changeAmount($scope.recipe);
        else if (kind === 'hop') E.changeHop($scope.recipe);
        else if (kind === 'yeast') E.changeYeast($scope.recipe);
        touch();
    }

    var EMPTY = {
        grain: { NAME: '', VERSION: '1', AMOUNT: null, TYPE: 'Grain', YIELD: 0, COLOR: null, POTENTIAL: null, PERCENTAGE: 0, USE: 'Mash' },
        hop: { NAME: '', VERSION: '1', ALPHA: null, AMOUNT: null, USE: 'Boil', TIME: 60, FORM: 'Pellet' },
        misc: { NAME: null, VERSION: '1', TYPE: 'Fining', USE: 'Boil', TIME: null, AMOUNT: null }
    };

    $scope.add = function (kind) {
        $scope.openPicker(kind, function (data) {
            var item = angular.copy(EMPTY[kind]);
            apply(kind, item, data);
            listOf(kind).push(item);
            recalc(kind);
            $scope.edit(kind, item, true);
        });
    };

    function hopTimes(hop) {
        var list = (hop.USE === 'Dry Hop' ? E.DRY_HOP_DAYS : E.HOP_TIMES).slice();
        if (typeof hop.TIME === 'number' && list.indexOf(hop.TIME) === -1) { list.push(hop.TIME); list.sort(function (a, b) { return a - b; }); }
        return list;
    }

    $scope.edit = function (kind, item, isNew) {
        $scope.form = {
            kind: kind, item: item, isNew: !!isNew,
            title: { grain: 'Fermentable', hop: 'Lúpulo', yeast: 'Levadura', misc: 'Otro ingrediente' }[kind],
            grams: E.num(item.AMOUNT) ? Math.round(item.AMOUNT * 10000) / 10 : null,
            times: kind === 'hop' ? hopTimes(item) : null
        };
        itemModal.then(function (m) {
            var el = m.modalEl.querySelector('.scroll-content');
            if (el) el.scrollTop = 0;
            m.show();
        });
    };

    $scope.formChanged = function () { recalc($scope.form.kind); };
    $scope.gramsChanged = function () { $scope.form.item.AMOUNT = E.num($scope.form.grams) / 1000; recalc($scope.form.kind); };
    $scope.hopUseChanged = function () {
        var hop = $scope.form.item, dry = hop.USE === 'Dry Hop';
        // Los minutos de hervor no sirven como días de dry hop, ni al revés.
        if (dry && E.DRY_HOP_DAYS.indexOf(hop.TIME) === -1) hop.TIME = 5;
        if (!dry && E.HOP_TIMES.indexOf(hop.TIME) === -1) hop.TIME = 0;
        $scope.form.times = hopTimes(hop);
        recalc('hop');
    };
    $scope.rename = function () {
        var f = $scope.form;
        $scope.openPicker(f.kind, function (data) { apply(f.kind, f.item, data); recalc(f.kind); });
    };
    $scope.duplicate = function () {
        var f = $scope.form, twin = angular.copy(f.item), list = listOf(f.kind);
        delete twin._id;
        list.splice(list.indexOf(f.item) + 1, 0, twin);
        recalc(f.kind);
        $scope.edit(f.kind, twin, true);
        toast('Duplicado: ahora editás la copia');
    };
    $scope.remove = function () {
        var f = $scope.form, list = listOf(f.kind);
        list.splice(list.indexOf(f.item), 1);
        recalc(f.kind);
        $scope.closeForm();
    };
    $scope.closeForm = function () { itemModal.then(function (m) { m.hide(); }); };
    $scope.closePicker = function () { pickerModal.then(function (m) { m.hide(); }); };

    var itemModal = $ionicModal.fromTemplateUrl('core/recipe/recipe-editor-item.tpl.html', { scope: $scope, animation: 'slide-in-up' });
    var pickerModal = $ionicModal.fromTemplateUrl('core/recipe/recipe-editor-picker.tpl.html', { scope: $scope, animation: 'slide-in-up' });
    // Ionic los apila según cuál se abrió primero; el buscador tiene que quedar siempre por encima de la ficha.
    pickerModal.then(function (m) { m.el.classList.add('bom-picker-modal'); });

    // ---------- Guardar ----------

    function sheet(o) {
        $ionicActionSheet.show({
            titleText: o.title,
            buttons: o.actions.map(function (a) { return { text: a.text }; }),
            buttonClicked: function (i) { $timeout(o.actions[i].run); return true; },
            destructiveText: o.danger && o.danger.text,
            destructiveButtonClicked: function () { $timeout(o.danger.run); return true; },
            cancelText: o.cancelText || 'Cancelar',
            cancel: o.cancel || angular.noop
        });
    }

    // Va a otra pantalla sin dejar el editor en el historial: "atrás" no tiene que volver a abrirlo.
    function replaceWith(state, params) {
        if ($ionicHistory.backView()) $ionicHistory.currentView($ionicHistory.backView());
        $state.go(state, params, { location: 'replace' });
    }

    function invalid(r) {
        if (!(r.NAME || '').trim()) return 'Ponele un nombre a la receta.';
        if (!(E.num(r.BATCH_SIZE) > 0)) return 'Cargá los litros del lote.';
        if (!(E.num(r.EFFICIENCY) > 0)) return 'Cargá la eficiencia.';
        return null;
    }

    function conflict(after) {
        sheet({
            title: 'Alguien guardó otra versión de esta receta mientras la editabas',
            actions: [{ text: 'Guardar la mía y reemplazar la otra', run: function () {
                E.fetch(id).then(function (server) {
                    $scope.recipe.version = server.version;
                    persist(after);
                }, function () { $scope.ui.error = 'Sin conexión. Tu borrador sigue guardado en el teléfono.'; });
            } }],
            danger: { text: 'Descartar lo mío y ver la nueva', run: function () { E.dropDraft(draftId); $scope.ui.dirty = false; open(); } },
            cancelText: 'Seguir editando'
        });
    }

    function persist(after) {
        $scope.ui.saving = true;
        $ionicLoading.show({ template: 'Guardando… <ion-spinner icon="lines"></ion-spinner>' });
        E.save($scope.recipe).then(function (saved) {
            $ionicLoading.hide();
            $scope.ui.saving = $scope.ui.dirty = false;
            $timeout.cancel(writeTimer);
            E.dropDraft(draftId);
            toast('Receta guardada');
            after(saved);
        }, function (err) {
            $ionicLoading.hide();
            $scope.ui.saving = false;
            writeDraft();
            if (err.type === 'conflict') return conflict(after);
            $scope.ui.error = {
                offline: 'No pudimos guardar: no hay conexión con el servidor. Tu borrador queda en el teléfono; probá de nuevo cuando tengas señal.',
                denied: 'No tenés permiso para modificar esta receta. Podés clonarla.'
            }[err.type] || (err.message || 'El servidor no pudo guardar la receta.') + ' Tu borrador queda en el teléfono.';
            $ionicPopup.alert({ title: 'No se guardó', template: $scope.ui.error, okText: 'Entendido' });
        });
    }

    function save(after) {
        if ($scope.ui.saving || !$scope.recipe) return;
        // Confirma el campo que haya quedado a medio escribir (litros y eficiencia se aplican al salir).
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        $scope.recipe.NAME = ($scope.recipe.NAME || '').trim();
        $scope.ui.error = invalid($scope.recipe);
        if ($scope.ui.error) return $ionicPopup.alert({ title: 'Falta un dato', template: $scope.ui.error, okText: 'Entendido' });
        persist(after);
    }

    $scope.save = function () {
        save(function (saved) {
            leaving = true;
            if (mode === 'edit') return leave();
            replaceWith('tabs.recipeDetail', { recipeId: saved._id });
        });
    };

    $scope.openWeb = function () {
        function go() { leaving = true; $state.go('tabs.recipeEditWeb', { recipeId: id }); }
        if (!$rootScope.checkConection()) return $ionicPopup.alert({ title: 'Sin conexión', template: 'La edición avanzada usa la web y necesita conexión.' });
        if (!$scope.ui.dirty) return go();
        $ionicPopup.confirm({
            title: 'Guardá antes de seguir', template: 'La edición avanzada abre la receta desde el servidor. Si no guardás, no vas a ver estos cambios.',
            cancelText: 'Cancelar', okText: 'Guardar'
        }).then(function (yes) { if (yes) save(go); });
    };

    // ---------- Salir ----------

    var offGuard = $rootScope.$on('$stateChangeStart', function (e, toState, toParams) {
        // Al cerrar sesión ya se borró todo lo del teléfono: no hay nada que preguntar.
        if (toState.name === 'login') { $scope.ui.dirty = false; return; }
        if (leaving || !$scope.ui.dirty) return;
        e.preventDefault();
        var back = $ionicHistory.backView();
        var isBack = back && back.stateName === toState.name && angular.equals(back.stateParams || {}, toParams || {});
        function go() {
            leaving = true;
            if (isBack) $ionicHistory.goBack(); else $state.go(toState, toParams);
        }
        sheet({
            title: 'Tenés cambios sin guardar',
            actions: [
                { text: 'Guardar', run: function () { save(go); } },
                { text: 'Salir y seguir después', run: function () { writeDraft(); go(); } }
            ],
            danger: { text: 'Descartar los cambios', run: function () { $scope.ui.dirty = false; E.dropDraft(draftId); go(); } },
            cancelText: 'Seguir editando'
        });
    });

    // Si Android minimiza o mata la app, que no se pierda el último cambio.
    function onHide() { if (document.hidden) writeDraft(); }
    document.addEventListener('visibilitychange', onHide);

    $scope.$on('$destroy', function () {
        offGuard();
        document.removeEventListener('visibilitychange', onHide);
        $timeout.cancel(writeTimer);
        itemModal.then(function (m) { m.remove(); });
        pickerModal.then(function (m) { m.remove(); });
    });

    open();
});
