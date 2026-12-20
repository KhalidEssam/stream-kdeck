import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('live', {
  status: (state: string) => ipcRenderer.send('live:status', state),
  offer: (sdp: string) => ipcRenderer.send('live:offer', sdp),
  answer: (apply: (sdp: string) => void) => ipcRenderer.once('live:answer', (_event, sdp) => apply(sdp)),
});
