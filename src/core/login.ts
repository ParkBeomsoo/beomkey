/**
 * 로그인 정보. 비밀번호와 핸드폰 안의 비밀을 합쳐 만든 열쇠로만 풀린다.
 * 둘 중 하나만으로는 맞았는지조차 알 수 없어, 새어 나간 파일로 비밀번호를 하나씩 넣어 볼 수 없다.
 */
import type { LoginRef } from './changes.ts';
import type { LoginSlot } from './container.ts';
import { hash, random, seal, stretch, unseal } from './crypto.ts';
import { b64, canonical, framed, fromB64, fromUtf8, utf8 } from './encoding.ts';
import { KDF, PASSWORD_MIN, PHONE_SECRET_BYTES, PHONE_SLOT_BYTES } from './settings.ts';

/** 핸드폰이 승인하고 돌려준 것 */
export interface PhoneKey {
  slot: string;
  secret: Uint8Array;
  /** 핸드폰이 새로 계산해 주는 값 (되는 기기에서만) */
  prf: Uint8Array | null;
}

/** 핸드폰의 패스키 안에 넣을 64바이트 */
export const newPhoneHandle = (): Uint8Array => random(PHONE_SLOT_BYTES + PHONE_SECRET_BYTES);

export function readPhoneHandle(handle: Uint8Array, prf: Uint8Array | null): PhoneKey | null {
  if (handle.length !== PHONE_SLOT_BYTES + PHONE_SECRET_BYTES) return null;
  return { slot: b64(handle.subarray(0, PHONE_SLOT_BYTES)), secret: handle.slice(PHONE_SLOT_BYTES), prf };
}

export interface LoginContent {
  member: string;
  /** 그 사람의 열쇠 한 벌이 모두 나오는 씨앗 */
  seed: Uint8Array;
}

const binding = (vaultId: string, login: Omit<LoginSlot, 'box' | 'held'>): Uint8Array =>
  framed('beomkey/login', vaultId, login.slot, login.salt, String(login.passes), String(login.memoryBytes), login.prf ? 'prf' : '');

function lockKey(vaultId: string, login: Omit<LoginSlot, 'box' | 'held'>, password: string, phone: PhoneKey): Uint8Array {
  const slow = stretch(password, fromB64(login.salt), login);
  // 핸드폰이 PRF(기기 밖으로 안 나오는 값)를 주면 그것만 쓴다. 패스키의 사용자 번호 칸에 든 48바이트는
  // 클라우드로 동기화될 수 있어서 열쇠에 넣지 않는다 — 그 값이 새어도 PRF 없이는 열리지 않는다.
  // PRF 를 지원하지 않는 기기에서만 48바이트를 쓴다(그 경우의 한계는 security.md 에 적었다).
  const held = login.prf && phone.prf ? phone.prf : phone.secret;
  return hash(32, 'beomkey/login-key', binding(vaultId, login), slow, held);
}

export function createLogin(vaultId: string, password: string, phone: PhoneKey, content: LoginContent): LoginSlot {
  const open = { slot: phone.slot, salt: b64(random(16)), passes: KDF.passes, memoryBytes: KDF.memoryBytes, prf: phone.prf !== null };
  const plain = utf8(JSON.stringify({ member: content.member, seed: b64(content.seed) }));
  return { ...open, box: b64(seal(lockKey(vaultId, open, password, phone), plain, binding(vaultId, open))) };
}

/** 비밀번호나 핸드폰이 다르면 null — 어느 쪽이 틀렸는지는 알 수 없다. */
export function openLogin(vaultId: string, login: LoginSlot, password: string, phone: PhoneKey): LoginContent | null {
  // 계산을 약하게, 또는 컴퓨터가 멈출 만큼 크게 바꿔치기한 로그인 정보는 쓰지 않는다.
  if (login.passes < KDF.passes || login.memoryBytes < KDF.memoryBytes) return null;
  if (login.passes > KDF.passes * 8 || login.memoryBytes > KDF.memoryBytes * 8) return null;
  const plain = unseal(lockKey(vaultId, login, password, phone), fromB64(login.box), binding(vaultId, login));
  if (!plain) return null;
  const { member, seed } = JSON.parse(fromUtf8(plain)) as { member: string; seed: string };
  return { member, seed: fromB64(seed) };
}

/** 서명된 기록에 남기는 지문. 정지 표시는 빼고 계산한다. */
export function loginHash({ slot, salt, passes, memoryBytes, prf, box }: LoginSlot): string {
  return b64(hash(16, 'beomkey/login-hash', canonical({ slot, salt, passes, memoryBytes, prf, box })));
}

export const loginRef = (login: LoginSlot): LoginRef => ({ slot: login.slot, hash: loginHash(login) });

export const isLongEnough = (password: string): boolean => [...password.normalize('NFC')].length >= PASSWORD_MIN;
