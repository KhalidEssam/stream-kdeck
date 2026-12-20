import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('kdeck', {
  copyAddress: (index: number) => ipcRenderer.invoke('kdeck:copy-address', index),
  pairPhone: () => ipcRenderer.invoke('kdeck:pair-phone'),
  onCodeEnded: (cb: (paired: boolean) => void) => {
    ipcRenderer.on('kdeck:code-ended', (_event, paired: boolean) => cb(paired));
  },
  onShowCode: (cb: () => void) => {
    ipcRenderer.on('kdeck:show-code', () => cb());
  },
});
