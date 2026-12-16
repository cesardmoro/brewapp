app.controller('timerCtrl', function ($scope, $ionicPopup, $interval) {

    $scope.alerts = [];
    $scope.newAlert = {};

    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function formatDuration(ms) {
        var total = Math.max(0, Math.floor(ms / 1000));
        var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
        return pad(h) + ':' + pad(m) + ':' + pad(s);
    }

    function refresh() {
        var now = Date.now();
        $scope.alerts.forEach(function (alert) {
            if (alert.cancelled) { alert.left = I18n.t('timer.cancelled'); return; }
            var diff = alert.end - now;
            if (diff > 0) {
                alert.left = formatDuration(diff);
                alert.expired = false;
            } else {
                alert.left = I18n.t('timer.expired', { t: formatDuration(-diff) });
                alert.expired = true;
            }
        });
    }

    var ticker = $interval(refresh, 1000);
    $scope.$on('$destroy', function () { $interval.cancel(ticker); });

    $scope.alertCount = function () {
        return $scope.alerts.filter(function (a) { return !a.cancelled && !a.expired; }).length;
    };

    $scope.addAlert = function () {
        if (!$scope.newAlert.name || !$scope.newAlert.time) return;
        var minutes = parseFloat($scope.newAlert.time);
        var alert = {
            id: Date.now() % 2147483647,
            name: $scope.newAlert.name,
            time: minutes,
            end: Date.now() + minutes * 60 * 1000
        };
        $scope.newAlert = {};
        $scope.alerts.push(alert);
        refresh();
        window.Native.notifications.schedule(alert.id, I18n.t('timer.notifTitle'), alert.name, new Date(alert.end));
    };

    $scope.cancelNotification = function (alert) {
        $ionicPopup.confirm({
            title: I18n.t('timer.cancel'),
            template: I18n.t('timer.cancelText'),
            cancelText: I18n.t('common.no'),
            okText: I18n.t('timer.cancelOk')
        }).then(function (res) {
            if (!res) return;
            alert.cancelled = true;
            refresh();
            window.Native.notifications.cancel(alert.id);
        });
    };
});
