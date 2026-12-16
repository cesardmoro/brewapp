/*
 * Arma el paso a paso del día de cocción a partir de la receta (modelo de Brew-o-Matic)
 * y guarda el progreso en el teléfono para que sobreviva si se cierra la app.
 *
 * Los volúmenes y temperaturas se calculan con las mismas fórmulas que la web
 * (BrewCalc en brew-o-matic/public/js/helper.js y RecipeCtrl.js), así los números
 * coinciden con lo que el cervecero ve al armar la receta.
 */
app.factory('BrewDay', function () {

    // ---------- Helpers ----------
    function n(v) { return v === undefined || v === null || v === '' || isNaN(parseFloat(v)) ? null : parseFloat(v); }
    function list(obj, key) { return (obj && obj[key]) || []; }
    function r1(v) { return Math.round(v * 10) / 10; }
    function dec(v) { return n(v) === null ? null : I18n.number(Math.round(n(v) * 100) / 100); }
    function liters(v) { return I18n.number(r1(v)) + ' L'; }
    function grams(kg) { return kg ? Math.round(kg * 1000) : 0; }
    function kgOrG(kg) { return kg >= 1 ? I18n.number(r1(kg)) + ' kg' : grams(kg) + ' g'; }
    function sg(pts) { return (1 + pts / 1000).toFixed(3); }
    function duration(min) {
        var h = Math.floor(min / 60), m = Math.round(min % 60);
        return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
    }
    function fact(label, value) { return value === null || value === undefined || value === '' ? null : [label, value]; }

    var HOP_FORMS = ['Pellet', 'Whole Leaf', 'Plug'];
    var SALTS = ['CaSO4', 'CaCl2', 'MgSO4', 'NaCl', 'NaHCO3', 'CaCO3'];

    function hops(recipe, use) { return list(recipe.HOPS, 'HOP').filter(function (h) { return h.USE === use; }); }
    function miscs(recipe, use) { return list(recipe.MISCS, 'MISC').filter(function (m) { return (m.USE || 'Boil') === use; }); }
    function fermentables(recipe, uses) {
        return list(recipe.FERMENTABLES, 'FERMENTABLE').filter(function (f) { return uses.indexOf(f.USE || 'Mash') !== -1; });
    }
    function hopDetail(h, extra) {
        var parts = [grams(h.AMOUNT) + ' g'];
        if (h.ALPHA) parts.push(h.ALPHA + '% AA');
        if (HOP_FORMS.indexOf(h.FORM) !== -1) parts.push(I18n.value('hopForm', h.FORM));
        if (extra) parts.push(extra);
        return parts.join(' · ');
    }
    function miscDetail(m, extra) {
        return [m.AMOUNT ? grams(m.AMOUNT) + ' g' : null, extra].filter(Boolean).join(' · ');
    }

    // Evaporación total (misma fórmula que BrewCalc.evapTotal de la web).
    function evapTotal(boilTime, perHour) {
        var hours = Math.floor(boilTime / 60);
        var rest = (boilTime % 60) / 60;
        var keep = 1 - rest * perHour / 100;
        for (var i = 0; i < hours; i++) keep *= 1 - perHour / 100;
        return 1 - keep;
    }

    // Volúmenes, temperaturas y densidades del día.
    function calc(recipe) {
        var mashSteps = list(recipe.MASH && recipe.MASH.MASH_STEPS, 'MASH_STEP');
        var batch = n(recipe.BATCH_SIZE);
        var boilTime = n(recipe.BOIL_TIME) || 60;
        var evapPct = n(recipe.PercentEvap) || 10;
        var trub = n(recipe.TrubChillerLosses) || 0;
        var topUp = n(recipe.TopUpWater) || 0;
        var ratio = n(recipe.WatertoGrainRatio) || 3;
        var mashKg = n(recipe.totalAmountMash) ||
            fermentables(recipe, ['Mash', 'Recirculating']).reduce(function (s, f) { return s + (n(f.AMOUNT) || 0); }, 0);
        var strike = n(recipe.StrikeWater) || (mashKg ? r1(ratio * mashKg) : null);
        var infused = mashSteps.reduce(function (s, st) { return s + (st.infuse ? n(st.INFUSE_AMOUNT) || 0 : 0); }, 0);
        var mashTemp = n(recipe.mashTemp) || n(mashSteps[0] && mashSteps[0].STEP_TEMP) || 66;
        var grainTemp = n(recipe.GrainTemp) || 25;

        var c = { boilTime: boilTime, mashKg: mashKg, strike: strike, ratio: ratio, grainTemp: grainTemp, topUp: topUp, trub: trub };
        c.evap = evapTotal(boilTime, evapPct);
        c.evapPct = evapPct;
        if (batch) {
            c.postBoil = batch / 0.96 + trub;
            c.boilSize = c.postBoil / (1 - c.evap) + topUp;
            c.totalWater = c.boilSize + (n(recipe.SpargeDeadSpace) || 0) + (n(recipe.GrainAbsorbtion) || 0.9) * (mashKg || 0);
            c.sparge = strike !== null ? c.totalWater - infused - strike - topUp : null;
            if (c.sparge !== null && c.sparge < 0) c.sparge = 0;
        }
        c.strikeTemp = (mashTemp - grainTemp) * 0.417 / ratio + mashTemp + (n(recipe.lossMashTemp) || 0);

        var og = n(recipe.OG);
        if (og && og > 1) {
            // Los azúcares que van al hervor todavía no están en el mosto de pre-hervor.
            var boilPts = batch ? fermentables(recipe, ['Boil']).reduce(function (sum, f) {
                var pot = n(f.POTENTIAL) && n(f.POTENTIAL) > 1 ? n(f.POTENTIAL) : 1.046;
                return sum + (n(f.AMOUNT) || 0) * 2.20462 * (pot - 1) * 1000 / (batch * 0.264172);
            }, 0) : 0;
            var ogPts = Math.max(0, (og - 1) * 1000 - boilPts);
            var postPts = batch && topUp && batch > topUp ? ogPts * batch / (batch - topUp) : ogPts;
            c.preBoilSG = sg(postPts * (1 - c.evap));
        }
        c.mashVolume = function (i) {
            var v = strike || 0;
            for (var k = 0; k <= i; k++) if (mashSteps[k] && mashSteps[k].infuse) v += n(mashSteps[k].INFUSE_AMOUNT) || 0;
            return v;
        };
        c.totalMinutes = (n(recipe.timeWaterMash) || 0) +
            mashSteps.reduce(function (s, st) { return s + (n(st.STEP_TIME) || 0); }, 0) +
            (n(recipe.spargeDuration) || 0) + (n(recipe.preBoilTime) || 0) + boilTime + (n(recipe.coolingTime) || 0);
        return c;
    }

    // ---------- Técnica de cada adición del hervor ----------
    // Criterio estándar de utilización del lúpulo: cuanto más hierve, más amargor
    // (isomerización de alfa ácidos) y menos aroma (los aceites se evaporan).
    function hopTechnique(h, at, boil) {
        if (h.USE === 'First Wort') {
            return { kind: I18n.t('hop.fwKind'), tech: I18n.t('hop.fwTech') };
        }
        if (h.USE === 'Aroma') {
            return {
                kind: I18n.t('hop.wpKind'),
                tech: I18n.t('hop.wpTech', { min: n(h.TIME) ? h.TIME : '10–20' })
            };
        }
        if (at >= 45) return { kind: I18n.t('hop.bitterKind'), tech: I18n.t('hop.bitterTech') };
        if (at >= 20) return { kind: I18n.t('hop.bitterFlavorKind'), tech: I18n.t('hop.bitterFlavorTech') };
        if (at > 5) return { kind: I18n.t('hop.flavorKind'), tech: I18n.t('hop.flavorTech') };
        return { kind: I18n.t('hop.aromaKind'), tech: I18n.t('hop.aromaTech') };
    }

    function miscTechnique(m) {
        var name = (m.NAME || '').toLowerCase();
        if (m.TYPE === 'Fining' || /irish|whirlfloc|musgo|clarif/.test(name)) {
            return { kind: I18n.t('misc.fining'), tech: I18n.t('misc.finingTech') };
        }
        if (/nutri|levadur/.test(name)) return { kind: I18n.t('misc.nutrient'), tech: I18n.t('misc.nutrientTech') };
        if (m.TYPE === 'Spice' || m.TYPE === 'Herb' || m.TYPE === 'Flavor') {
            return { kind: m.TYPE === 'Herb' ? I18n.t('misc.herb') : m.TYPE === 'Spice' ? I18n.t('misc.spice') : I18n.t('misc.flavor'), tech: I18n.t('misc.spiceTech') };
        }
        if (m.TYPE === 'Water Agent') return { kind: I18n.t('misc.water'), tech: I18n.t('misc.waterTech') };
        return { kind: I18n.t('misc.other'), tech: null };
    }

    function boilAdditions(recipe, boil) {
        var adds = [];
        function push(item, at, t, extra) {
            adds.push({ name: item.NAME, amount: extra, kind: t.kind, tech: t.tech, at: at });
        }
        hops(recipe, 'First Wort').forEach(function (h) { push(h, boil, hopTechnique(h, boil, boil), hopDetail(h)); });
        hops(recipe, 'Boil').forEach(function (h) {
            var at = Math.min(boil, n(h.TIME) || 0);
            push(h, at, hopTechnique(h, at, boil), hopDetail(h));
        });
        miscs(recipe, 'Boil').forEach(function (m) {
            var at = Math.min(boil, n(m.TIME) || 0);
            push(m, at, miscTechnique(m), miscDetail(m));
        });
        hops(recipe, 'Aroma').forEach(function (h) { push(h, 0, hopTechnique(h, 0, boil), hopDetail(h)); });
        return adds.sort(function (a, b) { return b.at - a.at; });
    }

    // ---------- Métodos de lavado ----------
    function spargeMethods(recipe, c) {
        var temp = n(recipe.SpargeTempDesired) || 76;
        var water = c.sparge ? liters(c.sparge) : I18n.t('sparge.waterNoun');
        var half = c.sparge ? liters(c.sparge / 2) : I18n.t('sparge.halfNoun');
        var target = c.boilSize ? liters(c.boilSize) : I18n.t('brew.preBoilNoun');
        var minutes = n(recipe.spargeDuration);
        var flow = c.boilSize && minutes ? r1(c.boilSize / minutes) : null;
        return [
            {
                key: 'fly', label: I18n.t('sparge.fly'),
                howto: [
                    I18n.t('sparge.fly1'),
                    I18n.t('sparge.fly2', { flow: flow ? ' (≈ ' + I18n.number(flow) + ' L/min)' : '', temp: temp }),
                    I18n.t('sparge.fly3'),
                    I18n.t('sparge.fly4', { target: target })
                ],
                cut: [I18n.t('sparge.reached', { target: target }), I18n.t('sparge.cutSG'), I18n.t('sparge.cutPH')]
            },
            {
                key: 'batch', label: I18n.t('sparge.batch'),
                howto: [
                    I18n.t('sparge.batch1'),
                    I18n.t('sparge.batch2', { half: half, temp: temp }),
                    I18n.t('sparge.batch3'),
                    I18n.t('sparge.batch4', { water: water, target: target })
                ],
                cut: [I18n.t('sparge.batchCut', { target: target })]
            },
            {
                key: 'biab', label: 'BIAB',
                howto: [
                    I18n.t('sparge.biab1'),
                    I18n.t('sparge.biab2', { temp: temp }),
                    I18n.t('sparge.biab3', { target: target })
                ],
                cut: [I18n.t('sparge.reached', { target: target })]
            }
        ];
    }

    function spargeTips(recipe) {
        var temp = n(recipe.SpargeTempDesired) || 76;
        var ph = n(recipe.SpargeWhaterDesiredPH);
        return [
            I18n.t('sparge.tip1'),
            I18n.t('sparge.tip2', { temp: temp }),
            I18n.t('sparge.tip3', { target: ph ? I18n.t('brew.target', { v: dec(ph) }) : '' }),
            I18n.t('sparge.tip4')
        ];
    }

    function stageLabel(st) {
        var dur = n(st.duration) ? (st.durationMode === 'Horas' ? st.duration + ' h' : I18n.t('stage.days', { n: st.duration })) : '';
        var temp = n(st.temperature) ? st.temperature + (n(st.temperatureEnd) && st.temperatureEnd != st.temperature ? '→' + st.temperatureEnd : '') + ' °C' : '';
        return [dur, temp, st.transferring ? I18n.t('stage.transfer') : ''].filter(Boolean).join(' · ');
    }

    function firstFermentTemp(recipe) {
        var st = recipe.fermentation && recipe.fermentation.stages && recipe.fermentation.stages[0];
        return st && n(st.temperature);
    }

    // ---------- Pasos ----------
    function build(recipe) {
        var c = calc(recipe);
        var steps = [];
        var mashSteps = list(recipe.MASH && recipe.MASH.MASH_STEPS, 'MASH_STEP');
        var boil = c.boilTime;
        var yeasts = list(recipe.YEASTS, 'YEAST');
        var stages = (recipe.fermentation && recipe.fermentation.stages) || [];

        // 0. Resumen
        steps.push({
            key: 'summary', icon: 'ion-document-text', title: I18n.t('brew.summary'),
            subtitle: (recipe.STYLE && recipe.STYLE.NAME ? recipe.STYLE.NAME + ' · ' : '') + I18n.t('brew.today'),
            facts: [
                fact(I18n.t('brew.finalVolume'), n(recipe.BATCH_SIZE) ? liters(recipe.BATCH_SIZE) : null),
                fact(I18n.t('brew.totalWater'), c.totalWater ? liters(c.totalWater) : null),
                fact('OG / FG', n(recipe.OG) ? parseFloat(recipe.OG).toFixed(3) + (n(recipe.FG) ? ' / ' + parseFloat(recipe.FG).toFixed(3) : '') : null),
                fact(I18n.t('brew.alcohol'), n(recipe.ABV) ? r1(recipe.ABV) + '%' : null),
                fact(I18n.t('brew.bitterness'), n(recipe.CALCIBU) ? Math.round(recipe.CALCIBU) + ' IBU' : null),
                fact(I18n.t('brew.color'), n(recipe.CALCCOLOUR) ? Math.round(recipe.CALCCOLOUR) + ' SRM' : null),
                fact(I18n.t('brew.efficiency'), n(recipe.EFFICIENCY) ? Math.round(recipe.EFFICIENCY) + '%' : null),
                fact(I18n.t('brew.totalTime'), c.totalMinutes ? duration(c.totalMinutes) : null)
            ].filter(Boolean),
            lists: [{
                title: I18n.t('brew.schedule'),
                items: [
                    n(recipe.timeWaterMash) ? { label: I18n.t('brew.heatWater'), detail: duration(n(recipe.timeWaterMash)) } : null
                ].concat(mashSteps.map(function (s, i) {
                    return n(s.STEP_TIME) ? { label: I18n.t('brew.mash') + (mashSteps.length > 1 ? ' · ' + (s.NAME || I18n.t('brew.stepN', { n: i + 1 })) : ''), detail: duration(n(s.STEP_TIME)) + (n(s.STEP_TEMP) ? ' ' + I18n.t('brew.atTemp', { temp: s.STEP_TEMP }) : '') } : null;
                })).concat([
                    n(recipe.spargeDuration) ? { label: I18n.t('brew.sparge'), detail: duration(n(recipe.spargeDuration)) } : null,
                    n(recipe.preBoilTime) ? { label: I18n.t('brew.toBoil'), detail: duration(n(recipe.preBoilTime)) } : null,
                    { label: I18n.t('brew.boil'), detail: duration(boil) },
                    n(recipe.coolingTime) ? { label: I18n.t('brew.chill'), detail: duration(n(recipe.coolingTime)) } : null
                ]).filter(Boolean)
            }]
        });

        // 1. Agua y molienda
        var salts = SALTS.filter(function (s) { return recipe.water && n(recipe.water[s]) > 0; }).map(function (s) {
            return { label: I18n.value('salt', s), detail: dec(recipe.water[s]) + ' g', group: I18n.t('brew.salts') };
        });
        var waterMiscs = miscs(recipe, 'Licor').map(function (m) { return { label: m.NAME, detail: miscDetail(m, I18n.t('brew.toWater')), group: I18n.t('brew.toWaterGroup') }; });
        var grains = fermentables(recipe, ['Mash', 'Recirculating']).map(function (f) {
            return { label: f.NAME, detail: (n(f.AMOUNT) ? kgOrG(n(f.AMOUNT)) : '') + (n(f.PERCENTAGE) ? ' · ' + Math.round(f.PERCENTAGE) + '%' : '') + (f.USE === 'Recirculating' ? ' · ' + I18n.t('brew.inRecirc') : ''), group: I18n.t('brew.grains') };
        });
        steps.push({
            key: 'prep', icon: 'ion-clipboard', title: I18n.t('brew.prep'),
            subtitle: I18n.t('brew.prepSub'),
            facts: [
                fact(I18n.t('brew.strikeWater'), c.strike ? liters(c.strike) : null),
                fact(I18n.t('brew.heatTo'), c.strike ? Math.round(c.strikeTemp) + ' °C' : null),
                fact(I18n.t('brew.spargeWater'), c.sparge !== null && c.sparge !== undefined ? liters(c.sparge) : null),
                fact(I18n.t('brew.totalWater'), c.totalWater ? liters(c.totalWater) : null),
                fact(I18n.t('brew.mashGrains'), c.mashKg ? kgOrG(c.mashKg) : null),
                fact(I18n.t('brew.ratio'), dec(c.ratio) + ' L/kg'),
                fact(I18n.t('brew.grainTemp'), c.grainTemp + ' °C'),
                fact(I18n.t('brew.treatWater'), recipe.water && n(recipe.water.liters) ? liters(recipe.water.liters) : null)
            ].filter(Boolean),
            checklist: grains.concat(salts, waterMiscs),
            timer: n(recipe.timeWaterMash) ? { minutes: n(recipe.timeWaterMash), label: I18n.t('brew.heatWater') } : null
        });

        // 2. Macerado (una tarjeta por escalón)
        mashSteps.forEach(function (s, i) {
            var first = i === 0, last = i === mashSteps.length - 1;
            var items = [];
            if (first) {
                items = items.concat(hops(recipe, 'Mash').map(function (h) { return { label: h.NAME, detail: hopDetail(h, I18n.t('brew.toMash')) }; }));
                items = items.concat(miscs(recipe, 'Mash').map(function (m) { return { label: m.NAME, detail: miscDetail(m, I18n.t('brew.toMash')) }; }));
            }
            if (last) {
                items = items.concat(fermentables(recipe, ['Recirculating']).map(function (f) { return { label: f.NAME, detail: kgOrG(n(f.AMOUNT) || 0) + ' · ' + I18n.t('brew.inRecirc') }; }));
            }
            var action = s.infuse && n(s.INFUSE_AMOUNT) ? I18n.t('brew.infuse', { vol: liters(s.INFUSE_AMOUNT), temp: s.INFUSE_TEMP || '?' }) :
                s.decoction && n(s.DECOCTION_AMT) ? I18n.t('brew.decoct', { vol: liters(s.DECOCTION_AMT) }) : null;
            steps.push({
                key: 'mash-' + i, icon: 'ion-thermometer',
                title: I18n.t('brew.mash') + (mashSteps.length > 1 ? ' · ' + (s.NAME || I18n.t('brew.StepN', { n: i + 1 })) : ''),
                subtitle: (first && c.strike ? I18n.t('brew.doughIn', { temp: Math.round(c.strikeTemp) }) + ' ' : '') +
                    (n(s.STEP_TEMP) ? I18n.t('brew.hold', { temp: s.STEP_TEMP }) : I18n.t('brew.mashStep')) + (n(s.STEP_TIME) ? ' ' + I18n.t('brew.for', { n: s.STEP_TIME }) : ''),
                facts: [
                    fact(I18n.t('brew.temp'), n(s.STEP_TEMP) ? s.STEP_TEMP + ' °C' + (n(s.END_TEMP) && s.END_TEMP != s.STEP_TEMP ? ' → ' + s.END_TEMP + ' °C' : '') : null),
                    fact(I18n.t('brew.duration'), n(s.STEP_TIME) ? s.STEP_TIME + ' min' : null),
                    fact(I18n.t('brew.mashWater'), c.strike ? liters(c.mashVolume(i)) : null),
                    fact(I18n.t('brew.targetPH'), first && n(recipe.MashDesiredPH) ? dec(recipe.MashDesiredPH) : null),
                    fact(I18n.t('brew.recirculate'), s.recirculate ? I18n.t('brew.yes') : null)
                ].filter(Boolean),
                action: action,
                tips: first ? [
                    I18n.t('mash.tip1'),
                    I18n.t('mash.tip2'),
                    I18n.t('mash.tip3') + (n(recipe.MashDesiredPH) ? ' ' + I18n.t('mash.tip3ph', { target: I18n.t('brew.target', { v: dec(recipe.MashDesiredPH) }) }) : '')
                ] : null,
                note: s.DESCRIPTION,
                checklist: items,
                timer: n(s.STEP_TIME) ? { minutes: n(s.STEP_TIME), label: I18n.t('brew.mash') } : null
            });
        });

        // 3. Lavado
        steps.push({
            key: 'sparge', icon: 'ion-waterdrop', title: I18n.t('brew.sparge'),
            subtitle: I18n.t('brew.spargeSub', { target: c.boilSize ? liters(c.boilSize) : I18n.t('brew.preBoilNoun') }),
            facts: [
                fact(I18n.t('brew.spargeWater'), c.sparge !== null && c.sparge !== undefined ? liters(c.sparge) : null),
                fact(I18n.t('brew.waterTemp'), n(recipe.SpargeTempDesired) ? recipe.SpargeTempDesired + ' °C' : null),
                fact(I18n.t('brew.waterPH'), n(recipe.SpargeWhaterDesiredPH) ? dec(recipe.SpargeWhaterDesiredPH) : null),
                fact(I18n.t('brew.collect'), c.boilSize ? liters(c.boilSize) : null),
                fact(I18n.t('brew.deadSpace'), n(recipe.SpargeDeadSpace) ? liters(recipe.SpargeDeadSpace) : null)
            ].filter(Boolean),
            methods: spargeMethods(recipe, c),
            tips: spargeTips(recipe),
            checklist: hops(recipe, 'First Wort').map(function (h) { return { label: h.NAME, detail: hopDetail(h, I18n.t('brew.firstWort')) }; }),
            timer: n(recipe.spargeDuration) ? { minutes: n(recipe.spargeDuration), label: I18n.t('brew.sparge') } : null
        });

        // 4. Pre-hervor
        steps.push({
            key: 'preboil', icon: 'ion-speedometer', title: I18n.t('brew.preBoil'),
            subtitle: I18n.t('brew.preBoilSub'),
            facts: [
                fact(I18n.t('brew.preBoilVol'), c.boilSize ? liters(c.boilSize) : null),
                fact(I18n.t('brew.preBoilSG'), c.preBoilSG ? '≈ ' + c.preBoilSG : null),
                fact(I18n.t('brew.preBoilPH'), n(recipe.phPreBoil) ? dec(recipe.phPreBoil) : null),
                fact(I18n.t('brew.evap'), Math.round(c.evap * 100) + '% (' + c.evapPct + '%/h)')
            ].filter(Boolean),
            note: c.preBoilSG ? I18n.t('brew.preBoilNote') : null,
            timer: n(recipe.preBoilTime) ? { minutes: n(recipe.preBoilTime), label: I18n.t('brew.toBoil') } : null
        });

        // 5. Hervor
        var boilSugars = fermentables(recipe, ['Boil']).map(function (f) { return { label: f.NAME, detail: kgOrG(n(f.AMOUNT) || 0) + ' · ' + I18n.t('brew.boilSugar') }; });
        steps.push({
            key: 'boil', icon: 'ion-flame', title: I18n.t('brew.boil'),
            subtitle: I18n.t('brew.boilSub', { n: boil }),
            facts: [
                fact(I18n.t('brew.postBoilVol'), c.postBoil ? liters(c.postBoil) : null),
                fact(I18n.t('brew.postBoilPH'), n(recipe.phPostBoil) ? dec(recipe.phPostBoil) : null)
            ].filter(Boolean),
            additions: boilAdditions(recipe, boil),
            checklist: boilSugars,
            tips: [
                I18n.t('boil.tip1'),
                I18n.t('boil.tip2'),
                I18n.t('boil.tip3'),
                I18n.t('boil.tip4')
            ],
            timer: { minutes: boil, label: I18n.t('brew.boil'), boil: true }
        });

        // 6. Enfriado y medición
        steps.push({
            key: 'chill', icon: 'ion-ios-snowy', title: I18n.t('brew.chill'),
            subtitle: I18n.t('brew.chillSub'),
            facts: [
                fact(I18n.t('brew.chillTo'), firstFermentTemp(recipe) ? firstFermentTemp(recipe) + ' °C' : null),
                fact(I18n.t('brew.targetOG'), n(recipe.OG) ? parseFloat(recipe.OG).toFixed(3) : null),
                fact(I18n.t('brew.toFermenter'), n(recipe.BATCH_SIZE) ? liters(recipe.BATCH_SIZE) : null),
                fact(I18n.t('brew.losses'), c.trub ? liters(c.trub) : null),
                fact(I18n.t('brew.topUp'), c.topUp ? liters(c.topUp) : null)
            ].filter(Boolean),
            action: c.topUp ? I18n.t('brew.topUpAction', { vol: liters(c.topUp) }) : null,
            tips: [
                I18n.t('chill.tip1'),
                I18n.t('chill.tip2'),
                I18n.t('chill.tip3')
            ],
            timer: n(recipe.coolingTime) ? { minutes: n(recipe.coolingTime), label: I18n.t('brew.chill') } : null
        });

        // 7. Inoculación y plan de fermentación
        var later = hops(recipe, 'Dry Hop').map(function (h) { return { label: h.NAME, detail: hopDetail(h, I18n.t('brew.dryHop') + (n(h.TIME) ? ', ' + I18n.t('stage.days', { n: h.TIME }) : '')) }; })
            .concat(fermentables(recipe, ['Fermentation']).map(function (f) { return { label: f.NAME, detail: kgOrG(n(f.AMOUNT) || 0) + ' · ' + I18n.t('brew.inFerment') }; }))
            .concat(miscs(recipe, 'Primary').map(function (m) { return { label: m.NAME, detail: miscDetail(m, I18n.t('brew.primary')) }; }))
            .concat(miscs(recipe, 'Secondary').map(function (m) { return { label: m.NAME, detail: miscDetail(m, I18n.t('brew.secondary')) }; }));
        var lists = [];
        if (stages.length) {
            lists.push({
                title: I18n.t('brew.fermentPlan'),
                items: stages.map(function (st, i) { return { label: st.title || I18n.t('stage.n', { n: i + 1 }), detail: stageLabel(st) }; })
            });
        }
        if (later.length) lists.push({ title: I18n.t('brew.later'), items: later });
        steps.push({
            key: 'pitch', icon: 'ion-erlenmeyer-flask', title: I18n.t('brew.pitch'),
            subtitle: I18n.t('brew.pitchSub'),
            facts: [
                fact(I18n.t('brew.fermentAt'), firstFermentTemp(recipe) ? firstFermentTemp(recipe) + ' °C' : null),
                fact(I18n.t('brew.expectedFG'), n(recipe.FG) ? parseFloat(recipe.FG).toFixed(3) : null),
                fact(I18n.t('brew.pitchRate'), n(recipe.pitchRate) ? dec(recipe.pitchRate) + ' ' + I18n.t('brew.pitchUnit') : null)
            ].filter(Boolean),
            checklist: yeasts.map(function (y) {
                var g = n(y.AMOUNT), pkg = n(y.packageSize);
                var parts = [];
                if (g) parts.push(dec(g) + ' g');
                if (g && pkg) parts.push(I18n.t('brew.packets', { n: Math.ceil(g / pkg), g: dec(pkg) }));
                if (n(y.ATTENUATION)) parts.push(I18n.t('brew.attenuation', { n: Math.round(y.ATTENUATION) }));
                return { label: y.NAME, detail: parts.join(' · ') };
            }),
            lists: lists,
            tips: [
                I18n.t('pitch.tip1'),
                I18n.t('pitch.tip2'),
                I18n.t('pitch.tip3')
            ],
            note: I18n.t('brew.pitchNote'),
            last: true
        });

        return steps;
    }

    // Ids de notificación por paso: +0 fin del timer, +1..+48 adiciones, +49 estado "en curso".
    function notifId(stepIdx, sub) { return 700000 + stepIdx * 50 + (sub || 0); }

    // ----- Progreso persistido -----
    function key(id) { return 'brewday-' + id; }
    function load(id) {
        var raw = window.localStorage.getItem(key(id));
        return raw ? JSON.parse(raw) : { step: 0, timers: {}, checks: {}, startedAt: Date.now() };
    }
    function save(id, state) { window.localStorage.setItem(key(id), JSON.stringify(state)); }
    function clear(id) { window.localStorage.removeItem(key(id)); }

    return { build: build, calc: calc, load: load, save: save, clear: clear, notifId: notifId };
});
