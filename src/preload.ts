import { contextBridge, ipcRenderer } from 'electron';

// The only bridge between MouseGuide's local pages and the main process.
contextBridge.exposeInMainWorld('mg', {
  strings: ipcRenderer.sendSync('strings'),
  send: (channel: string, data?: unknown) => ipcRenderer.send(channel, data),
  on: (channel: string, fn: (data: any) => void) => ipcRenderer.on(channel, (_e, data) => fn(data)),
});
