(function () {
  const root = document.documentElement;
  try {
    const apiKey = 'AIzaSyAtzbIZvFLQM65QhOwph0PFpO9vOYcYUdE';
    const storedAuth = localStorage.getItem('firebase:authUser:' + apiKey + ':[DEFAULT]');
    const uid = storedAuth && JSON.parse(storedAuth).uid;
    const lastUid = localStorage.getItem('mj_last_user_uid');
    let cached = uid && localStorage.getItem('mj_theme_' + uid);
    if (!cached && uid && (!lastUid || lastUid === uid)) {
      cached = localStorage.getItem('mj_theme_legacy') || localStorage.getItem('mj_theme_active');
    }

    const preferences = JSON.parse(cached || '{}');
    const themes = ['default', 'midnight', 'sunset', 'forest', 'rose', 'ocean', 'aurora', 'ember', 'lavender', 'slate'];
    const backgrounds = ['gradient', 'mesh', 'solid', 'waves', 'noir'];
    const theme = themes.includes(preferences.theme) ? preferences.theme : 'default';
    const bgStyle = backgrounds.includes(preferences.bgStyle) ? preferences.bgStyle : 'gradient';
    root.dataset.mjTheme = theme;
    root.dataset.mjBg = bgStyle;
    if (uid) {
      try {
        localStorage.setItem('mj_theme_' + uid, JSON.stringify({ theme, bgStyle }));
        localStorage.setItem('mj_theme_active', JSON.stringify({ theme, bgStyle }));
        localStorage.setItem('mj_last_user_uid', uid);
        const cachedPremium = localStorage.getItem('mj_is_premium_' + uid);
        if (cachedPremium !== null) root.dataset.mjPremium = cachedPremium;
      } catch (e) {}
    } else {
      try {
        const active = localStorage.getItem('mj_theme_active');
        if (active && !localStorage.getItem('mj_theme_legacy')) {
          localStorage.setItem('mj_theme_legacy', active);
        }
        localStorage.setItem('mj_theme_active', JSON.stringify({ theme, bgStyle }));
      } catch (e) {}
      root.dataset.mjPremium = '0';
    }
    if (theme !== 'default') root.classList.add('theme-' + theme);
    root.classList.add('bg-style-' + bgStyle);
  } catch (e) {}

  document.addEventListener('DOMContentLoaded', function () {
    if (root.dataset.mjPremium !== '1') return;
    document.querySelectorAll('.logo-title').forEach(function (el) {
      el.classList.add('premium-brand');
      if (!el.querySelector('.premium-sup')) {
        el.innerHTML = 'MyJournal+<sup class="premium-sup">Premium</sup>';
      }
    });
  });
})();
