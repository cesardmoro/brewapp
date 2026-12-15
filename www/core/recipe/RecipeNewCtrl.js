app.controller('RecipeNewCtrl', ['$scope', '$rootScope' , '$sce', '$stateParams' , function ($scope, $rootScope, $sce,$stateParams) {
	$scope.user = $rootScope.user;

	$scope.newRecipeUrl = $sce.trustAsResourceUrl(window.APP_CONFIG.webAppUrl + "/#/recipe/new?googleId="+$scope.user.google_id+"&name="+encodeURI($scope.user.name));

}]);
