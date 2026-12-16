/* VeilVault security shell: font activation without inline handlers,
   clickjacking guard. Loaded before every page script. */
(function(){
  "use strict";
  if(window.top!==window.self){
    try{window.top.location=window.self.location.href}catch(e){
      document.documentElement.style.display="none";
    }
    return;
  }
  document.querySelectorAll("link[data-font]").forEach(function(l){l.media="all"});
})();
