// WORDFORGE input: keyboard-first play with mouse/touch parity.
// Letters fill the selected tile and advance; arrows move the selection; Enter forges.
// Hammer/quench/undo live on buttons plus Alt+H / Alt+Q / Alt+U so plain H, Q and U
// stay available as letters. Esc returns to the menu.
export function attachKeyboard(handlers) {
  function onKey(event) {
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      if (event.code === 'KeyH') { event.preventDefault(); handlers.hammer(); return; }
      if (event.code === 'KeyQ') { event.preventDefault(); handlers.quench(); return; }
      if (event.code === 'KeyU') { event.preventDefault(); handlers.undo(); return; }
    }
    if (event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key === 'Enter') { event.preventDefault(); handlers.forge(); return; }
    if (key === 'Escape') { handlers.back(); return; }
    if (key === 'ArrowLeft') { event.preventDefault(); handlers.moveSelection(-1); return; }
    if (key === 'ArrowRight') { event.preventDefault(); handlers.moveSelection(1); return; }
    if (key === 'Backspace') { event.preventDefault(); handlers.backspace(); return; }
    if (/^[a-zA-Z]$/.test(key)) handlers.typeLetter(key.toUpperCase());
  }
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

export function attachPlayClicks(root, handlers) {
  root.querySelectorAll('[data-tile]').forEach((el) => {
    el.addEventListener('click', () => handlers.selectTile(Number(el.dataset.tile)));
  });
  root.querySelectorAll('[data-letter]').forEach((el) => {
    el.addEventListener('click', () => handlers.typeLetter(el.dataset.letter));
  });
  const bind = (id, fn) => {
    const el = root.querySelector(id);
    if (el) el.addEventListener('click', fn);
  };
  bind('#forge-btn', handlers.forge);
  bind('#hammer-btn', handlers.hammer);
  bind('#quench-btn', handlers.quench);
  bind('#undo-btn', handlers.undo);
  bind('#giveup-btn', handlers.giveUp);
  bind('#back-btn', handlers.back);
}
