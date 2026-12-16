app.controller('RecipeDetailCtrl', function ($scope, Recipe, $stateParams,$state,  BrewHelper, $rootScope, RecipeEditor) {


    $scope.init = function(){
        var recipe = JSON.parse( window.localStorage.getItem( "recipe-"+$stateParams.recipeId ));
        if(!recipe) {
          $rootScope.updateRecipe($scope);
        }else{
           $scope.recipe = recipe;
           $rootScope.recipe = recipe;
        }
    }
    $scope.updateRecipe = function(){
        $rootScope.updateRecipe($scope);
    }
    $scope.editRecipe = function(recipe){
        $state.go('tabs.recipeEdit', {"recipeId":recipe._id});
    }
    $scope.cloneRecipe = function(recipe){
        $state.go('tabs.recipeClone', {"recipeId":recipe._id});
    }
    $scope.canEdit = RecipeEditor.canEdit;
    $scope.hasDraft = false;
    // Al volver del editor, la receta guardada en el teléfono ya es la nueva.
    $scope.$on('$ionicView.enter', function() {
        var saved = RecipeEditor.cached($stateParams.recipeId);
        if(saved) $scope.recipe = $rootScope.recipe = saved;
        $scope.hasDraft = !!RecipeEditor.readDraft($stateParams.recipeId);
    });
    $scope.startBrewDay = function(){
      $state.go('tabs.brewday', {recipeId: $scope.recipe._id});
    }
    $scope.openFerment = function(){
      $state.go('tabs.fermentDetail', {recipeId: $scope.recipe._id});
    }
    $scope.goList  = function(){
      $state.go('tabs.recipe');
    }
    $scope.showFermentables = function(){
       $state.go('tabs.recipeFermentables', {recipe: $scope.recipe});


    }
	 $scope.gravityBarValue = function(grav,max) {
        return BrewHelper.toPpg(grav) / max * 100;
    };
    $scope.convertColor = function(srm) {
            return BrewHelper.convertColor(srm);
    };
   $scope.calulateBUGU = function(bu,gu) {
        return bu/BrewHelper.toPpg(gu);
    };
    $scope.round = function(value) {
            return Math.round(value);
        };

        $scope.round1 = function(value) {
            return BrewHelper.round(value,10);
        };

        $scope.round2 = function(value) {
            return BrewHelper.round(value,100);
        };
    $scope.init();//go
})
