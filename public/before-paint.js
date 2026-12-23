// Sets the board and the theme before the first paint. A file of its own, so the site's security policy can forbid inline scripts.
try {
  const root = document.documentElement;
  root.dataset.board = localStorage.getItem('chess-theory:board') || 'teal';
  const theme = JSON.parse(localStorage.getItem('chess-theory:theme')) || {};
  for (const name in theme) root.style.setProperty(name, theme[name]);
  if (theme['--navbar-bg']) document.querySelector('meta[name="theme-color"]').content = theme['--navbar-bg'];
  if (localStorage.getItem('chess-theory:started')) root.dataset.returning = '';
} catch { /* The app sets both when it has started. */ }
// Some pages show before the app has started. A button pressed in that moment is pressed again by src/app/early.ts.
addEventListener('click', (event) => { window.pressedEarly = event.target.closest('[data-drawn] button') || window.pressedEarly; });
