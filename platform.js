/* Camada de detecção de plataforma do FLÁVIO TV.
   Sem dependências e sem efeitos colaterais: mantém a mesma regra de
   identificação usada pelo app principal antes da modularização. */
(() => {
  "use strict";
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const standalone = typeof navigator !== "undefined" && navigator.standalone === true;
  const displayStandalone = typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const nativeCapacitor = Boolean(window.Capacitor?.isNativePlatform?.());
  const webView = /; wv\)/i.test(ua);
  const mobileUA = /Android|iPhone|iPad|iPod/i.test(ua);

  const api = Object.freeze({
    nativeCapacitor,
    standalone: Boolean(standalone || displayStandalone),
    webView,
    mobileUA,
    isMobileAppMode() {
      return Boolean(nativeCapacitor || standalone || displayStandalone || webView || mobileUA);
    },
    isTouchDevice() {
      return typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches;
    },
    isTelevision() {
      return /Android TV|GoogleTV|BRAVIA|AFT[A-Z0-9]+|SmartTV|Tizen|Web0S/i.test(ua);
    }
  });

  Object.defineProperty(window, "FlavioPlatform", {
    value: api,
    configurable: false,
    enumerable: false,
    writable: false
  });
})();
