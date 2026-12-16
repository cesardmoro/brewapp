#!/usr/bin/env node
/*
 * Revisa los idiomas de la app: npm run check:i18n
 *
 * Errores (termina con código 1): claves que faltan o sobran respecto del español, {parámetros}
 * distintos, textos vacíos, archivos de www/i18n/ que no están en index.html y claves usadas en el
 * código que no existen. Lo mismo con los mensajes del servidor ("messages"), salvo en español, que
 * solo necesita los que llegan en otro idioma.
 * Avisos: claves que nadie usa y textos escritos directo en las pantallas, sin pasar por los idiomas.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WWW = path.join(__dirname, '..', 'www');
const ORIGINAL = 'es';
const read = (f) => fs.readFileSync(path.join(WWW, f), 'utf8');
const errors = [];
const warnings = [];

// ---------- Archivos de idioma ----------
const langs = {};
const index = read('index.html');
for (const file of fs.readdirSync(path.join(WWW, 'i18n')).filter((f) => f.endsWith('.js'))) {
    let code = null;
    vm.runInNewContext(read('i18n/' + file), { I18n: { add: (c, def) => { code = c; langs[c] = def; } } }, { filename: file });
    if (code + '.js' !== file) errors.push(`i18n/${file} se registra como "${code}": el código y el nombre del archivo tienen que coincidir`);
    if (!index.includes(`src="i18n/${file}"`)) errors.push(`i18n/${file} no está en index.html: la app no lo carga`);

    // Una clave repetida en el archivo pisa a la anterior sin avisar.
    const seen = new Set();
    for (const [, key] of read('i18n/' + file).matchAll(/^\s*'([^']+)':/gm)) {
        if (seen.has(key)) errors.push(`${code}: la clave "${key}" está dos veces`);
        seen.add(key);
    }
}

const original = langs[ORIGINAL].texts;
const forms = (v) => [].concat(v);
const params = (v) => [...new Set(forms(v).join(' ').match(/\{\w+\}/g) || [])].sort().join(' ');

for (const [code, def] of Object.entries(langs)) {
    if (!def.name || !def.locale) errors.push(`${code}: falta name o locale`);
    for (const [key, text] of Object.entries(def.texts)) {
        if (Array.isArray(text) && text.length !== 2) errors.push(`${code}: "${key}" tiene que ser [singular, plural]`);
        if (forms(text).some((s) => typeof s !== 'string' || !s.trim())) errors.push(`${code}: "${key}" está vacía`);
        if (!(key in original)) errors.push(`${code}: sobra "${key}" (no está en ${ORIGINAL})`);
    }
    for (const key of Object.keys(original)) {
        if (!(key in def.texts)) errors.push(`${code}: falta "${key}" → ${JSON.stringify(original[key])}`);
        // {n} puede no aparecer: "Tu receta" en singular no necesita el número.
        else if (params(def.texts[key]) !== params(original[key])) errors.push(`${code}: "${key}" no usa los mismos parámetros que ${ORIGINAL} (${params(original[key]) || 'ninguno'})`);
    }
}

// ---------- Mensajes del servidor: T() ----------
// La clave es el mensaje tal como llega, así que no hay original: cada idioma necesita los de todos los demás.
const messages = new Set(Object.values(langs).flatMap((def) => Object.keys(def.messages || {})));
for (const [code, def] of Object.entries(langs)) {
    const own = def.messages || {};
    for (const message of messages) {
        if (!(message in own)) {
            if (code !== ORIGINAL) errors.push(`${code}: falta el mensaje ${JSON.stringify(message)}`);
        } else if (typeof own[message] !== 'string' || !own[message].trim()) errors.push(`${code}: el mensaje "${message}" está vacío`);
        else if (params(own[message]) !== params(message)) errors.push(`${code}: el mensaje "${message}" no usa los mismos parámetros (${params(message) || 'ninguno'})`);
    }
}

// ---------- Uso en el código ----------
const files = ['index.html'];
(function walk(dir) {
    for (const e of fs.readdirSync(path.join(WWW, dir), { withFileTypes: true })) {
        if (e.isDirectory()) walk(dir + '/' + e.name);
        else if (/\.(js|html)$/.test(e.name)) files.push(dir + '/' + e.name);
    }
})('core');
for (const f of ['LoginController.js', 'native.js', 'helper.js', 'util/util.js', 'Data.js']) files.push('js/' + f);
if (fs.existsSync(path.join(WWW, 'js/AccountController.js'))) files.push('js/AccountController.js');

const used = new Set();
const prefixes = new Set();
for (const file of files) {
    const src = read(file);
    for (const re of [/I18n\.t\(\s*'([^']+)'\s*([,)+])/g, /\\?'([\w. ]+?)\\?'\s*\)?\s*\|\s*t\b()/g]) {
        for (const [, key, next] of src.matchAll(re)) {
            if (next === '+') { prefixes.add(key); continue; }
            used.add(key);
            if (!(key in original)) errors.push(`${file}: usa la clave "${key}", que no existe`);
        }
    }
    for (const [, message] of src.matchAll(/(?<![\w.])T\(\s*'((?:[^'\\]|\\.)+)'/g)) {
        if (!messages.has(message)) errors.push(`${file}: T('${message}') no tiene traducción en "messages"`);
    }
    for (const [, group] of src.matchAll(/(?:I18n\.value|labels)\('([^']+)'/g)) prefixes.add(group + '.');
    for (const [, group] of src.matchAll(/\|\s*tv:'([^']+)'/g)) prefixes.add(group + '.');
    // Claves que viajan en una variable ("$scope.title = 'ed.new'").
    for (const [, key] of src.matchAll(/['"]([\w.]+)['"]/g)) if (key in original) used.add(key);
}
for (const key of Object.keys(original)) {
    if (!used.has(key) && ![...prefixes].some((p) => key.startsWith(p))) warnings.push(`nadie usa la clave "${key}"`);
}

// ---------- Textos escritos directo en las pantallas ----------
// Iguales en todos los idiomas, o que no se ven nunca (los botones de deslizar de las listas están apagados).
const SAME = /^(Brew-o-Matic|OG|FG|ABV|IBUs?|SRM|AA|pH|Kg|Plato|Logging|Cloud|URL|min|Share|Edit|MgSO|CaSO|CaCl|NaCl|CaCO|NaHCO|kg|psi|bar|mg)$/;
const OUT = ['core/recipe/recipe-tabs.tpl.html'];    // no la abre ninguna pantalla
for (const file of files.filter((f) => f.endsWith('.html') && !OUT.includes(f))) {
    const lines = read(file)
        .replace(/<!--[\s\S]*?-->|<(script|style)\b(?![^>]*ng-template)[\s\S]*?<\/\1>/g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/\{\{[\s\S]*?\}\}/g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/<[^>]*>/g, (tag) => ' ' + [...tag.matchAll(/\s(?:title|view-title|placeholder|aria-label|alt|text|pulling-text)="([^"]*)"/g)].map((m) => m[1]).join(' | ') + tag.replace(/[^\n]/g, ''))
        .replace(/&(\w)\w+;?/g, '$1')
        .split('\n');
    lines.forEach((line, i) => {
        const words = line.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ-]+/g) || [];
        if (words.some((w) => !SAME.test(w))) warnings.push(`${file}:${i + 1}: texto fijo "${line.trim().replace(/\s+/g, ' ').slice(0, 80)}"`);
    });
}

// ---------- Resultado ----------
console.log(`Idiomas: ${Object.entries(langs).map(([c, d]) => `${c} (${Object.keys(d.texts).length})`).join(', ')}. Mensajes del servidor: ${messages.size}`);
warnings.forEach((w) => console.log('aviso  ' + w));
errors.forEach((e) => console.log('ERROR  ' + e));
console.log(errors.length ? `\n${errors.length} errores.` : '\nNo falta ninguna clave.');
process.exit(errors.length ? 1 : 0);
