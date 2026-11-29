import { contextBridge, ipcRenderer } from 'electron';

// The only bridge between MouseGuide's local pages and the main process, limited to known channels.
const SEND = new Set([
  'ask:submit', 'ask:close', 'auth:submit',
  'overlay:control', 'overlay:interactive', 'overlay:controls-rect', 'overlay:hidden-ack',
  'zones:save', 'zones:cancel',
]);
const RECEIVE = new Set(['ask:state', 'overlay:status', 'overlay:step', 'overlay:finish', 'overlay:hide', 'zones:init']);

contextBridge.exposeInMainWorld('mg', {
  strings: ipcRenderer.sendSync('strings'),
  send: (channel: string, data?: unknown) => { if (SEND.has(channel)) ipcRenderer.send(channel, data); },
  on: (channel: string, fn: (data: unknown) => void) => {
    if (RECEIVE.has(channel)) ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
