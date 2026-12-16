/* VeilVault security shell: clickjacking guard. No third-party fonts. */
(function(){
  "use strict";
  if(window.top!==window.self){
    try{window.top.location=window.self.location.href}catch(e){
      document.documentElement.style.display="none";
    }
  }
})();
