import { expect, test } from 'vitest';
import { isWeak, runCheck } from '../../src/core/check.ts';
import { addItem } from '../../src/core/items.ts';
import { Clock, fields, newVault } from '../kit.ts';

test('약한 것, 똑같이 쓴 것, 바꾼 지 오래된 순서를 찾는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  for (const [name, password] of [
    ['와이파이', 'welcome1'],
    ['인스타그램', 'uV4!kd9Zq-2mX'],
    ['택배사', 'uV4!kd9Zq-2mX'],
  ] as const) {
    addItem(vault, fields(name, password), null);
    clock.pass(1000);
  }
  const { rotate, weak, reused, old } = runCheck(vault);
  expect(rotate).toEqual([]);
  expect(weak.map(({ content }) => content.name)).toEqual(['와이파이']);
  expect(reused.map((group) => group.map(({ content }) => content.name))).toEqual([['인스타그램', '택배사']]);
  expect(old.map(({ content }) => content.name)).toEqual(['와이파이', '인스타그램', '택배사']);
});

test('서비스 이름으로 만든 비밀번호도 약하다', () => {
  expect(isWeak('Kc7!mO0-l1Vq9s')).toBe(false);
  expect(isWeak('beomcloud2026', ['beomcloud'])).toBe(true);
});
