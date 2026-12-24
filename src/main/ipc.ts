/** 화면과 주고받는 단 하나의 길. 우리 화면이 보낸 것만 받는다. */
import { type BrowserWindow, ipcMain } from 'electron';
import type { Reply } from '../shared/api.ts';
import { CALL, CHANGED } from '../shared/channels.ts';

type Call = (method: string, args: unknown[]) => Promise<Reply>;

export function connect(window: BrowserWindow, home: string, call: Call, onChange: (listener: () => void) => void): void {
  ipcMain.handle(CALL, (event, method: unknown, args: unknown): Promise<Reply> => {
    const frame = event.senderFrame;
    const ours = frame !== null && frame === window.webContents.mainFrame && frame.url === home;
    if (!ours || typeof method !== 'string' || !Array.isArray(args)) return Promise.resolve({ ok: false, code: 'badChange', message: '알 수 없는 요청입니다.' });
    return call(method, args);
  });
  onChange(() => {
    if (!window.isDestroyed()) window.webContents.send(CHANGED);
  });
}
