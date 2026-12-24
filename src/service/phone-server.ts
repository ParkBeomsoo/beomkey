/**
 * 핸드폰 승인 화면을 이 컴퓨터 안에서만 잠깐 연다.
 *
 * 핸드폰 패스키는 브라우저만 부를 수 있어서, 승인할 때마다 빈 포트에 서버를 하나 열고 브라우저로 그 주소를 띄운다.
 * 주소에는 매번 다른 이름표가 들어가고, 승인 한 번을 받거나 3분이 지나면 닫힌다.
 * 핸드폰이 돌려준 비밀 자체가 열쇠라서, 서명은 따로 확인하지 않고 본인 확인(지문·얼굴)을 했는지만 본다.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { hash, random } from '../core/crypto.ts';
import { b64, fromB64, fromUtf8 } from '../core/encoding.ts';
import { BeomkeyError, type ErrorCode } from '../core/errors.ts';
import { PHONE_WAIT_MS } from '../core/settings.ts';
import { PAGE_HEADERS, readPage } from './pages.ts';
import type { PhoneAnswer, PhoneAsk, PhonePort } from './ports.ts';

const HOST = 'localhost';
const BODY_LIMIT = 16 * 1024;

/** 핸드폰이 새로 계산해 주는 값(PRF)을 얻을 때 넣는 글. 늘 같아야 같은 값이 나온다. */
const PRF_INPUT = b64(hash(32, 'beomkey/phone-prf'));

/** 브라우저 화면에 보내는 부탁. 화면(phone.ts)이 이대로 핸드폰을 부른다. */
export interface PhoneOptions {
  kind: PhoneAsk['kind'];
  rpId: string;
  challenge: string;
  prf: string;
  /** 새로 등록할 때만 */
  handle: string;
  /** 등록할 때는 핸드폰에 보일 이름, 열 때는 파일 이름 */
  name: string;
}

export const phoneOptions = (ask: PhoneAsk): PhoneOptions => ({
  kind: ask.kind,
  rpId: HOST,
  challenge: b64(random(32)),
  prf: PRF_INPUT,
  handle: ask.kind === 'register' ? b64(ask.handle) : '',
  name: ask.name,
});

/** 브라우저가 돌려준 답을 확인한다. 본인 확인 표시가 없으면 받지 않는다. */
export function readPhoneAnswer(ask: PhoneAsk, text: string): PhoneAnswer | null {
  let answer: { handle?: unknown; prf?: unknown; authData?: unknown };
  try {
    answer = JSON.parse(text) as typeof answer;
  } catch {
    return null;
  }
  const { handle, prf, authData } = answer;
  if (typeof authData !== 'string' || typeof handle !== 'string') return null;
  const flags = fromB64(authData)[32] ?? 0;
  const [present, verified] = [flags & 1, flags & 4];
  if (!present || !verified) return null;
  return { handle: ask.kind === 'register' ? ask.handle : fromB64(handle), prf: typeof prf === 'string' ? fromB64(prf) : null };
}

async function readBody(request: IncomingMessage): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > BODY_LIMIT) throw new Error('너무 긴 답입니다');
    parts.push(part);
  }
  return fromUtf8(new Uint8Array(Buffer.concat(parts)));
}

const listen = (server: Server, port: number, host: string): Promise<number> =>
  new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, () => {
      server.off('error', fail);
      const address = server.address();
      done(typeof address === 'object' && address ? address.port : port);
    });
  });

export class PhoneServer implements PhonePort {
  private readonly pages: string;
  private readonly openBrowser: (url: string) => Promise<void>;
  private readonly waitMs: number;

  /** pages: 빌드한 화면 파일이 있는 폴더 (그 안의 phone/index.html 을 연다) */
  constructor(pages: string, openBrowser: (url: string) => Promise<void>, waitMs = PHONE_WAIT_MS) {
    this.pages = pages;
    this.openBrowser = openBrowser;
    this.waitMs = waitMs;
  }

  async ask(ask: PhoneAsk, signal: AbortSignal): Promise<PhoneAnswer> {
    if (signal.aborted) throw new BeomkeyError('phoneCancelled');
    const base = `/${b64(random(18))}`;
    let finish: (result: PhoneAnswer | ErrorCode) => void = () => undefined;
    const finished = new Promise<PhoneAnswer | ErrorCode>((done) => {
      finish = done;
    });
    const options = JSON.stringify(phoneOptions(ask));
    let port = 0;

    const answer = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
      const reply = (status: number, type = 'text/plain; charset=utf-8', body: string | Uint8Array = ''): void => {
        response.writeHead(status, { ...PAGE_HEADERS, 'Content-Type': type }).end(body);
      };
      // 다른 이름으로 이 컴퓨터를 가리키게 한 사이트가 이 주소를 부르지 못하게 한다.
      if (request.headers.host !== `${HOST}:${port}`) return reply(403);
      const path = (request.url ?? '').split('?')[0] ?? '';
      if (!path.startsWith(`${base}/`)) return reply(404);
      const rest = path.slice(base.length + 1);
      if (request.method === 'POST') {
        if (request.headers.origin !== `http://${HOST}:${port}`) return reply(403);
        if (rest !== 'phone/done') return reply(404);
        const result = readPhoneAnswer(ask, await readBody(request));
        if (!result) return reply(400);
        reply(204);
        response.once('finish', () => finish(result));
        return;
      }
      if (request.method !== 'GET') return reply(405);
      if (rest === 'phone/options') return reply(200, 'application/json; charset=utf-8', options);
      const page = await readPage(this.pages, 'phone', rest);
      return page ? reply(200, page.type, page.bytes) : reply(404);
    };
    const handle = (request: IncomingMessage, response: ServerResponse): void => {
      answer(request, response).catch(() => response.destroy());
    };

    const servers = [createServer(handle), createServer(handle)] as const;
    const timer = setTimeout(() => finish('phoneTimeout'), this.waitMs);
    const cancel = (): void => finish('phoneCancelled');
    signal.addEventListener('abort', cancel);
    try {
      port = await listen(servers[0], 0, '127.0.0.1');
      // localhost 는 두 가지 주소로 열릴 수 있다. 같은 포트의 다른 쪽을 남이 차지하지 못하게 함께 연다.
      await listen(servers[1], port, '::1').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE') throw error;
      });
      await this.openBrowser(`http://${HOST}:${port}${base}/phone/`);
      const result = await finished;
      if (typeof result === 'string') throw new BeomkeyError(result);
      return result;
    } catch (error) {
      throw error instanceof BeomkeyError ? error : new BeomkeyError('phoneFailed');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      for (const server of servers) {
        server.close();
        server.closeIdleConnections();
      }
    }
  }
}
