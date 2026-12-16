

var app = angular.module('ionicApp',
  ['ionic',
   'login',
   'ngResource',
   'resources',
   'login',
   'helper',
   'env',
   'alerts',
   'calculator',
   'ui.bootstrap',
   'print',
   'ion-floating-menu'
   ])

.config(function($stateProvider, $urlRouterProvider) {

  $stateProvider
  .state('login', {
      url: '/login',
      templateUrl: 'core/login.tpl.html',
      controller: 'LoginController'
    })
  .state('register', {
      url: '/register',
      templateUrl: 'core/register.tpl.html',
      controller: 'RegisterController'
    })
   .state('tabs', {
      url: "/tab",
      abstract: true,
      templateUrl: "core/tabs.tpl.html"
    })
    .state('tabs.ferment', {
      url: '/ferment',
      views: {
        'ferment-tab': {
           templateUrl: 'core/ferment/ferment-list.tpl.html',
           controller: 'FermentListCtrl'
        }
      }
    })
    .state('tabs.fermentDetail', {
      url: '/ferment/:recipeId',
      views: {
        'ferment-tab': {
           templateUrl: 'core/ferment/ferment-detail.tpl.html',
           controller: 'FermentDetailCtrl'
        }
      }
    })
    .state('tabs.brewday', {
      url: '/brewday/:recipeId',
      views: {
        'home-tab': {
           templateUrl: 'core/brewday/brewday.tpl.html',
           controller: 'BrewDayCtrl'
        }
      }
    })
    .state('tabs.recipe', {
      url: '/recipe',
      views: {
        'home-tab': {
           templateUrl: 'core/recipe/recipe-list.tpl.html',
           controller: 'RecipeListCtrl'
        }
      }
    })
    .state('tabs.newRecipe', {
      url: '/newrecipe',
      views: {
        'home-tab': {
           templateUrl: 'core/recipe/recipe-editor.tpl.html',
           controller: 'RecipeEditorCtrl'
        }
      }
    })
    .state('tabs.colaborate', {
      url: '/colaborate',
      views: {
        'home-tab': {
           templateUrl: 'core/recipe/recipe-list.tpl.html',
           controller: 'RecipeListCtrl'
        }
      }
    }).state('tabs.favorite', {
      url: '/favorite',
      views: {
        'home-tab': {
           templateUrl: 'core/recipe/recipe-list.tpl.html',
           controller: 'RecipeListCtrl'
        }
      }
    }).state('tabs.public', {
      url: '/public',
      views: {
        'home-tab': {
           templateUrl: 'core/recipe/recipe-public-list.tpl.html',
           controller: 'RecipePublicListCtrl'
        }
      }
    })//No es hijo de recipe porque si fuera asi tendria que ser una view internior por ionic
    .state('tabs.recipeDetail', {
      url: '/recipe/detail/:recipeId',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-detail.tpl.html',
          controller: 'RecipeDetailCtrl'
        }
      }
    }).state('tabs.recipeEdit', {
      url: '/recipe/edit/:recipeId',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-editor.tpl.html',
          controller: 'RecipeEditorCtrl'
        }
      }
    }).state('tabs.recipeClone', {
      url: '/recipe/clone/:recipeId',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-editor.tpl.html',
          controller: 'RecipeEditorCtrl'
        }
      }
    })
    // Edición avanzada (macerado, agua, hervido, fermentación, embotellado): la web embebida
    .state('tabs.recipeEditWeb', {
      url: '/recipe/edit-web/:recipeId',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-edit.tpl.html',
          controller: 'RecipeEdiCtrl'
        }
      }
    }).state('tabs.recipeFermentables', {
      url: '/recipe/fermentable',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-fermentable.tpl.html',
          controller: 'RecipeFermentableCtrl',
          params: {recipe: null},
        }
      }
    }).state('tabs.recipeLupulo', {
      url: '/recipe/lupulo',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-lupulo.tpl.html',
          controller: 'RecipeLupuloCtrl',
        }
      }
    }).state('tabs.recipeLevadura', {
      url: '/recipe/levadura',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-levadura.tpl.html',
          controller: 'RecipeLevaduraCtrl',
        }
      }
    }).state('tabs.recipeOtros', {
      url: '/recipe/otros',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-otros.tpl.html',
          controller: 'RecipeOtrosCtrl',
        }
      }
    }).state('tabs.recipeAgua', {
      url: '/recipe/agua',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-agua.tpl.html',
          controller: 'RecipeAguaCtrl',
        }
      }
    }).state('tabs.recipeMash', {
      url: '/recipe/mash',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-mash.tpl.html',
          controller: 'RecipeMashCtrl',
        }
      }
    }).state('tabs.recipeHervido', {
      url: '/recipe/hervido',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-hervido.tpl.html',
          controller: 'RecipeHervidoCtrl',
        }
      }
    }).state('tabs.recipeLog', {
      url: '/recipe/log/:recipeId',
      views: {
        'home-tab': {
          templateUrl: 'core/recipe/recipe-log.tpl.html',
          controller: 'RecipeLogCtrl'
        }
      }
    })
   .state('tabs.timer', {
      url: '/timer',
      views: {
        'timer-tab': {
           templateUrl: 'core/timer/timer.tpl.html',
           controller: 'timerCtrl'
        }
      }
    }).state('tabs.calculator', {
      url: '/calculator',
      views: {
        'calculator-tab': {
           templateUrl: 'core/calculator/calculator-main.tpl.html',
           controller: 'calculatorMainCtrl'
        }
      }
    }).state('tabs.calculatomixr', {
      url: '/calculator/mix',
      views: {
        'calculator-tab': {
          templateUrl: 'core/calculator/calculator-mix.tpl.html',
           controller: 'calculatorMixCtrl'
        }
      }
    }).state('tabs.calculatorabv', {
      url: '/calculator/abv',
      views: {
        'calculator-tab': {
           templateUrl: 'core/calculator/calculator-abv.tpl.html',
           controller: 'calculatorAbvCtrl'
        }
      }
    }).state('tabs.calculatorhydro', {
      url: '/calculator/hydro',
      views: {
        'calculator-tab': {
           templateUrl: 'core/calculator/calculator-hydro.tpl.html',
           controller: 'calculatorHydroCtrl'
        }
      }
    }).state('tabs.calculatorrefract', {
      url: '/calculator/refract',
      views: {
        'calculator-tab': {
           templateUrl: 'core/calculator/calculator-refract.tpl.html',
           controller: 'calculatorRefractCtrl'
        }
      }
    }).state('tabs.calculatordilution', {
      url: '/calculator/dilution',
      views: {
        'calculator-tab': {
           templateUrl: 'core/calculator/calculator-dilution.tpl.html',
           controller: 'calculatorDilutionCtrl'
        }
      }
    })
