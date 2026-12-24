/**
 * 실제 창으로 처음부터 끝까지: 새 파일 만들기 → 비밀번호 맡기기 → 잠그고 다시 열기 → 초대한 사람이 가입하기.
 *
 * 창은 빌드한 프로그램 그대로이고, 핸드폰은 크롬이나 엣지의 가상 인증기가 대신한다.
 * 파일 고르기 창과 '브라우저로 열기'만 시험에서 정한 것으로 바꾼다.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import electron from 'electron';
import { type Browser, chromium, _electron, type ElectronApplication, type Page } from 'playwright-core';

const MAIN = join(import.meta.dirname, '../../out/main/index.js');
const act = (name: string): string => `[data-act="${name}"]`;

interface Desk {
  app: ElectronApplication;
  window: Page;
  /** 화면의 단추를 눌러 핸드폰 승인을 시작하고, 핸드폰으로 승인한다. */
  approve(start: () => Promise<void>): Promise<void>;
}

let home: string;
let vault: string;
let browser: Browser;
const apps: ElectronApplication[] = [];

/** 갤럭시처럼 새 값(PRF)을 계산해 주지 않는 핸드폰과 계산해 주는 핸드폰 */
async function phone(hasPrf: boolean): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'hybrid', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf, automaticPresenceSimulation: true },
  });
  return page;
}

/** 자기 컴퓨터(따로 둔 설정 폴더)와 자기 핸드폰을 가진 한 사람 */
async function desk(who: string, hasPrf: boolean): Promise<Desk> {
  const app = await _electron.launch({ executablePath: electron as unknown as string, args: [MAIN, `--user-data-dir=${join(home, who)}`] });
  apps.push(app);
  await app.evaluate(({ dialog, shell }, path) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    shell.openExternal = (url) => {
      (globalThis as { asked?: string }).asked = url;
      return Promise.resolve();
    };
  }, vault);
  const page = await phone(hasPrf);
  const asked = (): Promise<string | undefined> => app.evaluate(() => (globalThis as { asked?: string }).asked);
  let last: string | undefined;
  return {
    app,
    window: await app.firstWindow(),
    async approve(start) {
      await start();
      let url = await asked();
      for (const until = Date.now() + 15_000; !url || url === last; url = await asked()) {
        assert.ok(Date.now() < until, '핸드폰 승인 화면을 열지 않았습니다');
        await new Promise((done) => setTimeout(done, 100));
      }
      last = url;
      await page.goto(url);
      await page.click('#approve');
      await page.waitForSelector('#done:not([hidden])');
    },
  };
}

before(async () => {
  home = await mkdtemp(join(tmpdir(), 'beomkey-e2e-'));
  vault = join(home, '우리회사.beomkey');
  browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
});

after(async () => {
  for (const app of apps) await app.close();
  await browser.close();
  await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('파일을 만들고, 잠갔다 다시 열고, 초대한 사람과 함께 쓴다', { timeout: 120_000 }, async (t) => {
  const boss = await desk('boss', false);
  let key = '';

  await t.test('창은 바깥 주소로 나가지 못하고 컴퓨터의 기능을 직접 부르지 못한다', async () => {
    const seen = await boss.window.evaluate(async () => ({
      web: await fetch('https://example.com').then(
        () => '열림',
        () => '막힘',
      ),
      node: typeof (globalThis as { require?: unknown }).require,
      bridge: Object.keys((globalThis as unknown as { beomkey: object }).beomkey),
    }));
    assert.deepEqual(seen, { web: '막힘', node: 'undefined', bridge: ['call', 'onChange'] });
  });

  await t.test('새 파일을 만들고 비밀번호를 맡긴다', async () => {
    const { window } = boss;
    await window.click(act('new-vault'));
    await window.fill('#vault-name', '우리회사');
    await window.fill('#my-name', '김서연');
    await window.fill('#new-password', 'office-pass-2026');
    await window.fill('#new-password2', 'office-pass-2026');
    await boss.approve(() => window.click(act('create-vault')));
    await window.check('#recovery-saved');
    await window.click(act('recovery-done'));

    await window.click(act('add-item'));
    await window.fill('#item-name', '서버 관리 콘솔');
    await window.fill('#item-id', 'ops-root');
    await window.fill('#item-password', 'Zx7-server-room');
    await window.click(act('save-item'));
    await window.waitForSelector('[data-item="서버 관리 콘솔"]');
  });

  await t.test('파일에는 이름도 비밀번호도 읽히는 글로 남지 않는다', async () => {
    await boss.window.waitForSelector('text=저장됨');
    const bytes = await readFile(vault);
    for (const word of ['서버 관리 콘솔', 'ops-root', 'Zx7-server-room', '김서연']) assert.equal(bytes.includes(word), false, word);
  });

  await t.test('잠그면 비밀번호와 핸드폰으로 다시 연다', async () => {
    const { window } = boss;
    await window.click(act('lock'));
    await window.fill('#login-password', 'office-pass-2026');
    await boss.approve(() => window.click(act('open-with-phone')));
    await window.click('[data-item="서버 관리 콘솔"]');
    await window.click(act('show-password'));
    assert.equal(await window.textContent('#password-value'), 'Zx7-server-room');
  });

  await t.test('초대 키를 받은 사람이 자기 컴퓨터와 핸드폰으로 가입한다', async () => {
    await boss.window.click('[data-nav="members"]');
    await boss.window.click(act('new-invite'));
    await boss.window.fill('#invite-name', '한유진');
    await boss.window.click(act('make-invite'));
    key = (await boss.window.textContent('#issued-key'))?.trim() ?? '';
    await boss.window.click(act('close'));
    await boss.window.waitForSelector('text=저장됨');

    const newcomer = await desk('newcomer', true);
    const { window } = newcomer;
    await window.click(act('open-file'));
    await window.click(act('use-key'));
    await window.fill('#given-key', key);
    await window.click(act('check-key'));
    await window.fill('#new-password', 'yujin-pass-2026');
    await window.fill('#new-password2', 'yujin-pass-2026');
    await newcomer.approve(() => window.click(act('join')));
    await window.waitForSelector('[data-nav="passwords"]');
    // 아직 아무 권한도 받지 않았으니 관리자의 비밀번호는 보이지 않는다.
    assert.equal(await window.locator('[data-item]').count(), 0);

    await boss.window.waitForSelector('[data-member="한유진"]', { timeout: 20_000 });
  });
});
