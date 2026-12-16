/*
 * Editor de recetas dentro de la app: crear, editar y clonar.
 * Los cálculos y el guardado están en core/common/recipe-editor.service.js.
 *
 * Todo cambio se guarda como borrador en el teléfono; recién con I18n.t('common.save') va al servidor.
 * Macerado, agua, hervido, fermentación, embotellado y otros datos se abren aparte (RecipeProcessCtrl).
 * El editor web sigue disponible para quien lo prefiera (tabs.recipeEditWeb).
 */
app.controller('RecipeEditorCtrl', function ($scope, $rootScope, $state, $stateParams, $timeout, $q, $ionicModal, $ionicPopup, $ionicActionSheet,
                                             $ionicLoading, $ionicHistory, FermentableUses, HopUse, HopForm, MiscType, MiscUse, PitchRate, State, RecipeEditor, RecipeProcess, onLanguageChange) {
    var E = RecipeEditor, P = RecipeProcess;
    var mode = { 'tabs.newRecipe': 'new', 'tabs.recipeClone': 'clone' }[$state.current.name] || 'edit';
    var id = $stateParams.recipeId;
    var draftId = mode === 'new' ? 'new' : mode === 'clone' ? 'clone-' + id : id;
    var original = null;      // lo que había antes de editar, para poder descartar
    var leaving = false, writeTimer = null, styles = [];

    $scope.title = { 'new': 'ed.new', clone: 'ed.clone', edit: 'ed.edit' }[mode]; // clave del texto
    $scope.mode = mode;
    $scope.ui = { recovered: false, offline: false, saving: false, error: null };
    $scope.keepsOG = E.keepsOG;

    function names(list) { return list.map(function (x) { return x.name; }); }
    // Arma { valor guardado: texto } para mostrar. El valor es el de la receta y no se traduce.
    function labels(group, values) {
        var out = {};
        values.forEach(function (v) { out[v] = I18n.value(group, v); });
        return out;
    }
    function options(texts, values) { return values.map(function (v) { return { value: v, label: texts[v] }; }); }
    function buildLabels() {
        var grainUse = names(FermentableUses.query()), hopUse = names(HopUse.query()), hopForm = names(HopForm.query());
        var L = $scope.L = {
            grainUse: labels('ed.grainUse', grainUse), hopUse: labels('ed.hopUse', hopUse), hopForm: labels('ed.hopForm', hopForm),
            miscType: labels('ed.miscType', MiscType.query()), miscUse: labels('ed.miscUse', MiscUse.query())
        };
        $scope.opts = {
            grainUse: options(L.grainUse, grainUse), hopUse: options(L.hopUse, hopUse), hopForm: options(L.hopForm, hopForm),
            miscType: options(L.miscType, MiscType.query()), miscUse: options(L.miscUse, MiscUse.query()),
            pitchRate: PitchRate.query().map(function (p) { return { value: p.value, name: I18n.value('pitch', p.value) }; })
        };
        $scope.states = State.query().map(function (s) { return { value: s.value, name: I18n.value('state', s.value) }; });
    }
    buildLabels();
    onLanguageChange($scope, function () { buildLabels(); if ($scope.recipe) refresh(); });

    function toast(text) { $ionicLoading.show({ template: T(text), noBackdrop: true, duration: 1800 }); }
    function styleOf(r) { return styles.filter(function (s) { return s.name === r.STYLE.NAME; })[0]; }

    // ---------- Abrir ----------

    function begin(recipe, opts) {
        opts = opts || {};
        $scope.recipe = P.shape(recipe);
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
        $ionicPopup.alert({ title: title, template: text, okText: I18n.t('common.back') }).then(leave);
    }

    function askClone(recipe) {
        $ionicPopup.confirm({
            title: I18n.t('ed.notYours'),
            template: I18n.t('ed.notYoursText'),
            cancelText: I18n.t('common.back'), okText: I18n.t('detail.clone')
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
            title: I18n.t('ed.changed'),
            actions: [{ text: I18n.t('ed.keepDraft'), run: function () {
                draft.recipe.version = original.version;
                begin(draft.recipe, { recovered: true });
            } }],
            danger: { text: I18n.t('ed.useNew'), run: function () { E.dropDraft(draftId); begin(angular.copy(original)); } },
            cancel: leave
        });
    }

    function open() {
        if (mode === 'new') {
            original = E.blank();
            var draft = E.readDraft(draftId);
            return draft ? begin(draft.recipe, { recovered: true }) : begin(angular.copy(original));
        }
        $ionicLoading.show({ template: I18n.t('ed.opening') + ' <ion-spinner icon="lines"></ion-spinner>' });
        E.fetch(id).then(function (recipe) {
            $ionicLoading.hide();
            if (mode === 'edit' && E.canEdit(recipe)) E.remember(recipe);
            openExisting(recipe, true);
        }, function (err) {
            $ionicLoading.hide();
            var local = E.cached(id);
            if (err && err.missing) return fail(I18n.t('ed.notFound'), I18n.t('ed.notFoundText'));
            if (!local) return fail(I18n.t('ed.openFail'), I18n.t('ed.openFailText'));
            $scope.ui.offline = true;
            openExisting(local, false);
        });
    }

    E.catalog('style').then(function (list) { styles = list; if ($scope.recipe) refresh(); }, angular.noop);
    ['grain', 'hop', 'yeast', 'misc', 'bottle', 'water'].forEach(function (k) { E.catalog(k).catch(angular.noop); });

    // ---------- Cambios y borrador ----------

    var SECTIONS = [['mash', 'ion-thermometer'], ['water', 'ion-waterdrop'], ['boil', 'ion-flame'], ['ferment', 'ion-calendar'], ['bottling', 'ion-beer'], ['more', 'ion-ios-more']];

    // Renglón que resume cada parte del proceso sin tener que abrirla.
    function summary(key, r, flow) {
        var n = function (v, dec) { return String(Math.round(v * Math.pow(10, dec)) / Math.pow(10, dec)); };
        var parts = {
            mash: function () {
                var steps = P.steps(r).length;
                return [E.num(r.mashTemp) && n(r.mashTemp, 1) + ' °C', steps && I18n.t('pr.sum.steps', { n: steps }), E.num(r.StrikeWater) && n(r.StrikeWater, 1) + ' L'];
            },
            water: function () {
                var salts = P.SALTS.reduce(function (s, k) { return s + E.num(r.water[k]); }, 0);
                return [E.num(r.water.liters) && n(r.water.liters, 1) + ' L', salts && I18n.t('pr.sum.salts', { g: n(salts, 1) })];
            },
            boil: function () { return [E.num(r.BOIL_TIME) && n(r.BOIL_TIME, 0) + ' min', E.num(r.PercentEvap) && I18n.t('pr.sum.evap', { n: n(r.PercentEvap, 1) })]; },
            ferment: function () {
                var f = flow.ferment;
                return [P.stages(r).length && I18n.t('pr.sum.stages', { n: P.stages(r).length }), f.days && I18n.t('ed.dryDays', { n: f.days }), f.hours && f.hours + ' h'];
            },
            bottling: function () { var b = flow.bottling; return [b.count && I18n.t('pr.sum.bottles', { n: b.count }), b.bottled && n(b.bottled, 1) + ' L']; },
            more: function () { return [r.BREWER, r.code, r.isPublic && I18n.t('pr.sum.public')].concat(r.tags); }
        }[key]();
        return parts.filter(Boolean).join(' · ') || I18n.t('pr.sum.empty');
    }

    function refresh() {
        var r = $scope.recipe;
        $scope.style = styleOf(r);
        $scope.metrics = E.metrics(r, $scope.style);
        $scope.outOfStyle = $scope.metrics.filter(function (m) { return m.state === 'low' || m.state === 'high'; }).length;
        $scope.yeastNeeded = E.num(r.OG) > 1 ? E.yeastNeeded(r) : 0;
        $scope.before = { batch: r.BATCH_SIZE, efficiency: r.EFFICIENCY };
        $scope.flow = { mash: P.mash(r), water: P.water(r), boil: P.boil(r), ferment: P.ferment(r), bottling: P.bottling(r) };
        $scope.sections = SECTIONS.map(function (s) { return { key: s[0], icon: s[1], title: I18n.t('pr.title.' + s[0]), text: summary(s[0], r, $scope.flow) }; });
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
            title: I18n.t('ed.discardTitle'), template: mode === 'new' ? I18n.t('ed.discardNew') : I18n.t('ed.discardEdit'),
            cancelText: I18n.t('common.cancel'), okText: I18n.t('ed.discard'), okType: 'button-assertive'
        }).then(function (yes) {
            if (!yes) return;
            E.dropDraft(draftId);
            begin(angular.copy(original));
        });
    };

    // El modal se reusa: hay que volverlo arriba, y mientras está oculto el navegador ignora el cambio.
    function showFromTop(m) {
        var shown = m.show(), el = m.modalEl.querySelector('.scroll-content');
        if (el) el.scrollTop = 0;
        return shown;
    }

    // ---------- Textos de las listas ----------

    $scope.amount = function (kg) {
        var v = E.num(kg);
        if (!v) return I18n.t('ed.noAmount');
        return v < 1 ? Math.round(v * 10000) / 10 + ' g' : Math.round(v * 1000) / 1000 + ' kg';
    };
    $scope.grams = function (kg) { return E.num(kg) ? Math.round(kg * 10000) / 10 + ' g' : I18n.t('ed.noAmount'); };
    $scope.hopWhen = function (h) {
        var use = $scope.L.hopUse[h.USE] || h.USE;
        if (h.USE === 'Dry Hop') return use + (E.num(h.TIME) ? ' ' + I18n.t('ed.dryDays', { n: h.TIME }) : '');
        return h.TIME + ' min · ' + use;
    };
    $scope.hopIBU = function (h) { return E.hopIBU($scope.recipe, h).toFixed(1); };
    $scope.join = function () { return Array.prototype.filter.call(arguments, Boolean).join(' · '); };

    // ---------- Buscador ----------

    // Sin tildes, espacios ni signos: así "us05" encuentra "US-05".
    var plain = function (s) { return (s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); };

    function describe(kind, it) {
        if (kind === 'grain') return $scope.join(it.potential, it.colour !== undefined && it.colour + ' SRM', $scope.L.grainUse[it.use]);
        if (kind === 'hop') return it.alpha ? it.alpha + '% AA' : '';
        if (kind === 'yeast') return it.aa ? I18n.t('ed.attenuation', { n: it.aa }) : '';
        if (kind === 'water') return P.profileText(it);
        if (kind === 'bottle') return $scope.join(it.size && it.size + ' L', it.colour);
        if (kind === 'misc') return $scope.join($scope.L.miscType[it.type] || it.type, $scope.L.miscUse[it.use] || I18n.value('raw.use', it.use));
        return $scope.join(it.OG_Max && 'OG ' + it.OG_Min + '–' + it.OG_Max, it.IBU_Max && 'IBU ' + it.IBU_Min + '–' + it.IBU_Max);
    }

    $scope.search = function () {
        var p = $scope.picker, words = p.query.split(/\s+/).map(plain).filter(Boolean);
        var found = p.all.filter(function (it) { return words.every(function (w) { return it.key.indexOf(w) !== -1; }); });
        p.more = Math.max(0, found.length - 60);
        p.items = found.slice(0, 60);
        p.exact = p.all.some(function (it) { return plain(it.name) === plain(p.query) || plain(it.label) === plain(p.query); });
        p.suggested = p.query ? [] : p.fits;
    };

    $scope.openPicker = function (kind, onPick) {
        var p = $scope.picker = { kind: kind, title: I18n.t('ed.picker.' + kind), hint: I18n.t('ed.pickerHint.' + kind), query: '', all: [], items: [], fits: [], loading: true, onPick: onPick };
        E.catalog(kind).then(function (list) {
            p.all = list.map(function (it) {
                // Los envases del servidor se muestran traducidos, pero se guardan con su nombre original.
                var label = kind === 'bottle' ? T(it.name) : it.name;
                return { name: it.name, label: label, key: plain(it.name) + (label === it.name ? '' : ' ' + plain(label)), detail: describe(kind, it), data: it };
            });
            if (kind === 'style' && $scope.recipe.FERMENTABLES.FERMENTABLE.length) {
                p.fits = p.all.filter(function (it) { return E.fitsStyle($scope.recipe, it.data); }).slice(0, 6);
            }
        }, function () { p.failed = true; }).finally(function () { p.loading = false; $scope.search(); });
        pickerModal.then(function (m) {
            showFromTop(m).then(function () { var input = m.modalEl.querySelector('input'); if (input) input.focus(); });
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
            title: I18n.t('ed.item.' + kind),
            grams: E.num(item.AMOUNT) ? Math.round(item.AMOUNT * 10000) / 10 : null,
            times: kind === 'hop' ? hopTimes(item) : null
        };
        itemModal.then(function (m) {
            showFromTop(m);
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
        toast(I18n.t('ed.duplicated'));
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

    // ---------- Proceso ----------

    $scope.proc = {};
    $scope.openProcess = function (section) {
        // Litros y eficiencia se aplican al salir del campo: que no se abra con los valores de antes.
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        $scope.proc = { section: section, title: I18n.t('pr.title.' + section), row: null, names: {}, myTags: [], users: [] };
        processModal.then(function (m) {
            $scope.$broadcast('process:open');
            showFromTop(m);
        });
    };
    $scope.closeProcess = function () { processModal.then(function (m) { m.hide(); }); };
    // Nombres de los perfiles de agua: la receta guarda solo el id.
    $scope.profileNames = function () {
        return E.catalog('water').then(function (list) {
            var names = {};
            list.forEach(function (w) { names[w._id] = w.name; });
            return names;
        });
    };
    var processModal = $ionicModal.fromTemplateUrl('core/recipe/recipe-editor-process.tpl.html', { scope: $scope, animation: 'slide-in-up' });

    // ---------- Guardar ----------

    function sheet(o) {
        $ionicActionSheet.show({
            titleText: o.title,
            buttons: o.actions.map(function (a) { return { text: a.text }; }),
            buttonClicked: function (i) { $timeout(o.actions[i].run); return true; },
            destructiveText: o.danger && o.danger.text,
            destructiveButtonClicked: function () { $timeout(o.danger.run); return true; },
            cancelText: o.cancelText || I18n.t('common.cancel'),
            cancel: o.cancel || angular.noop
        });
    }

    // Va a otra pantalla sin dejar el editor en el historial: "atrás" no tiene que volver a abrirlo.
    function replaceWith(state, params) {
        if ($ionicHistory.backView()) $ionicHistory.currentView($ionicHistory.backView());
        $state.go(state, params, { location: 'replace' });
    }

    function invalid(r) {
        if (!(r.NAME || '').trim()) return I18n.t('ed.needName');
        if (!(E.num(r.BATCH_SIZE) > 0)) return I18n.t('ed.needLiters');
        if (!(E.num(r.EFFICIENCY) > 0)) return I18n.t('ed.needEff');
        return null;
    }

    function conflict(after) {
        sheet({
            title: I18n.t('ed.conflict'),
            actions: [{ text: I18n.t('ed.conflictMine'), run: function () {
                E.fetch(id).then(function (server) {
                    $scope.recipe.version = server.version;
                    persist(after);
                }, function () { $scope.ui.error = I18n.t('ed.conflictOffline'); });
            } }],
            danger: { text: I18n.t('ed.conflictOther'), run: function () { E.dropDraft(draftId); $scope.ui.dirty = false; open(); } },
            cancelText: I18n.t('ed.keepEditing')
        });
    }

    function persist(after) {
        $scope.ui.saving = true;
        $ionicLoading.show({ template: I18n.t('ed.saving') + ' <ion-spinner icon="lines"></ion-spinner>' });
        E.save($scope.recipe).then(function (saved) {
            $ionicLoading.hide();
            $scope.ui.saving = $scope.ui.dirty = false;
            $timeout.cancel(writeTimer);
            E.dropDraft(draftId);
            toast(I18n.t('ed.saved'));
            after(saved);
        }, function (err) {
            $ionicLoading.hide();
            $scope.ui.saving = false;
            writeDraft();
            if (err.type === 'conflict') return conflict(after);
            $scope.ui.error = {
                offline: I18n.t('ed.failOffline'),
                denied: I18n.t('ed.failDenied')
            }[err.type] || (T(err.message) || I18n.t('ed.failServer')) + ' ' + I18n.t('ed.draftKept');
            $ionicPopup.alert({ title: I18n.t('ed.notSaved'), template: $scope.ui.error, okText: I18n.t('common.ok') });
        });
    }

    function save(after) {
        if ($scope.ui.saving || !$scope.recipe) return;
        // Confirma el campo que haya quedado a medio escribir (litros y eficiencia se aplican al salir).
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        $scope.recipe.NAME = ($scope.recipe.NAME || '').trim();
        $scope.ui.error = invalid($scope.recipe);
        if ($scope.ui.error) return $ionicPopup.alert({ title: I18n.t('ed.missing'), template: $scope.ui.error, okText: I18n.t('common.ok') });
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
        if (!$rootScope.checkConection()) return $ionicPopup.alert({ title: I18n.t('ed.offlineTitle'), template: I18n.t('ed.offlineText') });
        if (!$scope.ui.dirty) return go();
        $ionicPopup.confirm({
            title: I18n.t('ed.saveFirst'), template: I18n.t('ed.saveFirstText'),
            cancelText: I18n.t('common.cancel'), okText: I18n.t('common.save')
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
            title: I18n.t('ed.unsaved'),
            actions: [
                { text: I18n.t('common.save'), run: function () { save(go); } },
                { text: I18n.t('ed.exitLater'), run: function () { writeDraft(); go(); } }
            ],
            danger: { text: I18n.t('ed.discardChanges'), run: function () { $scope.ui.dirty = false; E.dropDraft(draftId); go(); } },
            cancelText: I18n.t('ed.keepEditing')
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
        processModal.then(function (m) { m.remove(); });
        pickerModal.then(function (m) { m.remove(); });
    });

    open();
});
