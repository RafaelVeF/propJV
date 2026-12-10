// Keep the game and admin lifecycles independent (including direct URL access).
if (window.location.pathname.replace(/\/+$/, '') === '/admin') {
  void import('./admin/admin').then(({ initAdmin }) => initAdmin());
} else {
  void import('./main');
}
