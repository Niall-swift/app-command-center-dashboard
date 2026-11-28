const { contextBridge, ipcRenderer } = require('electron');

// Suporte a Ctrl + Roda do Mouse para aumentar/diminuir zoom igual ao Chrome
window.addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const direction = e.deltaY < 0 ? 1 : -1;
    void ipcRenderer.invoke('window:adjustZoom', direction);
  },
  { passive: false }
);

contextBridge.exposeInMainWorld('avlDesktop', {
  isDesktop: true,
  supportsWebviewTag: true,
  platform: process.platform,
  window: {
    adjustZoom: (direction) => ipcRenderer.invoke('window:adjustZoom', direction),
    setZoom: (factor) => ipcRenderer.invoke('window:setZoom', factor),
    getZoom: () => ipcRenderer.invoke('window:getZoom'),
    resetAllZoom: () => ipcRenderer.invoke('window:resetAllZoom'),
    onZoomChanged: (callback) => {
      const listener = (_event, factor) => callback(factor);
      ipcRenderer.on('window:zoomChanged', listener);
      return () => ipcRenderer.removeListener('window:zoomChanged', listener);
    },
  },
  ispfy: {
    show: (bounds) => ipcRenderer.invoke('ispfy:show', bounds),
    setBounds: (bounds) => ipcRenderer.invoke('ispfy:setBounds', bounds),
    hide: () => ipcRenderer.invoke('ispfy:hide'),
    reload: () => ipcRenderer.invoke('ispfy:reload'),
    goBack: () => ipcRenderer.invoke('ispfy:goBack'),
    goForward: () => ipcRenderer.invoke('ispfy:goForward'),
    goHome: () => ipcRenderer.invoke('ispfy:goHome'),
    destroy: () => ipcRenderer.invoke('ispfy:destroy'),
    getState: () => ipcRenderer.invoke('ispfy:getState'),
    adjustZoom: (direction) => ipcRenderer.invoke('ispfy:adjustZoom', direction),
    setZoom: (factor) => ipcRenderer.invoke('ispfy:setZoom', factor),
    onState: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('ispfy:state', listener);
      return () => ipcRenderer.removeListener('ispfy:state', listener);
    },
    onError: (callback) => {
      const listener = (_event, err) => callback(err);
      ipcRenderer.on('ispfy:error', listener);
      return () => ipcRenderer.removeListener('ispfy:error', listener);
    },
    onRequestSync: (callback) => {
      const listener = () => callback();
      ipcRenderer.on('ispfy:requestSync', listener);
      return () => ipcRenderer.removeListener('ispfy:requestSync', listener);
    },
    onZoomChanged: (callback) => {
      const listener = (_event, factor) => callback(factor);
      ipcRenderer.on('ispfy:zoomChanged', listener);
      return () => ipcRenderer.removeListener('ispfy:zoomChanged', listener);
    },
  },
});
