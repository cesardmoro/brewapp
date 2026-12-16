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
 * - Mensajes que no escribe la app (errores del servidor): T(mensaje), más abajo.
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
        return fill(text, params);
    }

    function fill(text, params) {
        return !params ? text : text.replace(/\{(\w+)\}/g, function (all, name) {
            return params[name] === undefined || params[name] === null ? '' : params[name];
        });
    }

    /*
     * T(mensaje): como el t() de Drupal. La clave es el mensaje mismo; si sabemos traducirlo vuelve
     * traducido, y si no, vuelve igual. Para lo que no escribe la app: errores del servidor y sus catálogos.
     *
     *   T(res.data.error)        T('Hola {name}', { name: 'Ana' })        {{stage.action | T}}
     *
     * Las traducciones van en "messages" de cada www/i18n/*.js. Las partes que cambian se escriben {así}:
     * 'debe tener al menos {n} caracteres' reconoce "debe tener al menos 6 caracteres".
     * No importan las mayúsculas, los espacios de más ni el punto final (ni los acentos, si no hay {partes}).
     */
    function plain(message) {
        return message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ').replace(/^[\s¡¿]+|[\s.!?]+$/g, '');
    }

    function pattern(message) {
        var names = [];
        var source = message.trim().replace(/[.!?]+$/, '').split(/(\{\w+\})/).map(function (part) {
            if (/^\{\w+\}$/.test(part)) { names.push(part.slice(1, -1)); return '(.+?)'; }
            return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        }).join('');
        return { re: new RegExp('^\\s*' + source + '[\\s.!?]*$', 'i'), names: names };
    }

    // Se arma la primera vez que hace falta en cada idioma.
    function messages() {
        var lang = languages[language()];
        if (!lang.index) {
            lang.index = { exact: {}, patterns: [] };
            Object.keys(lang.messages || {}).forEach(function (message) {
                lang.index.exact[plain(message)] = lang.messages[message];
                var p = pattern(message);
                if (p.names.length) { p.text = lang.messages[message]; lang.index.patterns.push(p); }
            });
        }
        return lang.index;
    }

    window.T = function (message, params) {
        if (typeof message !== 'string' || !message) return message;
        var index = messages(), key = plain(message);
        if (has(index.exact, key)) return fill(index.exact[key], params);
        for (var i = 0; i < index.patterns.length; i++) {
            var found = index.patterns[i].re.exec(message);
            if (!found) continue;
            var values = {};
            index.patterns[i].names.forEach(function (name, n) { values[name] = found[n + 1]; });
            return fill(index.patterns[i].text, values);
        }
        return fill(message, params);
    };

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
