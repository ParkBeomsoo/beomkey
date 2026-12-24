import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { b64 } from '../../src/core/encoding.ts';
import { newPhoneHandle } from '../../src/core/login.ts';
import { PhoneServer } from '../../src/service/phone-server.ts';
import type { PhoneAsk } from '../../src/service/ports.ts';

let pages: string;
beforeAll(async () => {
  pages = await mkdtemp(join(tmpdir(), 'beomkey-pages-'));
  await mkdir(join(pages, 'phone'));
  await writeFile(join(pages, 'phone', 'index.html'), '<h1>핸드폰 승인</h1>');
  await writeFile(join(pages, 'secret.js'), '다른 화면의 파일');
});
afterAll(() => rm(pages, { recursive: true, force: true }));

const LOGIN: PhoneAsk = { kind: 'login', name: '우리회사' };
/** 본인 확인까지 한 인증 자료 (33번째 바이트가 표시) */
const authData = (flags: number): string => b64(Uint8Array.from({ length: 37 }, (_, index) => (index === 32 ? flags : 0)));

/** 화면이 뜨면 할 일을 정해 두고 물어본다. */
function ask(what: PhoneAsk, page: (url: string) => Promise<void>, waitMs?: number, stop = new AbortController()) {
  let failed: unknown;
  const server = new PhoneServer(pages, async (url) => void page(url).catch((error: unknown) => (failed = error, stop.abort())), waitMs);
  return server.ask(what, stop.signal).catch((error: unknown) => {
    throw failed ?? error;
  });
}

const post = (url: string, body: object, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(`${url}done`, { method: 'POST', headers: { origin: new URL(url).origin, ...headers }, body: JSON.stringify(body) });

test('브라우저가 돌려준 값을 받고 나면 주소가 닫힌다', async () => {
  const handle = newPhoneHandle();
  let used = '';
  const answer = await ask(LOGIN, async (url) => {
    used = url;
    expect(await (await fetch(url)).text()).toContain('핸드폰 승인');
    expect(await (await fetch(`${url}options`)).json()).toMatchObject({ kind: 'login', rpId: 'localhost', name: '우리회사', handle: '' });
    expect((await post(url, { handle: b64(handle), prf: null, authData: authData(5) })).status).toBe(204);
  });
  expect(answer).toEqual({ handle, prf: null });
  await expect(fetch(used)).rejects.toThrow();
});

test('등록할 때는 이쪽에서 만든 비밀만 쓴다', async () => {
  const handle = newPhoneHandle();
  const answer = await ask({ kind: 'register', handle, name: '우리회사 · 김서연' }, async (url) => {
    await post(url, { handle: b64(newPhoneHandle()), prf: null, authData: authData(5) });
  });
  expect(answer.handle).toEqual(handle);
});

/** 다른 이름으로 부른 것처럼 Host 를 바꿔 보낸다. */
const asHost = (url: string, host: string): Promise<number> =>
  new Promise((done, fail) => {
    request(url, { headers: { host } }, (response) => done(response.resume().statusCode ?? 0)).on('error', fail).end();
  });

test('다른 사이트·다른 주소·본인 확인이 없는 답은 받지 않는다', async () => {
  const good = { handle: b64(newPhoneHandle()), prf: null, authData: authData(5) };
  await ask(LOGIN, async (url) => {
    const { origin, port } = new URL(url);
    expect((await post(url, good, { origin: 'http://evil.example' })).status).toBe(403);
    expect(await asHost(url, `evil.example:${port}`)).toBe(403);
    expect((await fetch(`${origin}/phone/`)).status).toBe(404);
    expect((await fetch(`${url}..%2Fsecret.js`)).status).toBe(404);
    expect((await fetch(`${url}../secret.js`)).status).toBe(404);
    expect((await post(url, { ...good, authData: authData(1) })).status).toBe(400);
    expect((await post(url, { handle: 'x'.repeat(20_000) }).catch(() => ({ status: 0 }))).status).not.toBe(204);
    await post(url, good);
  });
});

test('취소하거나 시간이 지나면 까닭과 함께 멈춘다', async () => {
  const stop = new AbortController();
  await expect(ask(LOGIN, async () => stop.abort(), undefined, stop)).rejects.toThrow('취소했습니다');
  await expect(ask(LOGIN, async () => undefined, 30)).rejects.toThrow('승인하지 않아');
});
