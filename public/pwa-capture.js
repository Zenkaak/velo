(function () {
  if (typeof window === 'undefined') return;

  // Capture beforeinstallprompt as early as possible before React hydration
  window.__veloDeferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    window.__veloDeferredInstallPrompt = event;
  });

  // Never allow the landing page (/) to load inside an installed standalone PWA
  try {
    var path = window.location.pathname;
    if (path === '/' || path === '') {
      var isStandalone =
        (window.matchMedia &&
          (window.matchMedia('(display-mode: standalone)').matches ||
            window.matchMedia('(display-mode: minimal-ui)').matches ||
            window.matchMedia('(display-mode: fullscreen)').matches)) ||
        window.navigator.standalone === true ||
        (document.referrer && document.referrer.indexOf('android-app://') === 0) ||
        window.location.search.indexOf('source=pwa') !== -1;

      if (isStandalone) {
        window.location.replace('/auth?source=pwa');
      }
    }
  } catch {
    // Fallback client guard in VeloLandingPage handles redirect safely
  }
})();
