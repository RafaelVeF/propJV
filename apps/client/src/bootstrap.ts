// Keep the game and admin lifecycles independent (including direct URL access).
const pathname = window.location.pathname;
if (pathname.startsWith('/admin') && pathname.slice(6).replaceAll('/', '') === '') {
  void import('./admin/admin').then(({ initAdmin }) => initAdmin());
} else {
  void import('./main');
}