.state('info', {
      url: '/info',
           templateUrl: 'core/info/info.tpl.html',
           controller: 'infoCtrl'

    })
    .state('suggest', {
      url: '/suggest',
      templateUrl: 'core/info/suggest.tpl.html',
      controller: 'suggestCtrl'
    })
    ;

      var user = JSON.parse( window.localStorage.getItem( "user" ));
      if(user){
       $urlRouterProvider.otherwise("recipe");
      }else{
       $urlRouterProvider.otherwise("login");
      }

})

.run(function($rootScope,$filter,$location,BrewCalc,env,color, $ionicPopup, alertFactory,BrewHelper,$templateCache, $ionicPlatform, WaterReport, Recipe, $ionicLoading, $stateParams) {
         $ionicPlatform.ready(function() {
            // Hide the accessory bar by default (remove this to show the accessory bar above the keyboard
            // for form inputs)
          // for form inputs)
          // StatusBar, teclado y notificaciones se manejan desde js/native.js (Capacitor)
          });
         $rootScope.syncError = function(title, message){
            title = (title) ? title : "Error al sincronizar";
            message = (message) ? message :  "Desea continuar sin conexion o reloguear?";

             var confirmPopup = $ionicPopup.confirm({
               title: title,
               template: message,
             });
             return confirmPopup;


         }
         //si esta logueado lo guardo en el root
         var user = JSON.parse( window.localStorage.getItem( "user" ));
        if(user && user.hasPassword !== false){
            $rootScope.loginSuccess = true;
            $rootScope.user = user;
        }

        $rootScope.$templateCache = $templateCache;

        $rootScope.BrewCalc = BrewCalc;

        $rootScope.BrewHelper = BrewHelper;


        $rootScope.env = env;

        $rootScope.color = color;

         //preload
        var reports = JSON.parse( window.localStorage.getItem( "waterReport" ));
        if(!reports) {
          WaterReport.query(function(reports) {
            window.localStorage.setItem( "waterReport", JSON.stringify(reports));
          });
        }

        $rootScope.checkConection = function(){
              return window.Native.isOnline();
        }
        $rootScope.getAlerts = function() {
            return alertFactory.getAlerts();
        };

        $rootScope.encodeName = function(name) {
            return encodeURIComponent(name);
        };

        $rootScope.sharedUrl = function(_id) {
            return window.APP_CONFIG.webAppUrl + '/share.html#/' + _id;
        };

        $rootScope.formatDate = function(date) {
            return util.formatDate(date, $filter('date'));
        };

        $rootScope.round = function(value) {
            return Math.round(value);
        };

        $rootScope.round1 = function(value) {
            return BrewHelper.round(value,10);
        };

        $rootScope.round2 = function(value) {
            return BrewHelper.round(value,100);
        };
        $rootScope.save = function($scope) {
          if ( !angular.isDefined($scope.recipe.NAME) ) {
              $scope.notifications.push({
                  type:'danger',
                  title:'Nombre obligatorio',
                  text:'La receta debe tener un nombre'
              });
              alertFactory.create('danger','El nombre debe ser obligatorio');
          } else {
              if (!$scope.recipe.$save) {
                  $scope.recipe = new Recipe($scope.recipe);
              }
              $scope.recipe.BOIL_SIZE = $scope.BrewCalc.calculateBoilSize($scope.recipe.BATCH_SIZE, $scope.recipe.TrubChillerLosses, $scope.recipe.BOIL_TIME, $scope.recipe.PercentEvap, $scope.recipe.TopUpWater);

              $scope.saving = true;
              $scope.recipe.$save(function(saved){
                  $scope.saving = false;
                  $rootScope.updateRecipe($scope);

              },function(error) {
              });
          }
      };
      $rootScope.updateRecipe = function($scope){
        $ionicLoading.show({
          template: 'Descargando Receta... <ion-spinner icon="lines"></ion-spinner>',
        });

        $scope.recipe = Recipe.get({id:$stateParams.recipeId},function() {

                        //Verifico si realmente existe la receta que buscaba
                        if ( $scope.recipe._id ) {
                                $rootScope.recipe = $scope.recipe;
                                $scope.recipe.download_date = new Date();
                                window.localStorage.setItem( "recipe-"+$scope.recipe._id, JSON.stringify($scope.recipe));
                        } else {
                            $scope.errorLoading = true;
                            alertFactory.create('danger','La receta que intentas abrir no existe');
                        }
                         $ionicLoading.hide();

                    }, function(d) {
                            $ionicLoading.hide();
                             var confirmPopup = $ionicPopup.confirm({
                                     title: "Error al descargar la receta",
                                     template: "Desea reintentar o volver al listado?",
                                     cancelText: "Volver",
                                     okText:"Reintentar",
                             })
                            .then(function(res) {
                                     if(res) {
                                       $rootScope.updateRecipe();
                                     } else {
                                        $state.go('tabs.recipe');
                                     }
                           });
                         });
    }
    })
