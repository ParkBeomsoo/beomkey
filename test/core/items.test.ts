import { expect, test } from 'vitest';
import { person } from '../../src/core/changes.ts';
import { addItem, contentOf, editItem, eraseItem, pickVersion, readable, restoreItem, rivals, trashedItems, trashItem, visibleItems } from '../../src/core/items.ts';
import { setAccess } from '../../src/core/access.ts';
import type { Vault } from '../../src/core/vault.ts';
import { Clock, fields, newVault, openAs, saved, seat } from '../kit.ts';

const read = (vault: Vault, id: string) => readable(vault, id).content;

test('비밀번호를 비워 두고 고치면 그대로이고, 새로 넣으면 예전 것이 지난 비밀번호에 남는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const id = addItem(vault, fields('메일', 'first'), null);
  clock.pass(1000);
  editItem(vault, id, { ...fields('회사 메일', ''), memo: '메모' });
  expect(read(vault, id)).toMatchObject({ name: '회사 메일', password: 'first', memo: '메모', past: [] });
  clock.pass(1000);
  editItem(vault, id, fields('회사 메일', 'second'));
  expect(read(vault, id)).toMatchObject({ password: 'second', changedAt: clock.now(), past: [{ password: 'first', until: clock.now() }] });
});

test('이름이나 비밀번호가 비면 추가하지 않는다', () => {
  const vault = newVault(new Clock());
  expect(() => addItem(vault, fields(' ', 'x'), null)).toThrow('이름');
  expect(() => addItem(vault, fields('메일', ''), null)).toThrow('비밀번호');
});

test('권한이 없으면 관리자라도 목록에 보이지 않고 열 수 없다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const owner = openAs(vault, seat(vault, '이하은'), clock);
  const id = addItem(owner, fields('급여 시스템'), null);
  const admin = openAs(owner, vault.me.identity, clock);
  expect(visibleItems(admin)).toEqual([]);
  expect(() => readable(admin, id)).toThrow('볼 권한');
});

test('휴지통에 넣은 것은 관리하는 사람이 되살리거나 완전히 지운다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const other = seat(vault, '박도윤');
  const id = addItem(vault, fields('예전 팩스 계정'), null);
  setAccess(vault, id, { [person(other.id)]: 2 });
  trashItem(vault, id);
  expect(visibleItems(vault)).toEqual([]);
  expect(trashedItems(openAs(vault, other, clock))).toEqual([]);
  restoreItem(vault, id);
  expect(visibleItems(vault)).toHaveLength(1);
  trashItem(vault, id);
  eraseItem(vault, id);
  expect(trashedItems(vault)).toEqual([]);
  // 완전히 지우면 내용 조각도 파일에 남지 않는다. 남는 조각은 두 사람의 이름뿐이다.
  const file = openAs(saved(vault), vault.me.identity, clock) as unknown as { body: { blobs: object } };
  expect(Object.keys(file.body.blobs)).toHaveLength(2);
});

test('두 사람이 서로 다르게 고치면 둘 다 남고, 하나를 고르면 다른 비밀번호는 지난 비밀번호로 간다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const other = seat(vault, '박도윤');
  const id = addItem(vault, fields('메일', 'start'), null);
  setAccess(vault, id, { [person(other.id)]: 2 });
  const theirs = openAs(vault, other, clock);
  clock.pass(1000);
  editItem(vault, id, fields('메일', 'mine'));
  clock.pass(1000);
  editItem(theirs, id, fields('메일', 'theirs'));
  vault.absorb(saved(theirs));

  const item = vault.state.items.get(id);
  if (!item) throw new Error('항목이 없습니다');
  const both = rivals(vault, item);
  expect(both.map((rival) => rival.content?.password)).toEqual(['mine', 'theirs']);
  pickVersion(vault, id, both[0]?.id ?? '');
  expect(rivals(vault, item)).toEqual([]);
  expect(contentOf(vault, item)?.password).toBe('mine');
  expect(contentOf(vault, item)?.past.map((old) => old.password)).toEqual(['theirs', 'start']);
});
