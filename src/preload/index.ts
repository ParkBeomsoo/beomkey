/** 화면에 열어 주는 것은 이 둘뿐이다. */
import { contextBridge, ipcRenderer } from 'electron';
import { CALL, CHANGED } from '../shared/channels.ts';
import type { Bridge } from '../shared/api.ts';

const bridge: Bridge = {
  call: (method, args) => ipcRenderer.invoke(CALL, method, args) as ReturnType<Bridge['call']>,
  onChange: (listener) => {
    const heard = (): void => listener();
    ipcRenderer.on(CHANGED, heard);
    return () => ipcRenderer.off(CHANGED, heard);
  },
};

contextBridge.exposeInMainWorld('beomkey', bridge);
