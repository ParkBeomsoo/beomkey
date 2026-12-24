/** 브라우저에서 핸드폰 패스키를 부르는 화면. 받은 값은 이 컴퓨터의 beomkey 에만 돌려준다. */
import type { PhoneOptions } from '../service/phone-server.ts';

const at = location.pathname.replace(/\/$/, '');

const find = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`화면에 ${id} 가 없습니다`);
  return element;
};

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(plain, (letter) => letter.charCodeAt(0));
}

const toText = (bytes: BufferSource): string => {
  const view = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...view)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};

interface Answer {
  handle: string;
  prf: string | null;
  authData: string;
}

/** hybrid: 이 컴퓨터에 저장된 것 대신 핸드폰(QR)을 먼저 보여 달라는 표시 */
const FROM_PHONE = { hints: ['hybrid'], timeout: 180_000 };

function prfOf(credential: PublicKeyCredential): string | null {
  const value = credential.getClientExtensionResults().prf?.results?.first;
  return value ? toText(value) : null;
}

async function register(options: PhoneOptions): Promise<Answer> {
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...FROM_PHONE,
      challenge: toBytes(options.challenge),
      rp: { id: options.rpId, name: 'beomkey' },
      user: { id: toBytes(options.handle), name: options.name, displayName: options.name },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'cross-platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      extensions: { prf: { eval: { first: toBytes(options.prf) } } },
    },
  })) as PublicKeyCredential;
  const response = credential.response as AuthenticatorAttestationResponse;
  return { handle: options.handle, prf: prfOf(credential), authData: toText(response.getAuthenticatorData()) };
}

/** 어느 패스키인지 미리 알리지 않는다. 핸드폰에서 고른 것이 안에 담긴 비밀을 돌려준다. */
async function open(options: PhoneOptions): Promise<Answer> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      ...FROM_PHONE,
      challenge: toBytes(options.challenge),
      rpId: options.rpId,
      userVerification: 'required',
      extensions: { prf: { eval: { first: toBytes(options.prf) } } },
    },
  })) as PublicKeyCredential;
  const response = credential.response as AuthenticatorAssertionResponse;
  return { handle: response.userHandle ? toText(response.userHandle) : '', prf: prfOf(credential), authData: toText(response.authenticatorData) };
}

const TROUBLE = '승인하지 못했습니다. 핸드폰의 블루투스가 켜져 있는지 확인하고 다시 눌러 주세요.';
const CLOSED = '기다리는 시간이 지났거나 이미 끝난 요청입니다. 이 창을 닫고 beomkey에서 다시 시작해 주세요.';
const NO_PASSKEY = '이 브라우저는 패스키를 쓸 수 없습니다. 크롬이나 엣지, 사파리로 열어 주세요.';
const DONE_TITLE = '승인되었습니다';
const DONE_TEXT = 'beomkey로 돌아가세요. 이 창은 닫아도 됩니다. 핸드폰에 연결 중이라고 남아 있어도 닫으면 됩니다.';

/**
 * 글꼴은 글자 조각별로 나뉘어 있고 브라우저는 화면에 나온 글자의 조각만 받는다.
 * 승인이 끝나거나 시간이 지나면 이 화면을 내주던 곳이 닫혀 더 받을 수 없으므로,
 * 나중에 보일 글자의 조각을 처음에 받아 둔다. 못 받아도 승인은 그대로 된다.
 */
const styled = new Promise<void>((resolve) => {
  // 글꼴 목록은 스타일이 다 온 뒤에야 알 수 있다.
  if (document.readyState === 'complete') resolve();
  else addEventListener('load', () => resolve(), { once: true });
});

const loadFonts = (): Promise<unknown> =>
  Promise.race([
    styled.then(() => Promise.all([document.fonts.load("700 1em 'Noto Sans KR'", DONE_TITLE), document.fonts.load("400 1em 'Noto Sans KR'", DONE_TEXT + TROUBLE + CLOSED + NO_PASSKEY)])),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]).catch(() => undefined);

const button = find('approve') as HTMLButtonElement;
const problem = find('problem');

function say(text: string): void {
  problem.textContent = text;
  problem.hidden = text === '';
}

function finish(): void {
  find('ask').hidden = true;
  find('title').textContent = DONE_TITLE;
  const done = find('done');
  done.textContent = DONE_TEXT;
  done.hidden = false;
}

async function start(): Promise<void> {
  void loadFonts();
  const options = (await (await fetch(`${at}/options`)).json()) as PhoneOptions;
  if (options.kind === 'register') {
    find('title').textContent = '핸드폰 등록하기';
    find('last').textContent = '핸드폰에 패스키를 저장합니다. 앞으로 이 핸드폰으로 파일을 엽니다.';
    button.textContent = '핸드폰 등록';
  } else if (options.name) {
    find('last').textContent = `핸드폰에서 지문이나 얼굴로 승인합니다. 계정이 여러 개 나오면 '${options.name}'로 시작하는 것을 고르세요.`;
  }
  button.onclick = async () => {
    say('');
    button.disabled = true;
    let answer: Answer;
    try {
      answer = await (options.kind === 'register' ? register(options) : open(options));
    } catch {
      say(window.PublicKeyCredential ? TROUBLE : NO_PASSKEY);
      button.disabled = false;
      return;
    }
    try {
      // 값을 돌려주면 이 화면을 내주던 곳이 닫힌다. 그 전에 글꼴을 다 받는다.
      await loadFonts();
      const reply = await fetch(`${at}/done`, { method: 'POST', body: JSON.stringify(answer) });
      if (!reply.ok) throw new Error(String(reply.status));
      finish();
    } catch {
      say(CLOSED);
    }
  };
}

start().catch(() => {
  button.disabled = true;
  say(CLOSED);
});
