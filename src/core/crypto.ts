/**
 * 암호 처리. 계산은 모두 공개 라이브러리(libsodium)가 하고, 여기서는 쓰임새마다 이름표를 붙여 부르기만 한다.
 *  - 내용 암호화: XChaCha20-Poly1305
 *  - 열쇠 나누기: X-Wing (X25519 + ML-KEM-768)
 *  - 서명: Ed25519
 *  - 비밀번호 계산: Argon2id, 해시: BLAKE2b
 */
import sodium from 'libsodium-wrappers-sumo';
import { b64, concat, framed, fromB64, readCode, toCode, utf8 } from './encoding.ts';
import { CONFIRM_NUMBER_LENGTH, KDF } from './settings.ts';

await sodium.ready;

const KEY_BYTES = 32;
const NONCE_BYTES = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;

/** 한 사람(또는 팀·조직)의 열쇠 한 벌. 32바이트 씨앗 하나에서 모두 나온다. */
export interface Identity {
  seed: Uint8Array;
  kemPk: string;
  signPk: string;
  kemSk: Uint8Array;
  signSk: Uint8Array;
}

export const random = (bytes: number): Uint8Array => sodium.randombytes_buf(bytes);
export const newKey = (): Uint8Array => random(KEY_BYTES);
export const newId = (): string => b64(random(12));

/** 0 이상 limit 미만의 고른 무작위 정수 */
export const randomBelow = (limit: number): number => sodium.randombytes_uniform(limit);

export const hash = (bytes: number, purpose: string, ...parts: (Uint8Array | string)[]): Uint8Array =>
  sodium.crypto_generichash(bytes, framed(purpose, ...parts), null);

export const checksum = (bytes: Uint8Array): Uint8Array => sodium.crypto_generichash(32, bytes, null);

export const equal = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && sodium.memcmp(a, b);

export const wipe = (bytes: Uint8Array): void => sodium.memzero(bytes);

/** 앞에 새 번호(nonce)를 붙여 잠근다. */
export function seal(key: Uint8Array, plain: Uint8Array, bound: Uint8Array): Uint8Array {
  const nonce = random(NONCE_BYTES);
  return concat(nonce, sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, bound, null, nonce, key));
}

/** 열쇠가 다르거나 한 글자라도 바뀌었으면 null */
export function unseal(key: Uint8Array, box: Uint8Array, bound: Uint8Array): Uint8Array | null {
  if (box.length <= NONCE_BYTES) return null;
  try {
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, box.subarray(NONCE_BYTES), bound, box.subarray(0, NONCE_BYTES), key);
  } catch {
    return null;
  }
}

export function identityFrom(seed: Uint8Array): Identity {
  const kem = sodium.crypto_kem_xwing_seed_keypair(hash(sodium.crypto_kem_xwing_SEEDBYTES, 'beomkey/kem-seed', seed));
  const sign = sodium.crypto_sign_seed_keypair(hash(32, 'beomkey/sign-seed', seed));
  return { seed, kemPk: b64(kem.publicKey), signPk: b64(sign.publicKey), kemSk: kem.privateKey, signSk: sign.privateKey };
}

export const newIdentity = (): Identity => identityFrom(newKey());

/** 열쇠의 이름표. 서명된 기록에 이 이름표가 남아, 바꿔치기한 열쇠를 알아본다. */
export const keyId = (key: Uint8Array): string => b64(hash(16, 'beomkey/key-id', key));

/** 받는 쪽의 이름표 */
export const kemTag = (kemPk: string): string => b64(hash(12, 'beomkey/recipient', fromB64(kemPk)));

const sharedKey = (secret: Uint8Array, purpose: string): Uint8Array => hash(KEY_BYTES, 'beomkey/shared', secret, purpose);

/** 받는 사람만 열 수 있게 잠근다. purpose 가 다르면 열리지 않는다. */
export function sealTo(kemPk: string, plain: Uint8Array, purpose: string): string {
  const kem = sodium.crypto_kem_xwing_enc(fromB64(kemPk));
  return b64(concat(kem.ciphertext, seal(sharedKey(kem.sharedSecret, purpose), plain, utf8(purpose))));
}

export function unsealWith(kemSk: Uint8Array, box: string, purpose: string): Uint8Array | null {
  const bytes = fromB64(box);
  const size = sodium.crypto_kem_xwing_CIPHERTEXTBYTES;
  if (bytes.length <= size) return null;
  try {
    const secret = sodium.crypto_kem_xwing_dec(bytes.subarray(0, size), kemSk);
    return unseal(sharedKey(secret, purpose), bytes.subarray(size), utf8(purpose));
  } catch {
    return null;
  }
}

/** 열쇠 하나를 받는 사람 앞으로 감싼다. */
export const wrapKey = (kemPk: string, key: Uint8Array): string => sealTo(kemPk, key, `key:${keyId(key)}`);

/** 풀린 열쇠가 기대한 이름표와 다르면 버린다. */
export function unwrapKey(kemSk: Uint8Array, box: string, id: string): Uint8Array | null {
  const key = unsealWith(kemSk, box, `key:${id}`);
  return key && keyId(key) === id ? key : null;
}

export const sign = (message: Uint8Array, signSk: Uint8Array): string => b64(sodium.crypto_sign_detached(message, signSk));

export function verify(message: Uint8Array, signature: string, signPk: string): boolean {
  try {
    return sodium.crypto_sign_verify_detached(fromB64(signature), message, fromB64(signPk));
  } catch {
    return false;
  }
}

export interface KdfCost {
  passes: number;
  memoryBytes: number;
}

/** 비밀번호를 일부러 느리게 계산해 열쇠로 바꾼다. */
export function stretch(secret: string, salt: Uint8Array, cost: KdfCost = KDF): Uint8Array {
  return sodium.crypto_pwhash(
    KEY_BYTES,
    utf8(secret.normalize('NFC')),
    salt,
    cost.passes,
    cost.memoryBytes,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  );
}

export const newCode = (length: number): string => toCode(random(Math.ceil((length * 5) / 8)), length);

/** 초대 키·다시 등록 키·복구 키는 그 자체가 임시 열쇠 한 벌이 된다. */
export function identityFromCode(code: string, length: number, vaultId: string): Identity | null {
  const clean = readCode(code, length);
  if (!clean) return null;
  return identityFrom(stretch(clean, hash(sodium.crypto_pwhash_SALTBYTES, 'beomkey/code-salt', vaultId)));
}

/** 가입을 신청한 사람과 관리자가 서로 맞춰 보는 번호. 느린 계산이라 같은 번호를 일부러 만들어 내기 어렵다. */
export function confirmNumber(vaultId: string, ...publicKeys: string[]): string {
  const salt = hash(sodium.crypto_pwhash_SALTBYTES, 'beomkey/confirm-salt', vaultId);
  const bytes = stretch(b64(hash(32, 'beomkey/confirm', ...publicKeys)), salt);
  let digits = '';
  for (const byte of bytes) if (byte < 250 && digits.length < CONFIRM_NUMBER_LENGTH) digits += String(byte % 10);
  return (digits.padEnd(CONFIRM_NUMBER_LENGTH, '0').match(/.{4}/g) ?? []).join(' ');
}

export const CRYPTO_LIBRARY = `libsodium ${sodium.SODIUM_VERSION_STRING}`;
