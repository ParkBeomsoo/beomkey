import { expect, test } from 'vitest';
import { newKey } from '../../src/core/crypto.ts';
import { createLogin, isLongEnough, loginHash, newPhoneHandle, openLogin, readPhoneHandle } from '../../src/core/login.ts';
import { newPhone } from '../kit.ts';

const content = { member: 'me', seed: newKey() };

test('비밀번호와 핸드폰이 둘 다 맞아야 열린다', () => {
  const phone = newPhone();
  const login = createLogin('vault', 'office-pass-2026', phone, content);
  expect(openLogin('vault', login, 'office-pass-2026', phone)).toEqual(content);
  expect(openLogin('vault', login, 'office-pass-2027', phone)).toBeNull();
  expect(openLogin('vault', login, 'office-pass-2026', { ...newPhone(), slot: phone.slot })).toBeNull();
  expect(openLogin('other-vault', login, 'office-pass-2026', phone)).toBeNull();
});

test('핸드폰이 새로 계산해 준 값이 있으면 그 값까지 맞아야 한다', () => {
  const phone = readPhoneHandle(newPhoneHandle(), newKey());
  if (!phone) throw new Error('핸드폰을 읽지 못했습니다');
  const login = createLogin('vault', 'office-pass-2026', phone, content);
  expect(login.prf).toBe(true);
  expect(openLogin('vault', login, 'office-pass-2026', phone)).toEqual(content);
  expect(openLogin('vault', login, 'office-pass-2026', { ...phone, prf: null })).toBeNull();
});

test('계산을 약하게 바꿔치기한 로그인 정보는 쓰지 않는다', () => {
  const phone = newPhone();
  const login = createLogin('vault', 'office-pass-2026', phone, content);
  expect(openLogin('vault', { ...login, passes: 1 }, 'office-pass-2026', phone)).toBeNull();
});

test('정지 표시는 지문을 바꾸지 않고, 길이가 다른 핸드폰 값은 읽지 않는다', () => {
  const login = createLogin('vault', 'office-pass-2026', newPhone(), content);
  expect(loginHash({ ...login, held: true })).toBe(loginHash(login));
  expect(readPhoneHandle(new Uint8Array(63), null)).toBeNull();
});

test('비밀번호는 글자 수로 8자 이상이어야 한다', () => {
  expect(isLongEnough('1234567')).toBe(false);
  expect(isLongEnough('12345678')).toBe(true);
  expect(isLongEnough('가나다라마바사')).toBe(false);
});
