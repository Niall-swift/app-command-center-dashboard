const { ipcRenderer } = require('electron');

// Preload mínimo e sandboxed exclusivamente para o <webview> do ISPFY:
// habilita Ctrl + Roda do Mouse (aumentar/diminuir) sem expor nenhuma API à página.
window.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const direction = e.deltaY < 0 ? 1 : -1;
    ipcRenderer.send('webview:wheelZoom', direction);
  },
  { passive: false }
);
