/** 프로그램의 시작. 창 하나를 열고, 창이 할 수 있는 일을 꼭 필요한 것으로 좁힌다. */
import { join } from 'node:path';
import { app, BrowserWindow, Menu, protocol, session as webSession } from 'electron';
import { createApi } from '../service/api.ts';
import { PAGE_HEADERS, readPage } from '../service/pages.ts';
import { connect } from './ipc.ts';
import { systemPorts } from './platform.ts';

const SCHEME = 'beomkey';
const PAGES = join(import.meta.dirname, '../renderer');
const PRELOAD = join(import.meta.dirname, '../preload/index.cjs');
/** 개발할 때만 있는 화면 서버 */
const DEV = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const HOME = `${DEV ?? `${SCHEME}://app`}/renderer/index.html`;

const TICK_MS = 1_000;
/** 공유 폴더가 대답하지 않아도 이만큼만 기다리고 끈다. 저장하지 못한 것은 이 컴퓨터의 사본에 남는다. */
const QUIT_WAIT_MS = 5_000;

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true } }]);

/** 화면은 프로그램 안의 파일만 읽는다. 바깥 주소로 나가는 요청은 모두 막는다. */
function closeOffWeb(): void {
  protocol.handle(SCHEME, async ({ url }) => {
    const page = await readPage(PAGES, 'renderer', decodeURIComponent(new URL(url).pathname));
    return page ? new Response(page.bytes, { headers: { ...PAGE_HEADERS, 'Content-Type': page.type } }) : new Response(null, { status: 404 });
  });
  const web = webSession.defaultSession;
  web.webRequest.onBeforeRequest(({ url }, answer) => {
    const inside = url.startsWith(`${SCHEME}://app/`) || (DEV !== undefined && /^(devtools|ws|http):/.test(url));
    answer({ cancel: !inside });
  });
  web.setPermissionRequestHandler((_, __, answer) => answer(false));
  web.setPermissionCheckHandler(() => false);
}

function openWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 560,
    show: false,
    title: 'beomkey',
    backgroundColor: '#f6fbfa',
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, devTools: DEV !== undefined },
  });
  window.once('ready-to-show', () => window.show());
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return window;
}

function start(): void {
  // 맥은 메뉴가 있어야 복사·붙여넣기 단축키가 듣는다.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  closeOffWeb();
  const window = openWindow();
  const { session, call } = createApi(systemPorts(window, PAGES, app.getPath('userData')));
  connect(window, HOME, call, (listener) => session.onChange(listener));

  const timer = setInterval(() => void session.tick().catch(console.error), TICK_MS);
  let closing = false;
  app.on('before-quit', (event) => {
    if (closing) return;
    closing = true;
    event.preventDefault();
    clearInterval(timer);
    const waited = new Promise((done) => setTimeout(done, QUIT_WAIT_MS));
    void Promise.race([session.quit(), waited]).finally(() => app.exit());
  });
  app.on('second-instance', () => {
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void window.loadURL(HOME);
}

// 두 번 켜면 이미 열린 창을 앞으로 가져온다.
if (app.requestSingleInstanceLock()) void app.whenReady().then(start);
else app.quit();
