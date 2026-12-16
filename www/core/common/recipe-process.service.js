/*
 * Cálculos del proceso: agua, macerado, hervido, fermentación y embotellado.
 *
 * Son los mismos del editor web (RecipeCtrl.js, RecipeWaterCtrl.js y FermentationCtrl.js de brew-o-matic),
 * para que una receta dé los mismos números se edite donde se edite. Si cambian allá, cambiarlos acá.
 * Igual que en recipe-editor.service.js, un campo vacío cuenta como 0 en vez de romper el cálculo.
 */
app.factory('RecipeProcess', function (BrewHelper, BrewCalc, FermentableUses) {

    var HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
    var IONS = [
        { key: 'ca', name: 'Ca', wr: 'calcium', group: 'cations', balance: 'Ca_balance' },
        { key: 'mg', name: 'Mg', wr: 'magnesium', group: 'cations', balance: 'Mg_balance' },
        { key: 'so4', name: 'SO₄', wr: 'sulfate', group: 'anions', balance: 'SO4_balance' },
        { key: 'na', name: 'Na', wr: 'sodium', group: 'cations', balance: 'Na_balance' },
        { key: 'cl', name: 'Cl', wr: 'chloride', group: 'anions', balance: 'Cl_balance' },
        { key: 'hco3', name: 'HCO₃', wr: 'bicarbonate', group: 'anions' }
    ];
    var SALTS = ['CaSO4', 'CaCl2', 'MgSO4', 'NaCl', 'NaHCO3', 'CaCO3'];
    var SUGAR = { cane: 1, corn: 0.87, honey: 0.65 };

    function num(v) {
        var n = typeof v === 'number' ? v : parseFloat(v);
        return isFinite(n) ? n : 0;
    }
    function round(v, zeros) { return isFinite(v) ? BrewHelper.round(v, zeros) : 0; }
    function sum(list, fn) { return list.reduce(function (s, x) { return s + num(fn(x)); }, 0); }
    function steps(r) { return r.MASH.MASH_STEPS.MASH_STEP; }
    function stages(r) { return r.fermentation.stages; }
    function bottles(r) { return r.bottling.bottles; }

    // Completa lo que le puede faltar a una receta vieja.
    function shape(r) {
        r.MASH = r.MASH || {}; r.MASH.MASH_STEPS = r.MASH.MASH_STEPS || {};
        r.MASH.MASH_STEPS.MASH_STEP = r.MASH.MASH_STEPS.MASH_STEP || [];
        r.fermentation = r.fermentation || {}; r.fermentation.stages = r.fermentation.stages || [];
        r.bottling = r.bottling || {}; r.bottling.bottles = r.bottling.bottles || [];
        var w = r.water = r.water || {};
        w.source = w.source || {}; w.target = w.target || {};
        r.tags = r.tags || [];
        return r;
    }

    // ---------- Hervido ----------

    // Puntos de densidad que aportan los fermentables que cumplen la condición.
    function points(r, efficiency, liters, use) {
        if (!(liters > 0)) return 0;
        return sum(r.FERMENTABLES.FERMENTABLE, function (f) {
            if (!use(f) || !num(f.POTENTIAL)) return 0;
            return BrewHelper.toLbs(num(f.AMOUNT)) * BrewHelper.toPpg(num(f.POTENTIAL)) * efficiency / BrewHelper.toGal(liters);
        });
    }
    function inMash(f) { var u = FermentableUses.valueOf(f.USE || FermentableUses.defaultValue); return !!u && u.mash; }
    function inBoil(f) { return f.USE === 'Boil'; }

    function boilSize(r) {
        return BrewCalc.calculateBoilSize(num(r.BATCH_SIZE), num(r.TrubChillerLosses), num(r.BOIL_TIME), num(r.PercentEvap), num(r.TopUpWater));
    }

    function boil(r) {
        var batch = num(r.BATCH_SIZE), left = 1 - BrewCalc.evapTotal(num(r.BOIL_TIME), num(r.PercentEvap));
        var before = boilSize(r), after = batch / 0.96 + num(r.TrubChillerLosses), evap = before - after;
        return {
            before: before, after: after, final: batch / 0.96, evap: evap,
            evapPerHour: num(r.BOIL_TIME) ? evap * 60 / num(r.BOIL_TIME) : 0,
            sgBefore: BrewHelper.toPotential(points(r, num(r.EFFICIENCY) / 100, batch, inMash) * left),
            sgAdded: round(BrewHelper.toPotential(points(r, num(r.EFFICIENCY) / 100, batch, inBoil) * left) - 1, 1000)
        };
    }

    // ---------- Macerado y lavado ----------

    // Litros en el macerador al terminar el escalón `index` (-1: antes del primero), partiendo de `liters`.
    function volumeAt(r, index, liters) {
        return liters + sum(steps(r).slice(0, index + 1), function (s) { return s.infuse ? s.INFUSE_AMOUNT : 0; });
    }

    function absorption(r) { return typeof r.GrainAbsorbtion === 'number' ? r.GrainAbsorbtion : 0.9; }

    function totalWater(r) {
        return boilSize(r) + num(r.SpargeDeadSpace) + absorption(r) * num(r.totalAmountMash);
    }

    function mash(r) {
        var kg = num(r.totalAmountMash), strike = num(r.StrikeWater), ratio = num(r.WatertoGrainRatio), temp = num(r.mashTemp);
        var added = volumeAt(r, steps(r).length - 1, 0), total = totalWater(r), from = 0;
        return {
            grain: kg, total: total, added: added, volume: strike + kg,
            sparge: total - added - strike - num(r.TopUpWater),
            strikeTemp: (ratio ? (temp - num(r.GrainTemp)) * 0.417 / ratio : 0) + temp + num(r.lossMashTemp),
            firstRun: BrewHelper.toPotential(points(r, 0.75, strike, inMash)),
            minutes: sum(steps(r), function (s) { return s.STEP_TIME; }),
            steps: steps(r).map(function (s, i) {
                var out = { from: from, volume: volumeAt(r, i, strike + kg) };
                from += num(s.STEP_TIME);
                return out;
            })
        };
    }

    function setStrikeWater(r) {
        if (num(r.totalAmountMash)) r.WatertoGrainRatio = round(num(r.StrikeWater) / num(r.totalAmountMash), 10);
    }
    function setRatio(r) { r.StrikeWater = round(num(r.WatertoGrainRatio) * num(r.totalAmountMash), 10); }

    function addStep(r) {
        var last = steps(r)[steps(r).length - 1], temp = last ? last.END_TEMP : r.mashTemp;
        var step = {
            NAME: null, TYPE: 'Infusion', infuse: false, decoction: false, INFUSE_AMOUNT: 0, INFUSE_TEMP: 100, STEP_TIME: 0,
            STEP_TEMP: temp, END_TEMP: temp, DESCRIPTION: null, WATER_GRAIN_RATIO: r.WatertoGrainRatio, DECOCTION_AMT: 0, recirculate: false
        };
        steps(r).push(step);
        return step;
    }

    // Agua a agregar o mosto a sacar para subir de la temperatura inicial a la final del escalón.
    function changeStepTemp(r, step) {
        var i = steps(r).indexOf(step), kg = num(r.totalAmountMash), strike = num(r.StrikeWater);
        var from = num(step.STEP_TEMP), to = num(step.END_TEMP), water = num(step.INFUSE_TEMP);
        var ratio = i === 0 ? num(r.WatertoGrainRatio) : kg ? volumeAt(r, i - 1, strike) / kg : 0;
        step.INFUSE_AMOUNT = Math.max(0, round(kg * (0.417 + ratio) * (to - from) / (water - to), 10));
        step.DECOCTION_AMT = Math.max(0, round(volumeAt(r, i - 1, strike + kg) * (to - from) / (100 - from), 10));
    }

    function stepAction(step) { return step.infuse ? 'infuse' : step.decoction ? 'decoction' : 'none'; }
    function setStepAction(step, action) {
        step.infuse = action === 'infuse';
        step.decoction = action === 'decoction';
    }

    // ---------- Agua ----------

    function waterInput(r) {
        var w = r.water, input = { dilution: num(w.dilution), mashvolume: num(w.liters), source: [], target: [] };
        IONS.forEach(function (ion) { input.source.push(num(w.source[ion.key])); input.target.push(num(w.target[ion.key])); });
        SALTS.forEach(function (s) { input[s] = num(w[s]); });
        return input;
    }

    function water(r) {
        var input = waterInput(r), out = { diluted: [], diff: [], salts: [], result: [], adjusted: [] };
        // Sin litros no se sabe cuánto concentra cada gramo: se muestra el agua sin sales.
        if (!input.mashvolume) SALTS.forEach(function (s) { input[s] = 0; });
        window.bfWater.recalculate(input, out);
        r.water.source.alc = input.source[6];
        return {
            ions: IONS.map(function (ion, i) {
                return {
                    key: ion.key, name: ion.name, target: input.target[i], adjusted: num(out.adjusted[i]), salts: num(out.salts[i]),
                    diff: num(out.result[i].value), near: !!out.result[i].range, level: ion.balance ? out[ion.balance] : null
                };
            }),
            alkalinity: num(out.adjusted[6]), flavor: out.SO4Cl_balance, beer: out.Alkalinity_balance
        };
    }

    /*
     * Cantidad de cada sal que deja el agua lo más cerca posible del objetivo.
     * La web lo resuelve probando combinaciones de a un gramo: en un teléfono tarda demasiado. Acá se ajusta de a
     * una sal por vez hasta que ninguna mejora el resultado (mínimos cuadrados, sin cantidades negativas).
     */
    function suggestSalts(r) {
        var input = waterInput(r), liters = input.mashvolume;
        function ionsWith(salt, grams) {
            var out = { diluted: [], diff: [], salts: [], result: [], adjusted: [] }, one = angular.copy(input);
            SALTS.forEach(function (s) { one[s] = s === salt ? grams : 0; });
            window.bfWater.recalculate(one, out);
            return out;
        }
        // Se mide con mucha cantidad porque el resultado viene redondeado. El índice 6 es la alcalinidad.
        var gives = SALTS.map(function (s) { return ionsWith(s, 1000 * liters).salts.map(function (v) { return num(v) / (1000 * liters); }); });
        var now = ionsWith(null, 0), missing = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return num(input.target[i] || (i === 6 && input.target[5] * 50 / 61)) - num(now.diluted[i]); });
        var grams = SALTS.map(function () { return 0; });
        for (var turn = 0; turn < 500; turn++) {
            gives.forEach(function (give, j) {
                var up = 0, down = 0;
                give.forEach(function (g, i) { up += g * missing[i]; down += g * g; });
                var next = Math.max(0, grams[j] + up / down), change = next - grams[j];
                give.forEach(function (g, i) { missing[i] -= g * change; });
                grams[j] = next;
            });
        }
        SALTS.forEach(function (s, j) { r.water[s] = round(grams[j], 10); });
    }

    // Copia los valores de un perfil de agua como origen o como objetivo.
    function useProfile(r, side, report) {
        IONS.forEach(function (ion) { r.water[side][ion.key] = num(report[ion.group] && report[ion.group][ion.wr]); });
        r.water[side === 'source' ? 'selectedSource' : 'selectedTarget'] = report._id;
    }

    function profileText(report) {
        return IONS.slice(0, 5).map(function (ion) { return ion.name + ' ' + Math.round(num(report[ion.group] && report[ion.group][ion.wr])); }).join(' · ');
    }

    // ---------- Fermentación ----------

    function stageMs(s) { return num(s.duration) * (s.durationMode === 'Horas' ? HOUR : DAY); }

    // Litros al empezar la etapa `index`; con index = cantidad de etapas, los que quedan para envasar.
    function litersAt(r, index) {
        return num(r.BATCH_SIZE) - sum(stages(r).slice(0, index), function (s) { return s.transferring ? s.losses : 0; });
    }

    function ferment(r) {
        var total = sum(stages(r), stageMs), f = r.fermentation, hours = Math.round(total / HOUR);
        return {
            days: Math.floor(hours / 24), hours: hours % 24,
            end: f.estimateDate ? new Date(new Date(f.estimateDate).getTime() + total) : null,
            final: litersAt(r, stages(r).length),
            lost: num(r.BATCH_SIZE) - litersAt(r, stages(r).length)
        };
    }

    function addStage(r) {
        var last = stages(r)[stages(r).length - 1];
        var stage = {
            title: null, duration: 0, durationMode: 'Dias', transferring: false, losses: 0,
            temperature: last ? last.temperatureEnd : null, temperatureEnd: null, action: null
        };
        stages(r).push(stage);
        return stage;
    }

    // Cambia el inicio y vuelve a armar los avisos de las etapas que pasaron a estar en el futuro.
    function setStart(r, date) {
        if (!date) { delete r.fermentation.estimateDate; return; }
        r.fermentation.estimateDate = date.toISOString();
        var at = date.getTime();
        stages(r).forEach(function (s) {
            if (s.alertDone && at > Date.now()) s.alertDone = false;
            at += stageMs(s);
        });
    }

    // ---------- Embotellado ----------

    function bottling(r) {
        var b = r.bottling, toBottle = litersAt(r, stages(r).length);
        function liters(type) {
            return sum(bottles(r), function (x) { return !type || x.carbonatationType === type ? num(x.size) * num(x.amount) : 0; });
        }
        var smallest = bottles(r).reduce(function (m, x) { return num(x.size) && (!m || num(x.size) < m) ? num(x.size) : m; }, 0);
        var out = { toBottle: toBottle, bottled: liters(), sugarLiters: liters('sugar'), co2Liters: liters('co2') };
        out.rest = toBottle - out.bottled;
        // El margen de un milésimo evita que 24 - 23.999999 cuente como que sobra cerveza.
        out.status = out.rest < -smallest - 0.001 ? 'over' : out.rest < -0.001 ? 'last' : smallest && out.rest < smallest ? 'full' : 'room';
        out.count = sum(bottles(r), function (x) { return x.amount; });
        out.left = sum(bottles(r), function (x) { return num(x.amount) - num(x.used); });
        out.leftLiters = sum(bottles(r), function (x) { return num(x.size) * (num(x.amount) - num(x.used)); });

        var s = b.sugar || {}, c = b.co2 || {};
        if (num(s.desiredVol) && typeof s.temperature === 'number') {
            var f = 9 * s.temperature / 5 + 32;
            out.residual = 3.0378 - 0.050062 * f + 0.0002655 * f * f;
            out.gramsLiter = Math.max(0, round((num(s.desiredVol) - out.residual) * 4.23 / (SUGAR[s.sugarType] || 1), 10));
            out.sugar = out.gramsLiter * out.sugarLiters;
        }
        if (num(c.desiredVol) && typeof c.temperature === 'number') {
            var t = (212 - 32) / 100 * c.temperature + 32, v = num(c.desiredVol);
            out.psi = Math.max(0, round(-16.6999 - 0.0101059 * t + 0.00116512 * t * t + 0.173354 * t * v + 4.24267 * v - 0.0684226 * v * v, 10));
            out.bar = round(out.psi / 14.5038, 100);
        }
        return out;
    }

    function addBottle(r) {
        var b = { bottleType: null, size: null, amount: 0, used: 0, subTotal: Math.max(0, round(bottling(r).rest, 100)), carbonatationType: 'sugar' };
        bottles(r).push(b);
        return b;
    }
    // Con los litros fijos, cuántas botellas hacen falta.
    function bottlesFromLiters(b) { b.amount = num(b.size) ? Math.round(num(b.subTotal) / num(b.size)) : 0; }
    function litersFromBottles(b) { b.subTotal = round(num(b.size) * num(b.amount), 100); }
    function setBottleType(b, type) {
        b.bottleType = type.name;
        if (!num(type.size)) return;
        b.size = type.size; b.colour = type.colour;
        bottlesFromLiters(b);
    }

    function maxFermentTemp(r) {
        return stages(r).reduce(function (m, s) { return Math.max(m, num(s.temperature), num(s.temperatureEnd)); }, 0);
    }
    function styleCO2(style) { return style ? round((num(style.co2_max) + num(style.co2_min)) / 2, 100) : 0; }

    // ---------- Listas ----------

    function move(list, item, by) {
        var i = list.indexOf(item), to = i + by;
        if (i < 0 || to < 0 || to >= list.length) return;
        list.splice(i, 1);
        list.splice(to, 0, item);
    }

    return {
        IONS: IONS, SALTS: SALTS, num: num, shape: shape, move: move,
        steps: steps, stages: stages, bottles: bottles,
        boil: boil, mash: mash, totalWater: totalWater,
        setStrikeWater: setStrikeWater, setRatio: setRatio,
        addStep: addStep, changeStepTemp: changeStepTemp, stepAction: stepAction, setStepAction: setStepAction,
        water: water, suggestSalts: suggestSalts, useProfile: useProfile, profileText: profileText,
        ferment: ferment, litersAt: litersAt, addStage: addStage, setStart: setStart,
        bottling: bottling, addBottle: addBottle, setBottleType: setBottleType,
        bottlesFromLiters: bottlesFromLiters, litersFromBottles: litersFromBottles,
        maxFermentTemp: maxFermentTemp, styleCO2: styleCO2
    };
});
