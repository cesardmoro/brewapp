
app.controller('RecipeListCtrl', function($scope, $ionicSideMenuDelegate, Recipe, BrewHelper, $state,  $ionicLoading, $ionicPopup, $rootScope) {
    $scope.title = "list.mine"; // clave del texto, la traduce el template

	$scope.init = function(){ 

		if($state.current.name == "tabs.colaborate"){
			 $scope.title = "menu.collab";
		 	$scope.colaborate = "colaborate";
		}else{ 
			$scope.colaborate = "";
		}

        var recipes = JSON.parse( window.localStorage.getItem( "recipes"+$scope.colaborate ));
        if(!recipes || recipes.length ==0) { 
        	$scope.updateRecipes();
        }else{
        	$scope.recipes = recipes;
	        $scope.refreshRecipeDownloadDate(); 
        }
	}
	$scope.refreshRecipeDownloadDate = function(){
		if($scope.recipes){
		$scope.recipes.forEach(function(recipe){

		        var rec = JSON.parse( window.localStorage.getItem( "recipe-"+recipe._id ));
				if(!rec) {
					recipe.download_date = false;
				}else{
					recipe.download_date = rec.download_date;
				}
			});
		}
	}
	$scope.updateRecipes = function(){
		var recipePromise;
	    if($state.current.name == "tabs.colaborate"){
	    	 $scope.title = "menu.collab";

	    	 recipePromise = Recipe.findCollaborated();
	    }else{
	    	recipePromise = Recipe.query(); 
	    }
		$ionicLoading.show({
	      template: I18n.t('common.downloadingList') + ' <ion-spinner icon="lines"></ion-spinner>',
	    });

		recipePromise.$promise.then(function(d){
			 	window.localStorage.setItem( "recipes"+$scope.colaborate, JSON.stringify(d));   
			 	$scope.recipes = d;
			 	$scope.refreshRecipeDownloadDate();
			 	$ionicLoading.hide();
		}, function(d) {
		  $ionicLoading.hide();
		   var user = JSON.parse( window.localStorage.getItem( "user" ));
	      if(user){
		     
		    	$ionicPopup.confirm({
                         title: I18n.t('common.listError'),
                         template: I18n.t('list.retryOrLogin'),
                         cancelText: I18n.t('list.login'),
                         okText:I18n.t('common.retry'),
                 })   
                .then(function(res) { 
                         if(res) {  
                           $scope.updateRecipes();
                         } else {
                            $state.go('login');  
                         }
               }); 

	      }else{
	       
	       $state.go('login'); 
	      }
		}); 

	}
	// El editor actualiza la lista guardada en el teléfono: al volver se relee, sin bajarla de nuevo.
	$scope.$on('$ionicView.enter', function() {
		var recipes = JSON.parse( window.localStorage.getItem( "recipes"+$scope.colaborate ));
		if(recipes && recipes.length) $scope.recipes = recipes;
		$scope.refreshRecipeDownloadDate();
	});

   $scope.convertColor = function(srm) {
	    return BrewHelper.convertColor(srm);
	};
	$scope.shouldShowDelete = false;
	$scope.shouldShowReorder = false;
	$scope.recipeClick = function(recipe){
		$state.go('tabs.recipeDetail', {"recipeId":recipe._id});
	}

	$scope.newRecipe = function(){
		$state.go('tabs.newRecipe');
	}
	$scope.init();//go
})
