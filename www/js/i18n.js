/*
 * Idiomas de la app. Sin dependencias ni paso de build, y anda sin conexión.
 *
 * Cada idioma es un archivo de www/i18n/ que llama a I18n.add(). Para sumar uno: copiar en.js,
 * traducirlo, agregar su <script> en index.html y correr "npm run check:i18n".
 *
 *   En JS:          I18n.t('brew.hold', { temp: 66 })
 *   En templates:   {{'common.save' | t}}   {{'ferment.of' | t:{n: 14} }}   (ojo el espacio antes de }})
 *
 * - Los {nombres} del texto se reemplazan por los parámetros.
 * - Si el texto es una lista ['{n} día', '{n} días'], el parámetro n elige singular o plural.
 * - Si a un idioma le falta una clave se usa el español. Si la clave no existe, vuelve tal cual.
 * - Nunca traducir valores que se guardan o se comparan ('Dias', 'Boil', 'running'): solo lo que se muestra.
 */
(function () {
    var ORIGINAL = 'es';    // idioma en el que se escribió la app: completa las claves que falten
    var FALLBACK = 'en';    // para teléfonos en un idioma que no tenemos
    var STORE = 'language';

    var languages = {}, order = [], current = null;

    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function base(code) { return String(code || '').toLowerCase().split(/[-_]/)[0]; }

    // Primer idioma del teléfono que tengamos, sin mirar el país: es-MX usa 'es', pt-PT usa 'pt-BR'.
    function fromPhone() {
        var wanted = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
        for (var i = 0; i < wanted.length; i++) {
            for (var j = 0; j < order.length; j++) if (base(order[j]) === base(wanted[i])) return order[j];
        }
        return has(languages, FALLBACK) ? FALLBACK : ORIGINAL;
    }

    function language() {
        if (!current) {
            var saved = window.localStorage.getItem(STORE);
            current = saved && has(languages, saved) ? saved : fromPhone();
            document.documentElement.lang = current;
        }
        return current;
    }

    function find(key) {
        var texts = languages[language()].texts;
        if (has(texts, key)) return texts[key];
        return has(languages[ORIGINAL].texts, key) ? languages[ORIGINAL].texts[key] : undefined;
    }

    function t(key, params) {
        var text = find(key);
        if (text === undefined) return key;
        if (Array.isArray(text)) text = text[params && parseFloat(params.n) === 1 ? 0 : 1];
        return !params ? text : text.replace(/\{(\w+)\}/g, function (all, name) {
            return params[name] === undefined || params[name] === null ? '' : params[name];
        });
    }

    window.I18n = {
        add: function (code, def) { languages[code] = def; order.push(code); },
        t: t,
        // Nombre para mostrar de un valor guardado, p. ej. value('state', 'running'). Si no lo conoce, lo devuelve igual.
        value: function (group, v) {
            var text = find(group + '.' + v);
            return text === undefined ? v : text;
        },
        number: function (v) { return v.toLocaleString(languages[language()].locale); },
        language: language,
        list: function () { return order.map(function (code) { return { code: code, name: languages[code].name }; }); },
        // Recuerda el idioma elegido. Desde la app usar $rootScope.setLanguage, que además avisa a las pantallas.
        set: function (code) {
            if (!has(languages, code)) return;
            window.localStorage.setItem(STORE, code);
            current = code;
            document.documentElement.lang = code;
        }
    };
})();
