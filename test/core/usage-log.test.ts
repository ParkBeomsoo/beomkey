import { expect, test } from 'vitest';
import { addItem } from '../../src/core/items.ts';
import { ALL_TEAM } from '../../src/core/changes.ts';
import { encodeFile } from '../../src/core/container.ts';
import { addUsage, buildLog, readUsage } from '../../src/core/usage-log.ts';
import { Clock, fields, newVault, openAs, saved, seat } from '../kit.ts';

test('누가 언제 무엇을 봤는지 관리자만 읽는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const member = seat(vault, '박도윤');
  const id = addItem(vault, fields('와이파이'), ALL_TEAM);
  const theirs = openAs(vault, member, clock);
  clock.pass(1000);
  addUsage(theirs, [{ t: clock.now(), a: 'copy', i: id }]);
  expect(() => readUsage(theirs)).toThrow('관리자만');
  vault.absorb(saved(theirs));
  expect(buildLog(vault)[0]).toMatchObject({ who: '박도윤', kind: '열람', target: '와이파이', text: '비밀번호를 복사했습니다', at: clock.now() });
});

test('다른 사람이 꾸며 넣은 열람 기록은 버린다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  addUsage(vault, [{ t: clock.now(), a: 'export', n: '3' }]);
  vault.setUsage(vault.usage().map((chunk) => ({ ...chunk, s: 'x' })));
  expect(readUsage(vault)).toEqual([]);
});

test('사본을 여러 번 합쳐도 같은 기록은 한 번만 세고, 조각이 늘지 않는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const other = openAs(vault, vault.me.identity, clock);
  for (let i = 0; i < 5; i += 1) {
    clock.pass(1000);
    addUsage(vault, [{ t: clock.now(), a: 'show' }]);
    other.absorb(saved(vault));
    vault.absorb(saved(other));
  }
  expect(readUsage(vault)).toHaveLength(5);
  expect(vault.usage()).toHaveLength(1);
});

test('하루 40번씩 한 달을 써도 한 사람의 기록은 작다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const before = encodeFile(vault.toFile()).length;
  const entries = Array.from({ length: 40 * 22 }, (_, index) => ({ t: clock.now() + index * 700_000, a: 'copy' as const, i: `item-number-${index % 30}` }));
  addUsage(vault, entries);
  expect(encodeFile(vault.toFile()).length - before).toBeLessThan(24_000);
});
