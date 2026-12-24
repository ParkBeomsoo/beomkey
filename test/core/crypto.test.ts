import { expect, test } from 'vitest';
import { confirmNumber, identityFrom, identityFromCode, keyId, newCode, newIdentity, newKey, seal, sealTo, sign, unseal, unsealWith, unwrapKey, verify, wrapKey } from '../../src/core/crypto.ts';
import { fromUtf8, readCode, utf8 } from '../../src/core/encoding.ts';

const bound = utf8('자리');

test('잠근 내용은 같은 열쇠와 같은 자리에서만 풀린다', () => {
  const key = newKey();
  const box = seal(key, utf8('비밀'), bound);
  expect(fromUtf8(unseal(key, box, bound) ?? new Uint8Array())).toBe('비밀');
  expect(unseal(newKey(), box, bound)).toBeNull();
  expect(unseal(key, box, utf8('다른 자리'))).toBeNull();
  box[box.length - 1] = (box.at(-1) ?? 0) ^ 1;
  expect(unseal(key, box, bound)).toBeNull();
});

test('받는 사람 앞으로 감싼 열쇠는 그 사람만, 이름표가 맞을 때만 푼다', () => {
  const [mine, other] = [newIdentity(), newIdentity()];
  const key = newKey();
  const box = wrapKey(mine.kemPk, key);
  expect(unwrapKey(mine.kemSk, box, keyId(key))).toEqual(key);
  expect(unwrapKey(other.kemSk, box, keyId(key))).toBeNull();
  expect(unwrapKey(mine.kemSk, box, keyId(newKey()))).toBeNull();
  expect(unsealWith(mine.kemSk, sealTo(mine.kemPk, utf8('글'), '신청'), '다른 쓰임')).toBeNull();
});

test('서명은 쓴 사람과 글이 모두 같아야 맞다', () => {
  const [mine, other] = [newIdentity(), newIdentity()];
  const signature = sign(utf8('글'), mine.signSk);
  expect(verify(utf8('글'), signature, mine.signPk)).toBe(true);
  expect(verify(utf8('고친 글'), signature, mine.signPk)).toBe(false);
  expect(verify(utf8('글'), signature, other.signPk)).toBe(false);
  expect(verify(utf8('글'), '', mine.signPk)).toBe(false);
});

test('씨앗이 같으면 열쇠 한 벌도 같다', () => {
  const seed = newKey();
  expect(identityFrom(seed)).toEqual(identityFrom(seed));
});

test('사람이 옮겨 적는 키는 띄어쓰기·소문자·헷갈리는 글자를 바로잡아 읽는다', () => {
  const code = newCode(16);
  expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  expect(readCode(` ${code.toLowerCase().replaceAll('-', ' ')} `, 16)).toBe(code.replaceAll('-', ''));
  expect(readCode('OIL0-0000-0000-0000', 16)).toBe('0110000000000000');
  expect(readCode(code.slice(1), 16)).toBeNull();
  expect(readCode('UUUU-UUUU-UUUU-UUUU', 16)).toBeNull();
});

test('같은 키라도 파일이 다르면 다른 열쇠가 된다', () => {
  const code = newCode(16);
  const one = identityFromCode(code, 16, 'vault-a');
  expect(identityFromCode(code.toLowerCase(), 16, 'vault-a')?.kemPk).toBe(one?.kemPk);
  expect(identityFromCode(code, 16, 'vault-b')?.kemPk).not.toBe(one?.kemPk);
});

test('확인 번호는 열쇠나 이름이 하나라도 다르면 달라진다', () => {
  const number = confirmNumber('vault', 'org', 'kem', 'sign', '오지훈');
  expect(number).toMatch(/^\d{4} \d{4} \d{4}$/);
  expect(confirmNumber('vault', 'org', 'kem', 'sign', '오지훈')).toBe(number);
  expect(confirmNumber('vault', 'org', 'kem', 'sign', '오지혼')).not.toBe(number);
});
