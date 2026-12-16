/*
 * <bom-ferment-chart readings="lista" target-fg="1.010"></bom-ferment-chart>
 * Gráfico SVG sin dependencias: densidad (eje izq.) y temperatura (eje der.).
 */
app.directive('bomFermentChart', function ($filter) {
    var H = 190, PAD = { l: 44, r: 36, t: 14, b: 26 };

    function scale(d0, d1, r0, r1) {
        var span = (d1 - d0) || 1;
        return function (v) { return r0 + (v - d0) / span * (r1 - r0); };
    }

    function path(points) {
        return points.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    }

    function fmtDay(d) { return $filter('date')(d, I18n.t('fmt.day')); }

    return {
        restrict: 'E',
        scope: { readings: '<', targetFg: '<' },
        template:
            '<div class="bom-chart">' +
            '  <svg ng-if="ok" ng-attr-view_box="0 0 {{W}} ' + H + '" role="img" aria-label="{{\'chart.label\' | t}}">' +
            '    <g class="bom-chart-grid"><line ng-repeat="g in grid" x1="' + PAD.l + '" ng-attr-x2="{{W - ' + PAD.r + '}}" ng-attr-y1="{{g.y}}" ng-attr-y2="{{g.y}}"/></g>' +
            '    <line ng-if="fgY" class="bom-chart-target" x1="' + PAD.l + '" ng-attr-x2="{{W - ' + PAD.r + '}}" ng-attr-y1="{{fgY}}" ng-attr-y2="{{fgY}}"/>' +
            '    <path class="bom-chart-temp" ng-attr-d="{{tempPath}}"/>' +
            '    <path class="bom-chart-sg" ng-attr-d="{{sgPath}}"/>' +
            '    <circle class="bom-chart-dot" ng-if="lastSg" ng-attr-cx="{{lastSg[0]}}" ng-attr-cy="{{lastSg[1]}}" r="3.5"/>' +
            '    <text ng-repeat="g in grid" class="bom-chart-label" x="' + (PAD.l - 6) + '" ng-attr-y="{{g.y + 3}}" text-anchor="end">{{g.sg}}</text>' +
            '    <text ng-repeat="g in grid" class="bom-chart-label bom-chart-label-temp" ng-attr-x="{{W - ' + (PAD.r - 6) + '}}" ng-attr-y="{{g.y + 3}}">{{g.temp}}°</text>' +
            '    <text ng-repeat="x in xLabels" class="bom-chart-label" ng-attr-x="{{x.x}}" y="' + (H - 8) + '" text-anchor="middle">{{x.text}}</text>' +
            '  </svg>' +
            '  <div class="bom-chart-legend" ng-if="ok"><span class="sg">{{\'chart.gravity\' | t}}</span><span class="temp">{{\'chart.temp\' | t}}</span><span class="fg" ng-if="fgY">{{\'chart.fg\' | t}}</span></div>' +
            '  <p class="bom-chart-empty" ng-if="!ok">{{\'chart.empty\' | t}}</p>' +
            '</div>',
        link: function (scope, element) {
            function width() { return Math.max(280, Math.round(element[0].clientWidth || 340)); }
            scope.W = width();
            function onResize() { var w = width(); if (w !== scope.W) scope.$applyAsync(function () { scope.W = w; render(); }); }
            window.addEventListener('resize', onResize);
            scope.$on('$destroy', function () { window.removeEventListener('resize', onResize); });
            scope.$watchGroup(['readings', 'targetFg', I18n.language], render);
            // El ancho real recién existe después del primer layout.
            setTimeout(onResize, 0);
            setTimeout(onResize, 400);
            function render() {
                var W = scope.W = width();
                var r = scope.readings || [];
                scope.ok = r.length >= 1;
                if (!scope.ok) return;

                var t0 = r[0].date.getTime(), t1 = r[r.length - 1].date.getTime();
                if (t1 === t0) { t1 = t0 + 3600000; }
                var x = scale(t0, t1, PAD.l, W - PAD.r);

                var sgs = r.filter(function (p) { return p.sg; }).map(function (p) { return p.sg; });
                var temps = r.filter(function (p) { return p.temp !== null; }).map(function (p) { return p.temp; });
                var fg = parseFloat(scope.targetFg) || null;
                if (fg) sgs = sgs.concat([fg]);

                var sgMin = sgs.length ? Math.min.apply(null, sgs) - 0.002 : 1.0;
                var sgMax = sgs.length ? Math.max.apply(null, sgs) + 0.002 : 1.06;
                var tMin = temps.length ? Math.floor(Math.min.apply(null, temps) - 1) : 10;
                var tMax = temps.length ? Math.ceil(Math.max.apply(null, temps) + 1) : 25;
                var ySg = scale(sgMin, sgMax, H - PAD.b, PAD.t);
                var yT = scale(tMin, tMax, H - PAD.b, PAD.t);

                var sgPts = r.filter(function (p) { return p.sg; }).map(function (p) { return [x(p.date.getTime()), ySg(p.sg)]; });
                var tPts = r.filter(function (p) { return p.temp !== null; }).map(function (p) { return [x(p.date.getTime()), yT(p.temp)]; });
                scope.sgPath = path(sgPts);
                scope.tempPath = path(tPts);
                scope.lastSg = sgPts.length ? sgPts[sgPts.length - 1] : null;
                scope.fgY = fg ? ySg(fg) : null;

                scope.grid = [0, 1, 2, 3].map(function (i) {
                    var f = i / 3;
                    var y = (H - PAD.b) - f * (H - PAD.b - PAD.t);
                    return { y: y, sg: (sgMin + f * (sgMax - sgMin)).toFixed(3), temp: Math.round(tMin + f * (tMax - tMin)) };
                });
                var n = Math.min(4, r.length);
                scope.xLabels = [];
                for (var i = 0; i < n; i++) {
                    var tt = t0 + (t1 - t0) * (n === 1 ? 0 : i / (n - 1));
                    scope.xLabels.push({ x: x(tt), text: fmtDay(new Date(tt)) });
                }
            }
        }
    };
});
