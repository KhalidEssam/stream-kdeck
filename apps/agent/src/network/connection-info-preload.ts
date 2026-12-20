import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('kdeck', {
  copyAddress: (index: number) => ipcRenderer.invoke('kdeck:copy-address', index),
});
