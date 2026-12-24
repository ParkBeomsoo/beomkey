/** PRF 로그인은 클라우드로 동기화되는 48바이트(secret)에 열쇠가 기대지 않는지. */
import { expect, test } from 'vitest';
import { random } from '../../src/core/crypto.ts';
import { b64 } from '../../src/core/encoding.ts';
import { createLogin, openLogin, type PhoneKey } from '../../src/core/login.ts';

const VAULT = 'vault-테스트-0001';
const PW = '충분히-긴-비밀번호';

const phone = (over: Partial<PhoneKey> = {}): PhoneKey => ({ slot: b64(random(16)), secret: random(48), prf: null, ...over });

test('PRF 로그인은 저장 비밀이 달라도 PRF만 같으면 열린다', () => {
  const prf = random(32);
  const slot = b64(random(16));
  const atRegister = phone({ slot, secret: random(48), prf });
  const login = createLogin(VAULT, PW, atRegister, { member: 'm1', seed: random(32) });

  // 승인할 때 핸드폰이 돌려준 사용자 번호(secret)가 달라도, PRF 가 같으면 열려야 한다.
  const atLogin = phone({ slot, secret: random(48), prf });
  const opened = openLogin(VAULT, login, PW, atLogin);
  expect(opened?.member).toBe('m1');
});

test('PRF 로그인은 PRF 가 없으면 열리지 않는다(다운그레이드 금지)', () => {
  const prf = random(32);
  const slot = b64(random(16));
  const login = createLogin(VAULT, PW, phone({ slot, prf }), { member: 'm1', seed: random(32) });

  // 같은 secret 을 그대로 줘도 PRF 가 빠지면 못 연다.
  const withoutPrf = phone({ slot, prf: null });
  expect(openLogin(VAULT, login, PW, withoutPrf)).toBeNull();
});

test('PRF 가 없는 기기는 기존대로 저장 비밀로 연다', () => {
  const p = phone(); // prf: null
  const login = createLogin(VAULT, PW, p, { member: 'm1', seed: random(32) });
  expect(openLogin(VAULT, login, PW, p)?.member).toBe('m1');
  // 비밀번호가 틀리면 못 연다.
  expect(openLogin(VAULT, login, '틀린-비밀번호', p)?.member ?? null).toBe(null);
});
