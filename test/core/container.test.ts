import { expect, test } from 'vitest';
import { decodeFile, encodeFile } from '../../src/core/container.ts';
import { fromUtf8, utf8 } from '../../src/core/encoding.ts';
import { BeomkeyError, type ErrorCode } from '../../src/core/errors.ts';
import { addItem } from '../../src/core/items.ts';
import { Clock, fields, newVault, openAs, tryOpen } from '../kit.ts';
import { newIdentity } from '../../src/core/crypto.ts';

const clock = new Clock();

const failure = (bytes: Uint8Array): ErrorCode | null => {
  try {
    decodeFile(bytes);
    return null;
  } catch (error) {
    if (error instanceof BeomkeyError) return error.code;
    throw error;
  }
};

test('저장한 파일을 다시 열면 내용이 같다', () => {
  const vault = newVault(clock);
  addItem(vault, fields('회사 대표 메일'), null);
  const again = openAs(vault, vault.me.identity, clock);
  expect(again.fingerprint()).toBe(vault.fingerprint());
  expect(again.nameOf(again.me.id)).toBe('김서연');
});

test('파일에는 이름·아이디·비밀번호가 읽을 수 있는 글로 남지 않는다', () => {
  const vault = newVault(clock);
  addItem(vault, fields('회사 대표 메일', 'Kc7!mO0-l1Vq9s'), null);
  const text = Buffer.from(encodeFile(vault.toFile())).toString('utf8');
  for (const secret of ['회사 대표 메일', 'example.com', 'Kc7!mO0-l1Vq9s', '김서연', '우리회사']) expect(text).not.toContain(secret);
});

test('초대받지 않은 열쇠로는 열리지 않는다', () => {
  expect(tryOpen(newVault(clock), newIdentity(), clock)).toBeNull();
});

test('한 바이트라도 바뀌거나 잘린 파일, 다른 파일을 까닭과 함께 구분한다', () => {
  const bytes = encodeFile(newVault(clock).toFile());
  const flipped = bytes.slice();
  flipped[200] = (flipped[200] ?? 0) ^ 1;
  expect(failure(bytes)).toBeNull();
  expect(failure(flipped)).toBe('broken');
  expect(failure(bytes.slice(0, -10))).toBe('broken');
  expect(failure(new Uint8Array())).toBe('broken');
  expect(failure(utf8('그냥 글 파일입니다'))).toBe('notVault');
  expect(failure(utf8('beomkey9 나중 형식'))).toBe('newerFormat');
});

test('머리에 적힌 것은 이름표와 암호문뿐이다', () => {
  const { header } = decodeFile(encodeFile(newVault(clock).toFile()));
  expect(Object.keys(header).sort()).toEqual(['format', 'key', 'logins', 'org', 'requests', 'spent', 'vault', 'wraps']);
  expect(fromUtf8(utf8(JSON.stringify(header)))).not.toMatch(/[가-힣]/);
});
