import { expect, test } from 'vitest';
import { ALL_TEAM, person, team } from '../../src/core/changes.ts';
import { setAccess } from '../../src/core/access.ts';
import { addItem, editItem, readable, visibleItems } from '../../src/core/items.ts';
import { levelOf } from '../../src/core/state.ts';
import { createTeam } from '../../src/core/teams.ts';
import type { Vault } from '../../src/core/vault.ts';
import { Clock, fields, newVault, openAs, seat } from '../kit.ts';

const clock = new Clock();
const itemOf = (vault: Vault, id: string) => {
  const item = vault.state.items.get(id);
  if (!item) throw new Error('항목이 없습니다');
  return item;
};

test('팀 권한과 개인 권한 가운데 높은 쪽을 쓴다', () => {
  const vault = newVault(clock);
  const group = createTeam(vault, '운영팀');
  const member = seat(vault, '박도윤', [group]);
  const id = addItem(vault, fields('와이파이'), group);
  expect(levelOf(vault.state, member.id, itemOf(vault, id))).toBe(1);
  setAccess(vault, id, { [person(member.id)]: 2 });
  expect(levelOf(vault.state, member.id, itemOf(vault, id))).toBe(2);
  setAccess(vault, id, { [team(group)]: 3 });
  expect(levelOf(vault.state, member.id, itemOf(vault, id))).toBe(3);
});

test('전 직원에게 준 비밀번호는 모두가 연다', () => {
  const vault = newVault(clock);
  const member = seat(vault, '박도윤');
  const id = addItem(vault, fields('와이파이', 'open-door'), ALL_TEAM);
  expect(readable(openAs(vault, member, clock), id).content.password).toBe('open-door');
});

test('권한을 빼면 새 열쇠로 다시 암호화하고, 새 비밀번호로 바꾸라고 표시한다', () => {
  const vault = newVault(clock);
  const member = seat(vault, '박도윤');
  const id = addItem(vault, fields('메일', 'old-one'), null);
  setAccess(vault, id, { [person(member.id)]: 1 });
  const theirs = openAs(vault, member, clock);
  expect(readable(theirs, id).content.password).toBe('old-one');

  const oldKey = itemOf(vault, id).key;
  setAccess(vault, id, { [person(member.id)]: 0 });
  expect(itemOf(vault, id).key).not.toBe(oldKey);
  expect(itemOf(vault, id).marks.size).toBe(1);

  editItem(vault, id, fields('메일', 'new-one'));
  expect(itemOf(vault, id).marks.size).toBe(0);
  const after = openAs(vault, member, clock);
  expect(visibleItems(after)).toEqual([]);
  // 예전에 받은 열쇠를 갖고 있어도 새 내용은 풀리지 않는다.
  expect(after.key(itemOf(vault, id).key)).toBeNull();
});

test('관리하는 사람이 없어지게 할 수는 없다', () => {
  const vault = newVault(clock);
  const id = addItem(vault, fields('메일'), null);
  expect(() => setAccess(vault, id, { [person(vault.me.id)]: 1 })).toThrow('한 명은 있어야');
});

test('수정 권한으로는 내용만 고치고 권한은 바꾸지 못한다', () => {
  const vault = newVault(clock);
  const editor = seat(vault, '박도윤');
  const id = addItem(vault, fields('메일'), null);
  setAccess(vault, id, { [person(editor.id)]: 2 });
  const theirs = openAs(vault, editor, clock);
  editItem(theirs, id, fields('메일', 'edited'));
  expect(readable(openAs(theirs, vault.me.identity, clock), id).content.password).toBe('edited');
  expect(() => setAccess(theirs, id, { [person(editor.id)]: 3 })).toThrow('관리 권한');
});
