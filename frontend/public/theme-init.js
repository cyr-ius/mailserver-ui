// Resolve the theme before first paint, otherwise a dark-mode reload
// flashes the light canvas until Angular boots. Mirrors ThemeService.
(function () {
  try {
    var stored = localStorage.getItem('mailserver-ui-theme');
    var mode = stored === 'light' || stored === 'dark' ? stored : 'auto';
    var theme =
      mode === 'auto'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : mode;
    document.documentElement.setAttribute('data-bs-theme', theme);
    document
      .querySelector('meta[name="theme-color"]')
      .setAttribute('content', theme === 'dark' ? '#0d1220' : '#eef1f6');
  } catch (error) {
    document.documentElement.setAttribute('data-bs-theme', 'light');
  }
})();
