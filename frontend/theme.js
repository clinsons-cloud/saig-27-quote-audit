'use strict';
const themeButton = document.getElementById('theme-toggle');
let activeTheme = 'light';
try {
  activeTheme = localStorage.getItem('fn27-theme') === 'dark' ? 'dark' : 'light';
} catch (_) {}
function applyTheme(theme) {
  activeTheme = theme;
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  themeButton.textContent = theme === 'dark' ? '☀ 白天' : '☾ 夜间';
  themeButton.setAttribute('aria-label', theme === 'dark' ? '切换为白天模式' : '切换为夜间模式');
}
applyTheme(activeTheme);
themeButton.addEventListener('click', () => {
  applyTheme(activeTheme === 'dark' ? 'light' : 'dark');
  try { localStorage.setItem('fn27-theme', activeTheme); } catch (_) {}
});
