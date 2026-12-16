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
    function dec(v) { return n(v) === null ? null : (Math.round(n(v) * 100) / 100).toLocaleString('es-AR'); }
    function liters(v) { return r1(v).toLocaleString('es-AR') + ' L'; }
    function grams(kg) { return kg ? Math.round(kg * 1000) : 0; }
    function kgOrG(kg) { return kg >= 1 ? r1(kg).toLocaleString('es-AR') + ' kg' : grams(kg) + ' g'; }
    function sg(pts) { return (1 + pts / 1000).toFixed(3); }
    function duration(min) {
        var h = Math.floor(min / 60), m = Math.round(min % 60);
        return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
    }
    function fact(label, value) { return value === null || value === undefined || value === '' ? null : [label, value]; }

    var HOP_FORM = { 'Pellet': 'pellet', 'Whole Leaf': 'flor', 'Plug': 'plug' };
    var SALTS = [
        ['CaSO4', 'Yeso (CaSO₄)'], ['CaCl2', 'Cloruro de calcio (CaCl₂)'], ['MgSO4', 'Sal de Epsom (MgSO₄)'],
        ['NaCl', 'Sal de mesa (NaCl)'], ['NaHCO3', 'Bicarbonato (NaHCO₃)'], ['CaCO3', 'Carbonato de calcio (CaCO₃)']
    ];

    function hops(recipe, use) { return list(recipe.HOPS, 'HOP').filter(function (h) { return h.USE === use; }); }
    function miscs(recipe, use) { return list(recipe.MISCS, 'MISC').filter(function (m) { return (m.USE || 'Boil') === use; }); }
    function fermentables(recipe, uses) {
        return list(recipe.FERMENTABLES, 'FERMENTABLE').filter(function (f) { return uses.indexOf(f.USE || 'Mash') !== -1; });
    }
    function hopDetail(h, extra) {
        var parts = [grams(h.AMOUNT) + ' g'];
        if (h.ALPHA) parts.push(h.ALPHA + '% AA');
        if (HOP_FORM[h.FORM]) parts.push(HOP_FORM[h.FORM]);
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
            return { kind: 'Lúpulo first wort · amargor suave', tech: 'Ya está en la olla desde el lavado y hierve todo el tiempo. Da un amargor más redondo que una adición de 60\'.' };
        }
        if (h.USE === 'Aroma') {
            return {
                kind: 'Lúpulo de whirlpool · aroma',
                tech: 'Apagá el fuego (si querés, bajá a 75–80 °C), revolvé fuerte para armar el remolino, agregalo y dejalo reposar' +
                    (n(h.TIME) ? ' ' + h.TIME + ' min' : ' 10–20 min') + '. Después enfriá. Suma aroma y casi nada de amargor.'
            };
        }
        if (at >= 45) return { kind: 'Lúpulo de amargor', tech: 'Hierve casi todo el tiempo: aporta el amargor de la receta y casi nada de aroma. Agregalo al arrancar el hervor, después del hot break.' };
        if (at >= 20) return { kind: 'Lúpulo de amargor y sabor', tech: 'Suma amargor y algo de sabor. Revolvé al agregarlo para que no haga espuma de golpe.' };
        if (at > 5) return { kind: 'Lúpulo de sabor', tech: 'Aporta sabor a lúpulo con poco amargor; parte de los aceites aromáticos todavía se evaporan.' };
        return { kind: 'Lúpulo de aroma', tech: 'Al final del hervor: casi sin amargor, conserva la mayor parte del aroma. Enfriá rápido para no perderlo.' };
    }

    function miscTechnique(m) {
        var name = (m.NAME || '').toLowerCase();
        if (m.TYPE === 'Fining' || /irish|whirlfloc|musgo|clarif/.test(name)) {
            return { kind: 'Clarificante', tech: 'Ayuda a precipitar proteínas en el cold break. Va en los últimos 10–15 min; el whirlfloc en pastilla, entero.' };
        }
        if (/nutri|levadur/.test(name)) return { kind: 'Nutriente de levadura', tech: 'Últimos 10–15 min para que se disuelva y se sanitice.' };
        if (m.TYPE === 'Spice' || m.TYPE === 'Herb' || m.TYPE === 'Flavor') {
            return { kind: m.TYPE === 'Herb' ? 'Hierba' : m.TYPE === 'Spice' ? 'Especia' : 'Saborizante', tech: 'Cuanto más tarde, más aroma conserva. Si es molida o en trozos, usá una bolsita para sacarla fácil.' };
        }
        if (m.TYPE === 'Water Agent') return { kind: 'Corrector de agua', tech: 'Disolvelo bien revolviendo.' };
        return { kind: 'Otro', tech: null };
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
        var water = c.sparge ? liters(c.sparge) : 'el agua de lavado';
        var half = c.sparge ? liters(c.sparge / 2) : 'la mitad del agua';
        var target = c.boilSize ? liters(c.boilSize) : 'el volumen de pre-hervor';
        var minutes = n(recipe.spargeDuration);
        var flow = c.boilSize && minutes ? r1(c.boilSize / minutes) : null;
        return [
            {
                key: 'fly', label: 'Continuo',
                howto: [
                    'Recirculá (vorlauf): sacá mosto de abajo y volcalo despacio arriba hasta que salga claro, 5–10 min. Así el grano arma el lecho filtrante.',
                    'Empezá a sacar mosto hacia la olla despacio' + (flow ? ' (≈ ' + flow.toLocaleString('es-AR') + ' L/min)' : '') + ' y, al mismo ritmo, agregá agua a ' + temp + ' °C arriba con una flor o difusor.',
                    'Mantené siempre 2–5 cm de agua sobre el grano y no lo revuelvas: si se compacta o se forman canales, baja la eficiencia.',
                    'Seguí hasta juntar ' + target + ' en la olla.'
                ],
                cut: ['Llegaste a ' + target + '.', 'La densidad de lo que sale baja de 1.010 (≈ 2,5 °Brix).', 'El pH de lo que sale sube por encima de 5,8–6,0.']
            },
            {
                key: 'batch', label: 'Por tandas',
                howto: [
                    'Recirculá hasta que salga claro y vaciá el macerador por completo hacia la olla.',
                    'Agregá ' + half + ' de agua a ' + temp + ' °C, revolvé bien todo el grano y dejá reposar 10 min.',
                    'Recirculá de nuevo hasta que salga claro y vaciá todo.',
                    'Repetí con la otra mitad: en total son ' + water + ' para llegar a ' + target + '.'
                ],
                cut: ['Juntaste ' + target + ' en la olla. Si te sobra agua de lavado, no hace falta usarla toda.']
            },
            {
                key: 'biab', label: 'BIAB',
                howto: [
                    'Levantá la bolsa y dejala escurrir sobre la olla 10–15 min (no la exprimas fuerte: arrastra taninos y almidón).',
                    'Opcional: sumergí la bolsa en otra olla con agua a ' + temp + ' °C, revolvé 5–10 min y sumá ese mosto ("dunk sparge").',
                    'Medí el volumen: tenés que llegar a ' + target + ' antes del hervor.'
                ],
                cut: ['Llegaste a ' + target + '.']
            }
        ];
    }

    function spargeTips(recipe) {
        var temp = n(recipe.SpargeTempDesired) || 76;
        var ph = n(recipe.SpargeWhaterDesiredPH);
        return [
            'Para qué: la conversión ya ocurrió en el macerado. El lavado enjuaga el azúcar que quedó en el grano y completa el volumen para hervir.',
            'Temperatura: agua a ' + temp + ' °C. El grano no debería pasar de 77–80 °C: más caliente extrae taninos (astringencia) y almidón.',
            'pH: el agua de lavado por debajo de 6' + (ph ? ' (objetivo ' + dec(ph) + ')' : '') + '. Si es alcalina, acidificala con ácido láctico o fosfórico.',
            'Opcional antes de lavar: mash-out, subir el macerado a 76–78 °C durante 10 min para frenar las enzimas y que el mosto fluya mejor.'
        ];
    }

    function stageLabel(st) {
        var dur = n(st.duration) ? st.duration + ' ' + (st.durationMode === 'Horas' ? 'h' : 'días') : '';
        var temp = n(st.temperature) ? st.temperature + (n(st.temperatureEnd) && st.temperatureEnd != st.temperature ? '→' + st.temperatureEnd : '') + ' °C' : '';
        return [dur, temp, st.transferring ? 'trasvase al final' : ''].filter(Boolean).join(' · ');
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
            key: 'summary', icon: 'ion-document-text', title: 'Resumen',
            subtitle: (recipe.STYLE && recipe.STYLE.NAME ? recipe.STYLE.NAME + ' · ' : '') + 'Lo que vas a hacer hoy',
            facts: [
                fact('Volumen final', n(recipe.BATCH_SIZE) ? liters(recipe.BATCH_SIZE) : null),
                fact('Agua total', c.totalWater ? liters(c.totalWater) : null),
                fact('OG / FG', n(recipe.OG) ? parseFloat(recipe.OG).toFixed(3) + (n(recipe.FG) ? ' / ' + parseFloat(recipe.FG).toFixed(3) : '') : null),
                fact('Alcohol', n(recipe.ABV) ? r1(recipe.ABV) + '%' : null),
                fact('Amargor', n(recipe.CALCIBU) ? Math.round(recipe.CALCIBU) + ' IBU' : null),
                fact('Color', n(recipe.CALCCOLOUR) ? Math.round(recipe.CALCCOLOUR) + ' SRM' : null),
                fact('Eficiencia', n(recipe.EFFICIENCY) ? Math.round(recipe.EFFICIENCY) + '%' : null),
                fact('Duración estimada', c.totalMinutes ? duration(c.totalMinutes) : null)
            ].filter(Boolean),
            lists: [{
                title: 'Cronograma',
                items: [
                    n(recipe.timeWaterMash) ? { label: 'Calentar agua', detail: duration(n(recipe.timeWaterMash)) } : null
                ].concat(mashSteps.map(function (s, i) {
                    return n(s.STEP_TIME) ? { label: 'Macerado' + (mashSteps.length > 1 ? ' · ' + (s.NAME || 'escalón ' + (i + 1)) : ''), detail: duration(n(s.STEP_TIME)) + (n(s.STEP_TEMP) ? ' a ' + s.STEP_TEMP + ' °C' : '') } : null;
                })).concat([
                    n(recipe.spargeDuration) ? { label: 'Lavado', detail: duration(n(recipe.spargeDuration)) } : null,
                    n(recipe.preBoilTime) ? { label: 'Llegar a hervor', detail: duration(n(recipe.preBoilTime)) } : null,
                    { label: 'Hervor', detail: duration(boil) },
                    n(recipe.coolingTime) ? { label: 'Enfriado', detail: duration(n(recipe.coolingTime)) } : null
                ]).filter(Boolean)
            }]
        });

        // 1. Agua y molienda
        var salts = SALTS.filter(function (s) { return recipe.water && n(recipe.water[s[0]]) > 0; }).map(function (s) {
            return { label: s[1], detail: dec(recipe.water[s[0]]) + ' g', group: 'Sales' };
        });
        var waterMiscs = miscs(recipe, 'Licor').map(function (m) { return { label: m.NAME, detail: miscDetail(m, 'al agua'), group: 'Al agua' }; });
        var grains = fermentables(recipe, ['Mash', 'Recirculating']).map(function (f) {
            return { label: f.NAME, detail: (n(f.AMOUNT) ? kgOrG(n(f.AMOUNT)) : '') + (n(f.PERCENTAGE) ? ' · ' + Math.round(f.PERCENTAGE) + '%' : '') + (f.USE === 'Recirculating' ? ' · en la recirculación' : ''), group: 'Granos' };
        });
        steps.push({
            key: 'prep', icon: 'ion-clipboard', title: 'Agua y molienda',
            subtitle: 'Pesá y molé los granos, tratá el agua y calentá la de macerado',
            facts: [
                fact('Agua de macerado', c.strike ? liters(c.strike) : null),
                fact('Calentarla a', c.strike ? Math.round(c.strikeTemp) + ' °C' : null),
                fact('Agua de lavado', c.sparge !== null && c.sparge !== undefined ? liters(c.sparge) : null),
                fact('Agua total', c.totalWater ? liters(c.totalWater) : null),
                fact('Granos al macerado', c.mashKg ? kgOrG(c.mashKg) : null),
                fact('Relación agua/grano', dec(c.ratio) + ' L/kg'),
                fact('Temp. de los granos', c.grainTemp + ' °C'),
                fact('Agua a tratar', recipe.water && n(recipe.water.liters) ? liters(recipe.water.liters) : null)
            ].filter(Boolean),
            checklist: grains.concat(salts, waterMiscs),
            timer: n(recipe.timeWaterMash) ? { minutes: n(recipe.timeWaterMash), label: 'Calentar agua' } : null
        });

        // 2. Macerado (una tarjeta por escalón)
        mashSteps.forEach(function (s, i) {
            var first = i === 0, last = i === mashSteps.length - 1;
            var items = [];
            if (first) {
                items = items.concat(hops(recipe, 'Mash').map(function (h) { return { label: h.NAME, detail: hopDetail(h, 'al macerado') }; }));
                items = items.concat(miscs(recipe, 'Mash').map(function (m) { return { label: m.NAME, detail: miscDetail(m, 'al macerado') }; }));
            }
            if (last) {
                items = items.concat(fermentables(recipe, ['Recirculating']).map(function (f) { return { label: f.NAME, detail: kgOrG(n(f.AMOUNT) || 0) + ' · en la recirculación' }; }));
            }
            var action = s.infuse && n(s.INFUSE_AMOUNT) ? 'Agregá ' + liters(s.INFUSE_AMOUNT) + ' de agua a ' + (s.INFUSE_TEMP || '?') + ' °C' :
                s.decoction && n(s.DECOCTION_AMT) ? 'Sacá ' + liters(s.DECOCTION_AMT) + ' para decocción, hervilos y devolvelos' : null;
            steps.push({
                key: 'mash-' + i, icon: 'ion-thermometer',
                title: 'Macerado' + (mashSteps.length > 1 ? ' · ' + (s.NAME || 'Escalón ' + (i + 1)) : ''),
                subtitle: (first && c.strike ? 'Empastá los granos con el agua a ' + Math.round(c.strikeTemp) + ' °C. ' : '') +
                    (n(s.STEP_TEMP) ? 'Mantené ' + s.STEP_TEMP + ' °C' : 'Escalón de macerado') + (n(s.STEP_TIME) ? ' durante ' + s.STEP_TIME + ' min' : ''),
                facts: [
                    fact('Temperatura', n(s.STEP_TEMP) ? s.STEP_TEMP + ' °C' + (n(s.END_TEMP) && s.END_TEMP != s.STEP_TEMP ? ' → ' + s.END_TEMP + ' °C' : '') : null),
                    fact('Duración', n(s.STEP_TIME) ? s.STEP_TIME + ' min' : null),
                    fact('Agua en el macerado', c.strike ? liters(c.mashVolume(i)) : null),
                    fact('pH objetivo', first && n(recipe.MashDesiredPH) ? dec(recipe.MashDesiredPH) : null),
                    fact('Recircular', s.recirculate ? 'Sí' : null)
                ].filter(Boolean),
                action: action,
                tips: first ? [
                    'Empastá de a poco revolviendo para que no queden grumos (bolas de harina seca).',
                    'A los 5 min medí la temperatura en varios puntos. Si te pasaste, agregá agua fría; si quedó corta, agua caliente, de a poco.',
                    'Tapá y aislá el macerador para no perder temperatura.' + (n(recipe.MashDesiredPH) ? ' A los 10–15 min medí el pH (objetivo ' + dec(recipe.MashDesiredPH) + ').' : '')
                ] : null,
                note: s.DESCRIPTION,
                checklist: items,
                timer: n(s.STEP_TIME) ? { minutes: n(s.STEP_TIME), label: 'Macerado' } : null
            });
        });

        // 3. Lavado
        steps.push({
            key: 'sparge', icon: 'ion-waterdrop', title: 'Lavado',
            subtitle: 'Enjuagá el azúcar que quedó en el grano y juntá ' + (c.boilSize ? liters(c.boilSize) : 'el volumen de pre-hervor') + ' en la olla',
            facts: [
                fact('Agua de lavado', c.sparge !== null && c.sparge !== undefined ? liters(c.sparge) : null),
                fact('Temp. del agua', n(recipe.SpargeTempDesired) ? recipe.SpargeTempDesired + ' °C' : null),
                fact('pH del agua', n(recipe.SpargeWhaterDesiredPH) ? dec(recipe.SpargeWhaterDesiredPH) : null),
                fact('Juntar en la olla', c.boilSize ? liters(c.boilSize) : null),
                fact('Espacio muerto', n(recipe.SpargeDeadSpace) ? liters(recipe.SpargeDeadSpace) : null)
            ].filter(Boolean),
            methods: spargeMethods(recipe, c),
            tips: spargeTips(recipe),
            checklist: hops(recipe, 'First Wort').map(function (h) { return { label: h.NAME, detail: hopDetail(h, 'first wort: a la olla antes de empezar a juntar el mosto') }; }),
            timer: n(recipe.spargeDuration) ? { minutes: n(recipe.spargeDuration), label: 'Lavado' } : null
        });

        // 4. Pre-hervor
        steps.push({
            key: 'preboil', icon: 'ion-speedometer', title: 'Pre-hervor',
            subtitle: 'Medí volumen y densidad antes de que rompa el hervor',
            facts: [
                fact('Volumen pre-hervor', c.boilSize ? liters(c.boilSize) : null),
                fact('Densidad pre-hervor', c.preBoilSG ? '≈ ' + c.preBoilSG : null),
                fact('pH pre-hervor', n(recipe.phPreBoil) ? dec(recipe.phPreBoil) : null),
                fact('Evaporación', Math.round(c.evap * 100) + '% (' + c.evapPct + '%/h)')
            ].filter(Boolean),
            note: c.preBoilSG ? 'Si la densidad da baja, podés hervir más tiempo para concentrar; si da alta, corregí con agua.' : null,
            timer: n(recipe.preBoilTime) ? { minutes: n(recipe.preBoilTime), label: 'Llegar a hervor' } : null
        });

        // 5. Hervor
        var boilSugars = fermentables(recipe, ['Boil']).map(function (f) { return { label: f.NAME, detail: kgOrG(n(f.AMOUNT) || 0) + ' · bajá el fuego, disolvelo revolviendo para que no se queme y volvé a hervor' }; });
        steps.push({
            key: 'boil', icon: 'ion-flame', title: 'Hervor',
            subtitle: boil + ' minutos de hervor vigoroso, sin tapa',
            facts: [
                fact('Volumen post-hervor', c.postBoil ? liters(c.postBoil) : null),
                fact('pH post-hervor', n(recipe.phPostBoil) ? dec(recipe.phPostBoil) : null)
            ].filter(Boolean),
            additions: boilAdditions(recipe, boil),
            checklist: boilSugars,
            tips: [
                'Al romper el hervor se forma espuma (hot break): bajá el fuego un momento hasta que se asiente y recién ahí agregá el primer lúpulo.',
                'Herví destapado y con hervor vivo: así se van el DMS (sabor a choclo) y las proteínas coagulan.',
                'Pellets: directo a la olla o en un hop spider/bolsa grande. Flor: siempre en bolsa. Revolvé al agregar para evitar que desborde.',
                'Los minutos de cada adición son los que faltan para terminar el hervor.'
            ],
            timer: { minutes: boil, label: 'Hervor', boil: true }
        });

        // 6. Enfriado y medición
        steps.push({
            key: 'chill', icon: 'ion-ios-snowy', title: 'Enfriado',
            subtitle: 'Enfriá el mosto, pasalo al fermentador y medí la densidad inicial',
            facts: [
                fact('Enfriar a', firstFermentTemp(recipe) ? firstFermentTemp(recipe) + ' °C' : null),
                fact('OG objetivo', n(recipe.OG) ? parseFloat(recipe.OG).toFixed(3) : null),
                fact('Al fermentador', n(recipe.BATCH_SIZE) ? liters(recipe.BATCH_SIZE) : null),
                fact('Pérdidas (trub/chiller)', c.trub ? liters(c.trub) : null),
                fact('Agua de reposición', c.topUp ? liters(c.topUp) : null)
            ].filter(Boolean),
            action: c.topUp ? 'Agregá ' + liters(c.topUp) + ' de agua al fermentador antes de medir la OG.' : null,
            tips: [
                'Desde acá todo lo que toque el mosto tiene que estar sanitizado.',
                'Enfriá rápido (idealmente en menos de 30 min): corta el DMS, forma el cold break y reduce el riesgo de contaminación.',
                'Dejá el trub en la olla al pasar al fermentador. Medí la OG con el mosto ya a temperatura (o corregí la lectura).'
            ],
            timer: n(recipe.coolingTime) ? { minutes: n(recipe.coolingTime), label: 'Enfriado' } : null
        });

        // 7. Inoculación y plan de fermentación
        var later = hops(recipe, 'Dry Hop').map(function (h) { return { label: h.NAME, detail: hopDetail(h, 'dry hop' + (n(h.TIME) ? ', ' + h.TIME + ' días' : '')) }; })
            .concat(fermentables(recipe, ['Fermentation']).map(function (f) { return { label: f.NAME, detail: kgOrG(n(f.AMOUNT) || 0) + ' · en fermentación' }; }))
            .concat(miscs(recipe, 'Primary').map(function (m) { return { label: m.NAME, detail: miscDetail(m, 'fermentación primaria') }; }))
            .concat(miscs(recipe, 'Secondary').map(function (m) { return { label: m.NAME, detail: miscDetail(m, 'fermentación secundaria') }; }));
        var lists = [];
        if (stages.length) {
            lists.push({
                title: 'Plan de fermentación',
                items: stages.map(function (st, i) { return { label: st.title || ('Etapa ' + (i + 1)), detail: stageLabel(st) }; })
            });
        }
        if (later.length) lists.push({ title: 'Para más adelante', items: later });
        steps.push({
            key: 'pitch', icon: 'ion-erlenmeyer-flask', title: 'Inoculación',
            subtitle: 'Oxigená el mosto e inoculá la levadura',
            facts: [
                fact('Fermentar a', firstFermentTemp(recipe) ? firstFermentTemp(recipe) + ' °C' : null),
                fact('FG esperada', n(recipe.FG) ? parseFloat(recipe.FG).toFixed(3) : null),
                fact('Tasa de inoculación', n(recipe.pitchRate) ? dec(recipe.pitchRate) + ' M cél/ml/°P' : null)
            ].filter(Boolean),
            checklist: yeasts.map(function (y) {
                var g = n(y.AMOUNT), pkg = n(y.packageSize);
                var parts = [];
                if (g) parts.push(dec(g) + ' g');
                if (g && pkg) parts.push(Math.ceil(g / pkg) + (Math.ceil(g / pkg) === 1 ? ' sobre' : ' sobres') + ' de ' + dec(pkg) + ' g');
                if (n(y.ATTENUATION)) parts.push(Math.round(y.ATTENUATION) + '% aten.');
                return { label: y.NAME, detail: parts.join(' · ') };
            }),
            lists: lists,
            tips: [
                'Oxigená el mosto antes de inocular: agitá el fermentador o airealo 2–5 min.',
                'Inoculá con el mosto a la temperatura de fermentación, no más caliente.',
                'Levadura seca: podés rehidratarla en 10 veces su peso de agua a 30–35 °C durante 15 min, o espolvorearla directo.'
            ],
            note: 'Cuando termines, pasá la receta a "En curso" para seguirla desde Fermentando.',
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
