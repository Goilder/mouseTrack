// Reserved for future IPC (e.g., binary uploads). For now, web build is recommended for video uploads.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('electronApi', {});
