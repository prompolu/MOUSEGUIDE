import { contextBridge, ipcRenderer } from 'electron';

// The only bridge between MouseGuide's local pages and the main process, limited to known channels.
const SEND = new Set([
  'ask:submit', 'ask:close',
  'overlay:control', 'overlay:interactive', 'overlay:controls-rect', 'overlay:hidden-ack',
  'zones:save', 'zones:cancel',
  'bubble:press', 'bubble:drag', 'bubble:release', 'bubble:menu',
  'browser:go', 'browser:nav', 'browser:tab', 'browser:bounds',
  'page:error',
]);
const INVOKE = new Set([
  'app:state', 'auth:submit', 'auth:signout', 'chat:get', 'chat:send', 'chat:choose', 'chat:rate', 'guide:export', 'family', 'history:clear', 'billing:open', 'billing:switch',
  'zones:open', 'settings:set', 'onboarding:done', 'perm:request', 'app:relaunch',
  'auth:verify', 'auth:reset', 'auth:resend', 'auth:oauth', 'account:delete', 'link:open',
  'chat:event', 'connector:start', 'connector:disconnect', 'profile:set', 'profile:photo', 'update:install',
  'agent:folder', 'agent:send', 'agent:act', 'mcp:status', 'browser:open', 'pdf:save',
]);
const RECEIVE = new Set([
  'ask:state', 'overlay:status', 'overlay:step', 'overlay:finish', 'overlay:hide', 'zones:init',
  'state:changed', 'bubble:busy', 'update:progress', 'agent:changed', 'browser:url', 'browser:focus', 'browser:pane',
]);

contextBridge.exposeInMainWorld('mg', {
  strings: ipcRenderer.sendSync('strings'),
  platform: process.platform,
  send: (channel: string, data?: unknown) => { if (SEND.has(channel)) ipcRenderer.send(channel, data); },
  invoke: (channel: string, data?: unknown) =>
    INVOKE.has(channel) ? ipcRenderer.invoke(channel, data) : Promise.reject(new Error('unknown channel')),
  on: (channel: string, fn: (data: unknown) => void) => {
    if (RECEIVE.has(channel)) ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});
