const { contextBridge, ipcRenderer } = require('electron');

const versions = Object.freeze({
  electron: process.versions.electron,
  chrome: process.versions.chrome,
});

const windowControls = Object.freeze({
  minimize: () => ipcRenderer.invoke('proto:window-minimize'),
  toggleMaximize: () => ipcRenderer.invoke('proto:window-toggle-maximize'),
  isMaximized: () => ipcRenderer.invoke('proto:window-is-maximized'),
  close: () => ipcRenderer.invoke('proto:window-close'),
  onMaximizeChange: (callback) => {
    const listener = (_event, maximized) => callback(maximized);
    ipcRenderer.on('proto:window-maximize-changed', listener);
    return () => ipcRenderer.removeListener('proto:window-maximize-changed', listener);
  },
});

contextBridge.exposeInMainWorld(
  'protoDesktop',
  Object.freeze({
    isDesktop: true,
    platform: process.platform,
    versions,
    windowControls,
    files: Object.freeze({
      open: () => ipcRenderer.invoke('proto:file-open'),
      save: (token, suggested, text) => ipcRenderer.invoke('proto:file-save', token, suggested, text),
    }),
  }),
);
