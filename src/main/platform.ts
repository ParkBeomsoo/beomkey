/** 운영체제에 부탁하는 것들: 파일 고르기 창, 클립보드, 최근 파일 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type BrowserWindow, clipboard, ClipboardItem, dialog, type FileFilter, shell } from 'electron';
import { nodeDisk } from '../service/file-store.ts';
import { PhoneServer } from '../service/phone-server.ts';
import type { ClipboardPort, DialogPort, Ports, RecentFile, RecentPort } from '../service/ports.ts';

const VAULT: FileFilter[] = [{ name: 'beomkey 보관 파일', extensions: ['beomkey'] }];
const CSV: FileFilter[] = [{ name: '표 파일 (CSV)', extensions: ['csv'] }];
const RECENT_KEPT = 5;

/**
 * 비밀번호를 복사할 때 함께 적는 표시. 윈도우의 클립보드 기록(Win+V)과 다른 기기로 보내기,
 * 맥의 클립보드 관리 프로그램이 이 표시를 보고 남기지 않는다. 값은 '허용 안 함'을 뜻하는 0이다.
 */
const DO_NOT_KEEP =
  process.platform === 'darwin' ? ['org.nspasteboard.ConcealedType'] : ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard'];

const marks = (): Record<string, Blob> => Object.fromEntries(DO_NOT_KEEP.map((name) => [`electron application/osclipboard;format="${name}"`, new Blob([new Uint8Array(4)])]));

export const systemClipboard: ClipboardPort = {
  write: (text) => clipboard.write([new ClipboardItem({ 'text/plain': text, ...marks() })]),
  read: () => clipboard.readText(),
  clear: async () => clipboard.clear(),
};

const asFileName = (name: string): string => name.replace(/[\\/:*?"<>|]/g, ' ').trim();

function dialogsOf(window: BrowserWindow): DialogPort {
  const open = async (title: string, filters: FileFilter[]): Promise<string | null> => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title, filters, properties: ['openFile'] });
    return canceled ? null : (filePaths[0] ?? null);
  };
  const save = async (title: string, name: string, filters: FileFilter[]): Promise<string | null> => {
    const { canceled, filePath } = await dialog.showSaveDialog(window, { title, defaultPath: asFileName(name), filters });
    return canceled || !filePath ? null : filePath;
  };
  return {
    openVault: () => open('보관 파일 열기', VAULT),
    newVault: (name) => save('새 보관 파일을 둘 곳', `${name}.beomkey`, VAULT),
    openCopy: () => open('합칠 사본 고르기', VAULT),
    openCsv: () => open('가져올 표 파일 고르기', CSV),
    saveCsv: (name) => save('표 파일로 내보내기', name, CSV),
  };
}

/** 최근에 연 파일의 자리와 이름만 적어 둔다. */
function recentIn(path: string): RecentPort {
  const list = async (): Promise<RecentFile[]> => {
    try {
      return JSON.parse(await readFile(path, 'utf8')) as RecentFile[];
    } catch {
      return [];
    }
  };
  return {
    list,
    async remember(file) {
      const others = (await list()).filter((old) => old.path !== file.path);
      await writeFile(path, JSON.stringify([file, ...others].slice(0, RECENT_KEPT)));
    },
  };
}

/** pages: 빌드한 화면이 있는 폴더, own: 이 컴퓨터에서만 쓰는 폴더 */
export const systemPorts = (window: BrowserWindow, pages: string, own: string): Ports => ({
  now: Date.now,
  phone: new PhoneServer(pages, (url) => shell.openExternal(url)),
  clipboard: systemClipboard,
  dialogs: dialogsOf(window),
  disk: nodeDisk,
  recent: recentIn(join(own, 'recent.json')),
  copies: join(own, 'copies'),
});
