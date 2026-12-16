/*
 * Editor de recetas: cálculos, catálogos, borradores y guardado.
 *
 * Los cálculos son los mismos del editor web (public/js/RecipeDetailCtrl.js de brew-o-matic),
 * para que una receta dé los mismos números se edite donde se edite. Si cambian allá, cambiarlos acá.
 * La diferencia es que acá un campo vacío cuenta como 0 en vez de romper el cálculo.
 */
app.factory('RecipeEditor', function ($http, $q, $rootScope, BrewHelper, BrewCalc, FermentableUses, HopUse, HopForm) {

    var HOP_TIMES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120];
    var DRY_HOP_DAYS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14];
    var CATALOG_MAX_AGE = 24 * 60 * 60 * 1000;

    // Solo lo que usa el editor: los catálogos completos traen textos largos y localStorage es chico.
    var CATALOG_FIELDS = {
        grain: ['name', 'potential', 'colour', 'use', 'excludeIBU'],
        hop: ['name', 'alpha'],
        yeast: ['name', 'aa', 'density', 'packageSize'],
        misc: ['name', 'type', 'use'],
        style: ['name', 'OG_Min', 'OG_Max', 'FG_Min', 'FG_Max', 'IBU_Min', 'IBU_Max', 'Colour_Min', 'Colour_Max', 'ABV_Min', 'ABV_Max', 'co2_min', 'co2_max'],
        bottle: ['name', 'size', 'colour'],
        water: ['_id', 'name', 'cations', 'anions']
    };
    var CATALOG_URL = { water: 'waterreport' };

    function num(v) {
        var n = typeof v === 'number' ? v : parseFloat(v);
        return isFinite(n) ? n : 0;
    }
    function copy(o) { return JSON.parse(angular.toJson(o)); }
    function idOf(ref) { return ref && typeof ref === 'object' ? ref._id : ref; }
    function ferms(r) { return r.FERMENTABLES.FERMENTABLE; }
    function hops(r) { return r.HOPS.HOP; }
    function yeast(r) { return r.YEASTS.YEAST[0]; }
    function isMash(f) { var u = FermentableUses.valueOf(f.USE || FermentableUses.defaultValue); return !!u && u.mash; }
    function utilization(name, list) {
        for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i].utilization;
        return 1;
    }

    // ---------- Cálculos ----------

    function hopIBU(r, hop) {
        var U = BrewHelper.calculateU(num(r.OG_exclude), num(hop.TIME));
        var base = BrewHelper.toOz(num(hop.AMOUNT)) * num(hop.ALPHA) * U * (7489 / 100) / BrewHelper.toGal(num(r.BATCH_SIZE));
        var ibu = base * utilization(hop.USE, HopUse.query()) * utilization(hop.FORM, HopForm.query());
        return isFinite(ibu) ? ibu : 0;
    }

    function changeYeast(r) {
        var OG = BrewHelper.toPpg(num(r.OG) || 1);
        var FG = OG * (100 - num(yeast(r).ATTENUATION)) / 100;
        r.FG = BrewHelper.toPotential(FG);
        r.ABV = BrewHelper.round((OG - FG) * 0.131, 100);
        var RTE = 0.82 * FG + 0.18 * OG;
        r.BV = RTE ? BrewHelper.round(0.8 * num(r.CALCIBU) / RTE, 100) : 0;
    }

    function changeHop(r) {
        var amount = 0, ibu = 0;
        hops(r).forEach(function (h) { amount += num(h.AMOUNT); ibu += hopIBU(r, h); });
        r.totalHop = amount;
        r.CALCIBU = BrewHelper.round(ibu, 10);
        changeYeast(r);
    }

    function changeAmount(r) {
        var amount = 0, mash = 0, mcu = 0, og = 0, ogExclude = 0;
        var batch = num(r.BATCH_SIZE);
        ferms(r).forEach(function (f) {
            amount += num(f.AMOUNT);
            if (isMash(f)) mash += num(f.AMOUNT);
        });
        r.totalAmount = amount;
        r.totalAmountMash = mash;
        ferms(r).forEach(function (f) {
            f.PERCENTAGE = amount ? BrewHelper.round(num(f.AMOUNT) / amount * 100, 100) : 0;
        });
        r.StrikeWater = BrewHelper.round(num(r.WatertoGrainRatio) * mash, 10);

        // Sin litros no hay densidad que calcular: se conserva la última hasta que carguen un valor.
        if (batch > 0) {
            ferms(r).forEach(function (f) {
                mcu += ((num(f.AMOUNT) / 0.45359) * num(f.COLOR)) / (batch * 0.264172052637296);
                if (!num(f.POTENTIAL)) return;
                var points = BrewHelper.toLbs(num(f.AMOUNT)) * BrewHelper.toPpg(num(f.POTENTIAL)) *
                    (num(r.EFFICIENCY) / 100) / BrewHelper.toGal(batch);
                og += points;
                if (!f.excludeIBU) ogExclude += points;
            });
            r.CALCCOLOUR = 1.4922 * Math.pow(mcu, 0.6859);
            r.OG = BrewHelper.toPotential(og);
            r.OG_exclude = BrewHelper.toPotential(ogExclude);
        }
        changeHop(r);
    }

    function keepsOG(r) { return !r.fixIngredients || r.fixIngredients == '0'; }

    function totalYeast(r) {
        return r.YEASTS.YEAST.reduce(function (s, y) { return s + num(y.AMOUNT); }, 0);
    }

    // Cambio de litros. Con la OG fija, los ingredientes acompañan en la misma proporción.
    function setBatch(r, before, after) {
        if (!num(after)) return;
        if (keepsOG(r) && num(before)) {
            var k = after / before, totalAmount = num(r.totalAmount) * k, totalHop = num(r.totalHop), newHop = totalHop * k;
            ferms(r).forEach(function (f) { f.AMOUNT = BrewHelper.round((num(f.PERCENTAGE) / 100) * totalAmount, 1000); });
            hops(r).forEach(function (h) {
                var pct = totalHop ? num(h.AMOUNT) / totalHop * 100 : 0;
                h.AMOUNT = BrewHelper.round((pct / 100) * newHop, 10000);
            });
            if (totalYeast(r)) yeast(r).AMOUNT = Math.ceil(totalYeast(r) * k);
        }
        changeAmount(r);
    }

    // Cambio de eficiencia. Con la OG fija, los mismos granos rinden para más (o menos) litros.
    function setEfficiency(r, before, after) {
        if (!num(after)) return;
        if (keepsOG(r) && num(before)) r.BATCH_SIZE = BrewHelper.round(num(r.BATCH_SIZE) * after / before, 10);
        changeAmount(r);
    }

    // Gramos que hacen falta para la tasa de inóculo elegida.
    function yeastNeeded(r) {
        var need = -BrewCalc.yeastNeed(num(r.BATCH_SIZE), num(r.OG) || 1, 0, num(yeast(r).density), num(r.pitchRate));
        return isFinite(need) ? Math.max(0, Math.ceil(need)) : 0;
    }

    // ---------- Estilo ----------

    var RANGES = [
        { attr: 'OG', label: 'OG', min: 'OG_Min', max: 'OG_Max', dec: 3 },
        { attr: 'FG', label: 'FG', min: 'FG_Min', max: 'FG_Max', dec: 3 },
        { attr: 'CALCIBU', label: 'IBU', min: 'IBU_Min', max: 'IBU_Max', dec: 0 },
        { attr: 'CALCCOLOUR', label: 'SRM', min: 'Colour_Min', max: 'Colour_Max', dec: 1 },
        { attr: 'ABV', label: 'ABV', min: 'ABV_Min', max: 'ABV_Max', dec: 1, unit: '%' }
    ];

    function metrics(r, style) {
        return RANGES.map(function (m) {
            var v = num(r[m.attr]);
            var out = { key: m.attr, label: m.label, text: v.toFixed(m.dec) + (m.unit || ''), state: '' };
            if (style && num(style[m.max])) {
                var min = num(style[m.min]), max = num(style[m.max]), span = (max - min) || 1;
                out.state = v < min ? 'low' : v > max ? 'high' : 'ok';
                out.range = min.toFixed(m.dec) + ' – ' + max.toFixed(m.dec);
                // La franja del estilo ocupa siempre el tercio del medio de la barra.
                out.pos = Math.max(1, Math.min(99, (v - (min - span)) / (3 * span) * 100));
            }
            return out;
        });
    }

    function fitsStyle(r, s) {
        return RANGES.every(function (m) { var v = num(r[m.attr]); return num(s[m.max]) && v >= num(s[m.min]) && v <= num(s[m.max]); });
    }

    // ---------- Catálogos ----------

    var loaded = {};

    // La lista de aguas trae también las privadas de otras personas.
    function visible(kind, it) {
        return kind !== 'water' || it.isPublic || !it.owner || idOf(it.owner) === ($rootScope.user || {})._id;
    }

    function catalog(kind) {
        if (loaded[kind]) return $q.resolve(loaded[kind]);
        var key = 'catalog-' + kind, fields = CATALOG_FIELDS[kind].join(), cached = null;
        try { cached = JSON.parse(window.localStorage.getItem(key)); } catch (e) { /* dañado: se baja de nuevo */ }

        var request = function () {
            return $http.get(window.Native.apiBaseUrl() + '/' + (CATALOG_URL[kind] || kind), { timeout: 30000 }).then(function (res) {
                var seen = {};
                var items = (Array.isArray(res.data) ? res.data : []).filter(function (it) {
                    if (!it || !it.name || !visible(kind, it)) return false;
                    var times = seen[it.name] = (seen[it.name] || 0) + 1;
                    // Dos perfiles de agua con el mismo nombre son aguas distintas; en el resto es un repetido.
                    if (times > 1 && kind === 'water') it.name += ' (' + times + ')';
                    else if (times > 1) return false;
                    return true;
                }).map(function (it) {
                    var out = {};
                    CATALOG_FIELDS[kind].forEach(function (f) { if (it[f] !== undefined && it[f] !== null) out[f] = it[f]; });
                    return out;
                }).sort(function (a, b) { return a.name.localeCompare(b.name); });
                if (!items.length) throw new Error('Catálogo vacío: ' + kind);
                loaded[kind] = items;
                try { window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), fields: fields, items: items })); } catch (e) { /* sin espacio */ }
                return items;
            });
        };

        if (cached && cached.items && cached.items.length) {
            // También se renueva si lo guardó una versión de la app que usaba menos datos.
            if (Date.now() - cached.at > CATALOG_MAX_AGE || cached.fields !== fields) request().catch(angular.noop);
            return $q.resolve(cached.items);
        }
        return request();
    }

    // ---------- Receta ----------

    function shape(r) {
        r.FERMENTABLES = r.FERMENTABLES || {}; r.FERMENTABLES.FERMENTABLE = r.FERMENTABLES.FERMENTABLE || [];
        r.HOPS = r.HOPS || {}; r.HOPS.HOP = r.HOPS.HOP || [];
        r.MISCS = r.MISCS || {}; r.MISCS.MISC = r.MISCS.MISC || [];
        r.YEASTS = r.YEASTS || {}; r.YEASTS.YEAST = r.YEASTS.YEAST || [];
        if (!r.YEASTS.YEAST.length) r.YEASTS.YEAST.push({ NAME: '', VERSION: '1', ATTENUATION: 75, density: 10 });
        r.STYLE = r.STYLE || {};
        r.collaborators = r.collaborators || [];
        r.version = r.version || [];
        return r;
    }

    function defaults() {
        var s = $rootScope.user && $rootScope.user.settings;
        return (s && s.defaultValues) || {};
    }
    function pick(v, fallback) { return v === undefined || v === null ? fallback : v; }

    function blank() {
        var d = defaults(), now = new Date().toISOString();
        function ions() { return { ca: 0, mg: 0, so4: 0, na: 0, cl: 0, hco3: 0, alc: 0 }; }
        var r = shape({
            GrainCalcMethod: '2', fixIngredients: '1', state: 'draft', date: now, modificationDate: now,
            totalAmount: 0, totalAmountMash: 0, totalHop: 0, CALCCOLOUR: 0, CALCIBU: 0, OG: 1, OG_exclude: 1, FG: 1,
            BATCH_SIZE: pick(d.BATCH_SIZE, 20), EFFICIENCY: pick(d.EFFICIENCY, 70), BOIL_TIME: pick(d.BOIL_TIME, 60),
            BREWER: pick(d.BREWER, ($rootScope.user || {}).name), GrainAbsorbtion: d.GrainAbsorbtion || 0.9,
            MASH: { MASH_STEPS: { MASH_STEP: [] } },
            fermentation: { view: 'expand', stages: [] },
            bottling: { sugarType: 'cane', bottles: [] },
            water: { liters: 0, dilution: 0, source: ions(), target: ions(), CaCO3: 0, NaHCO3: 0, CaSO4: 0, CaCl2: 0, MgSO4: 0, NaCl: 0 },
            TopUpWater: 0, isPublic: !!d.isPublic, log: { logs: [] }
        });
        ['WatertoGrainRatio', 'mashTemp', 'lossMashTemp', 'GrainTemp', 'SpargeDeadSpace', 'SpargeTempDesired', 'pitchRate', 'PercentEvap',
         'LitersEvap', 'TrubChillerLosses', 'MashDesiredPH', 'SpargeWhaterDesiredPH', 'phPreBoil', 'phPostBoil'].forEach(function (k) { r[k] = d[k]; });
        BrewCalc.fixEmptyValues(r, d);
        changeYeast(r);
        return r;
    }

    // Deja lista para editar una receta que vino del servidor o del teléfono.
    function prepare(recipe) {
        var r = shape(copy(recipe));
        delete r.tiltValues;      // el servidor las maneja aparte y pueden ser miles
        delete r.download_date;
        if (r.cloneFrom && typeof r.cloneFrom === 'object') r.cloneFrom = { _id: r.cloneFrom._id, NAME: r.cloneFrom.NAME };
        BrewCalc.fixEmptyValues(r, defaults());
        changeYeast(r);
        return r;
    }

    // Copia nueva y propia. No arrastra lo que pertenece a la cocción de la original (bitácora, Tilt, estado).
    function clone(recipe) {
        var r = prepare(recipe), now = new Date().toISOString();
        r.cloneFrom = recipe._id;
        ['_id', '__v', 'code', 'owner', 'publishDate', 'tilt', 'beer_id'].forEach(function (k) { delete r[k]; });
        r.date = r.modificationDate = now;
        r.state = 'draft';
        r.isPublic = !!defaults().isPublic;
        r.starredBy = []; r.clonedBy = []; r.comments = []; r.collaborators = []; r.version = [];
        r.starredByCount = r.clonedByCount = 0;
        r.log = { logs: [] };
        if (r.fermentation) delete r.fermentation.estimateDate;
        ((r.fermentation || {}).stages || []).forEach(function (st) { delete st.alertDone; });
        ((r.bottling || {}).bottles || []).forEach(function (b) { b.used = 0; });
        return r;
    }

    function lastVersion(r) { return r && r.version && r.version.length ? num(r.version[r.version.length - 1].number) : 0; }

    function canEdit(r) {
        var me = $rootScope.user && $rootScope.user._id;
        if (!me || !r || !r.owner) return true;
        return idOf(r.owner) === me || (r.collaborators || []).some(function (c) { return idOf(c) === me; });
    }

    // ---------- Servidor ----------

    function url(id) { return window.Native.apiBaseUrl() + '/recipe' + (id ? '/' + encodeURIComponent(id) : ''); }
    function auth() { return { params: { google_id: $rootScope.user && $rootScope.user.google_id }, timeout: 30000 }; }

    function fetch(id) {
        return $http.get(url(id), auth()).then(function (res) {
            if (!res.data || !res.data._id) return $q.reject({ missing: true });
            return res.data;
        });
    }

    function payload(recipe) {
        var r = copy(recipe);
        delete r.tiltValues;
        delete r.download_date;
        r.BOIL_SIZE = BrewCalc.calculateBoilSize(num(r.BATCH_SIZE), num(r.TrubChillerLosses), num(r.BOIL_TIME), num(r.PercentEvap), num(r.TopUpWater));
        if (r._id) {
            // Al actualizar, el servidor lee owner._id, collaborators[i]._id y cloneFrom._id. Si llegaran
            // como texto (así los devuelve al crear) dejaría la receta sin dueño.
            r.owner = { _id: idOf(r.owner) };
            r.collaborators = r.collaborators.map(function (c) { return { _id: idOf(c) }; });
            r.cloneFrom = r.cloneFrom ? { _id: idOf(r.cloneFrom) } : null;
        }
        return r;
    }

    /*
     * Guarda y devuelve la receta tal como quedó en el servidor.
     * Rechaza con { type: 'conflict' | 'denied' | 'offline' | 'error', message }.
     */
    function save(recipe) {
        return $http.post(url(recipe._id), payload(recipe), auth()).then(function (res) {
            var saved = res.data;
            if (!saved || !saved._id) return $q.reject({ type: 'error' });
            return fetch(saved._id).catch(function () {
                // Se guardó pero no se pudo volver a bajar: se completa lo que al crear viene como texto.
                if (typeof saved.owner === 'string') saved.owner = { _id: saved.owner };
                return saved;
            });
        }, function (res) {
            var message = res.data && res.data.error;
            if (res.status === 501) return $q.reject({ type: 'conflict', message: message });
            if (res.status === 500 && /permiso/i.test(message || '')) return $q.reject({ type: 'denied', message: message });
            if (res.status <= 0) return $q.reject({ type: 'offline' });
            return $q.reject({ type: 'error', message: typeof message === 'string' ? message : null });
        }).then(function (saved) { store(saved); return saved; });
    }

    // ---------- Teléfono ----------

    var LIST_FIELDS = ['_id', 'NAME', 'code', 'tags', 'STYLE', 'OG', 'modificationDate', 'ABV', 'CALCCOLOUR', 'CALCIBU', 'BATCH_SIZE',
        'BREWER', 'fermentation', 'owner', 'publishDate', 'state', 'isPublic'];

    function readJSON(key) { try { return JSON.parse(window.localStorage.getItem(key)); } catch (e) { return null; } }

    function store(recipe) {
        var full = copy(recipe);
        full.download_date = new Date();
        try { window.localStorage.setItem('recipe-' + full._id, JSON.stringify(full)); } catch (e) { /* sin espacio */ }
        $rootScope.recipe = full;

        var row = {}, found = false;
        LIST_FIELDS.forEach(function (f) { row[f] = full[f]; });
        ['recipes', 'recipescolaborate'].forEach(function (key) {
            var list = readJSON(key);
            if (!Array.isArray(list)) return;
            for (var i = 0; i < list.length; i++) if (list[i]._id === row._id) { list[i] = row; found = true; }
            if (key === 'recipes' && !found && idOf(full.owner) === ($rootScope.user || {})._id) list.push(row);
            try { window.localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* sin espacio */ }
        });
    }

    function draftKey(id) { return 'draft-' + (id || 'new'); }

    return {
        HOP_TIMES: HOP_TIMES, DRY_HOP_DAYS: DRY_HOP_DAYS,
        num: num,
        hopIBU: hopIBU, changeAmount: changeAmount, changeHop: changeHop, changeYeast: changeYeast,
        setBatch: setBatch, setEfficiency: setEfficiency, keepsOG: keepsOG, yeastNeeded: yeastNeeded,
        metrics: metrics, fitsStyle: fitsStyle, catalog: catalog,
        blank: blank, prepare: prepare, clone: clone, lastVersion: lastVersion, canEdit: canEdit,
        fetch: fetch, save: save, payload: payload, remember: store,

        cached: function (id) { return readJSON('recipe-' + id); },
        readDraft: function (id) { var d = readJSON(draftKey(id)); return d && d.recipe ? d : null; },
        writeDraft: function (id, recipe) {
            try {
                window.localStorage.setItem(draftKey(id), angular.toJson({ at: Date.now(), recipe: recipe }));
                return true;
            } catch (e) { return false; }
        },
        dropDraft: function (id) { window.localStorage.removeItem(draftKey(id)); }
    };
});
