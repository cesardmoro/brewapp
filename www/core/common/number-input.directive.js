/*
 * <input type="text" bom-num ng-model="..."> : número con coma o con punto decimal.
 *
 * Reemplaza a type="number": ahí el separador que se acepta depende del idioma del WebView y del teclado,
 * y si no coincide el campo se lee vacío y el dato se pierde sin avisar.
 * Vacío vale null. Con bom-num="signed" también acepta negativos (temperaturas bajo cero).
 */
app.directive('bomNum', function () {
    return {
        restrict: 'A',
        require: 'ngModel',
        link: function (scope, el, attrs, ctrl) {
            var signed = attrs.bomNum === 'signed';
            if (!attrs.inputmode) el.attr('inputmode', 'decimal');
            el.attr('autocomplete', 'off');

            // Deja dígitos y un solo separador. No cambia la coma por punto: se ve lo que se escribió.
            function clean(text) {
                var minus = signed && /^\s*-/.test(text) ? '-' : '';
                var parts = text.replace(/[^\d.,]/g, '').split(/[.,]/);
                var mark = (text.match(/[.,]/) || [''])[0];
                return minus + parts[0] + (parts.length > 1 ? mark + parts.slice(1).join('') : '');
            }

            ctrl.$parsers.unshift(function (value) {
                var text = clean(String(value === undefined || value === null ? '' : value));
                if (text !== value) {
                    ctrl.$setViewValue(text);
                    ctrl.$render();
                }
                var n = parseFloat(text.replace(',', '.'));
                return isFinite(n) ? n : null;
            });
            ctrl.$formatters.push(function (value) {
                var n = typeof value === 'number' ? value : parseFloat(value);
                return isFinite(n) ? String(Math.round(n * 10000) / 10000) : '';
            });
        }
    };
});