.controller('NavCtrl', function($scope, $ionicSideMenuDelegate, $ionicPopup, $rootScope, $state, $ionicHistory) {

  $scope.showMenu = function () {
    $ionicSideMenuDelegate.toggleLeft();
  };
  $scope.showRightMenu = function () {
    $ionicSideMenuDelegate.toggleRight();
  };
  // Cierra la sesión y borra todo lo guardado en el teléfono (menos el tema elegido).
  function clearPhone() {
     $rootScope.loginSuccess = false;
     $rootScope.user = null;
     var keepTheme = window.localStorage.getItem('theme');
     window.localStorage.clear();
     if (keepTheme) window.localStorage.setItem('theme', keepTheme);
     window.Native.googleLogout();
     $ionicHistory.nextViewOptions({ disableBack: true, historyRoot: true });
     $state.go('login');
  }

  /*
   * Baja de cuenta. El backend no tiene un servicio para que cada uno borre la suya, así que
   * se pide por mail y la borra un administrador. No mandar el google_id: funciona como credencial.
   */
  $scope.openDeleteInfo = function(){
     window.Native.openExternal(window.APP_CONFIG.deleteAccountUrl);
  };

  $scope.deleteAccount = function(){
     var to = window.APP_CONFIG.supportEmail;
     var user = $rootScope.user || JSON.parse(window.localStorage.getItem('user') || 'null') || {};
     $ionicSideMenuDelegate.toggleLeft(false);

     $ionicPopup.confirm({
         title: "Eliminar mi cuenta",
         template: "Se borran tu cuenta y todos tus datos de Brew-o-Matic, incluidas tus recetas, también en la web. No se puede deshacer." +
                   "<br><br>Te abrimos un mail con el pedido listo: enviálo desde la dirección de tu cuenta. " +
                   "Si no se abre, escribinos a <b>" + to + "</b>." +
                   "<br><br><a class='bom-popup-link' ng-click='openDeleteInfo()'>Ver qué se borra y otras formas de pedirlo</a>",
         scope: $scope,
         cancelText: "Cancelar",
         okText: "Pedir la baja",
         okType: "button-assertive"
     }).then(function(res) {
         if (!res) return;
         window.Native.composeMail(to, "Eliminar mi cuenta de Brew-o-Matic",
             "Hola, quiero eliminar mi cuenta de Brew-o-Matic y todos mis datos.\n\n" +
             "Nombre: " + (user.name || '-') + "\n" +
             "Email de la cuenta: " + (user.email || '-') + "\n" +
             "ID de usuario: " + (user._id || '-') + "\n");
         return $ionicPopup.confirm({
             title: "¿Enviaste el mail?",
             template: "Si ya lo enviaste, cerramos la sesión y borramos lo guardado en este teléfono.",
             cancelText: "Todavía no",
             okText: "Sí, borrar",
             okType: "button-assertive"
         }).then(function(sent) { if (sent) clearPhone(); });
     });
  };

  $scope.logout = function(){

     var confirmPopup = $ionicPopup.confirm({
         title: "Cerrar sesión",
         template: "¿Querés cerrar la sesión de tu cuenta?",
         cancelText: "Cancelar",
         okText: "Cerrar sesión"
       }).then(function(res) {
                   if(res) {
                       $ionicSideMenuDelegate.toggleLeft();
                       clearPhone();
                   } else {
                       $ionicSideMenuDelegate.toggleLeft();
                   }
         });
  }
  $rootScope.$watch('loginSuccess', function(){
      $scope.loginSuccess = $rootScope.loginSuccess;
  })
})
.controller('HomeTabCtrl', function($scope) {
})
.directive('iframeOnload', [function(){
return {
    scope: {
        callBack: '&iframeOnload'
    },
    link: function(scope, element, attrs){
        element.on('load', function(){
            return scope.callBack();
        })
    }
}}]);


