// Narrow desktop bridge for the Nova app page (main frame only).
// Sandboxed CommonJS preload: only these members are exposed.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('NovaDesktop', {
  isDesktop: true,
  clearBrowserData: () => ipcRenderer.invoke('nova:clear-browser-data'),
  openChrome: (url) => ipcRenderer.invoke('nova:open-chrome', String(url ?? '')),
  update: {
    check: () => ipcRenderer.invoke('nova:update-check'),
    state: () => ipcRenderer.invoke('nova:update-state'),
    download: () => ipcRenderer.invoke('nova:update-download'),
    cancel: () => ipcRenderer.invoke('nova:update-cancel'),
    install: () => ipcRenderer.invoke('nova:update-install'),
    onProgress: (cb) => {
      const listener = (_event, state) => {
        try {
          cb(state);
        } catch {
          /* ignore renderer callback errors */
        }
      };
      ipcRenderer.on('nova:update-progress', listener);
      return () => ipcRenderer.removeListener('nova:update-progress', listener);
    },
  },
});
