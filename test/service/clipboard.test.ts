import { expect, test } from 'vitest';
import { ClipboardGuard } from '../../src/service/clipboard.ts';
import { Clock, newDesk } from '../kit.ts';

function guard() {
  const clock = new Clock();
  const desk = newDesk('shared', 'own', clock);
  return { clock, desk, guard: new ClipboardGuard(desk.ports.clipboard, clock.now) };
}

test('정한 시간이 되면 지운다', async () => {
  const { clock, desk, guard: clip } = guard();
  await clip.copy('secret', 30);
  clock.pass(29_999);
  await clip.tick();
  expect(desk.clipboard.text).toBe('secret');
  clock.pass(1);
  await clip.tick();
  expect(desk.clipboard.text).toBe('');
});

test('그 사이 다른 것을 복사했으면 건드리지 않는다', async () => {
  const { clock, desk, guard: clip } = guard();
  await clip.copy('secret', 30);
  desk.clipboard.text = '다른 글';
  clock.pass(30_000);
  await clip.tick();
  expect(desk.clipboard.text).toBe('다른 글');
});

test('프로그램을 끌 때는 바로 지운다', async () => {
  const { desk, guard: clip } = guard();
  await clip.copy('secret', 30);
  await clip.clear();
  expect(desk.clipboard.text).toBe('');
});
