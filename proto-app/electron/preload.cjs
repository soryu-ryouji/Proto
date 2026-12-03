const { contextBridge } = require('electron');

const versions = Object.freeze({
  electron: process.versions.electron,
  chrome: process.versions.chrome,
});

contextBridge.exposeInMainWorld(
  'protoDesktop',
  Object.freeze({
    isDesktop: true,
    platform: process.platform,
    versions,
  }),
);
