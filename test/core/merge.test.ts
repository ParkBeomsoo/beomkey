import { expect, test } from 'vitest';
import { person } from '../../src/core/changes.ts';
import { heal, setAccess } from '../../src/core/access.ts';
import { addItem, editItem, readable, visibleItems } from '../../src/core/items.ts';
import { setRole, suspend } from '../../src/core/members.ts';
import { offboard } from '../../src/core/offboard.ts';
import { createTeam, setTeamMember } from '../../src/core/teams.ts';
import type { Vault } from '../../src/core/vault.ts';
import { Clock, fields, newVault, openAs, saved, seat } from '../kit.ts';

/** 서로 합쳐서 같은 내용이 되고, 더 합칠 것이 없어야 한다. */
function settle(a: Vault, b: Vault): void {
  for (let round = 0; round < 3; round += 1) {
    a.absorb(saved(b));
    b.absorb(saved(a));
  }
  expect(a.fingerprint()).toBe(b.fingerprint());
  expect(a.absorb(saved(b))).toEqual({ added: 0, ahead: false });
}

test('따로 고친 두 사본은 어느 쪽에서 합쳐도 같은 내용이 된다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const theirs = openAs(vault, seat(vault, '박도윤'), clock);
  const mine = addItem(vault, fields('내 것'), null);
  clock.pass(1000);
  addItem(theirs, fields('남의 것'), null);
  settle(vault, theirs);
  expect(vault.state.items.size).toBe(2);
  expect(visibleItems(vault).map((item) => item.id)).toEqual([mine]);
});

test('정지된 줄 모르고 한 변경은 합칠 때 받아들이지 않고, 그 뒤에 이어진 다른 사람의 변경은 살린다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const out = seat(vault, '박도윤', [], 'admin');
  const stays = seat(vault, '이하은');
  const branch = openAs(vault, out, clock);
  clock.pass(1000);
  createTeam(branch, '몰래 만든 팀');
  addItem(branch, fields('몰래 넣은 것'), null);
  const third = openAs(branch, stays, clock);
  const kept = addItem(third, fields('이하은의 것', 'kept'), null);

  clock.pass(1000);
  offboard(vault, out.id, {});
  settle(vault, third);
  expect([...vault.state.teams.values()].map((group) => group.name)).toEqual(['전 직원']);
  expect([...vault.state.items.keys()]).toEqual([kept]);
  expect(readable(third, kept).content.password).toBe('kept');
});

test('내보낸 관리자가 날짜를 앞당겨 꾸민 변경은, 이미 내보낸 것을 아는 쪽에서 받지 않는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const out = seat(vault, '박도윤', [], 'admin');
  const branch = openAs(vault, out, clock);
  clock.pass(60_000);
  offboard(vault, out.id, {});
  clock.pass(-30_000);
  setRole(branch, vault.me.id, 'member');
  vault.absorb(saved(branch));
  expect(vault.state.members.get(vault.me.id)?.role).toBe('admin');
  expect(vault.state.members.get(out.id)?.status).toBe('left');
});

test('권한이 빠진 줄 모르고 고친 내용은 받아들이지 않는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const editor = seat(vault, '박도윤');
  const id = addItem(vault, fields('메일', 'start'), null);
  setAccess(vault, id, { [person(editor.id)]: 2 });
  const theirs = openAs(vault, editor, clock);
  editItem(theirs, id, fields('메일', 'late edit'));
  clock.pass(1000);
  setAccess(vault, id, { [person(editor.id)]: 0 });
  settle(vault, theirs);
  expect(readable(vault, id).content.password).toBe('start');
});

test('서로 모르는 채 열쇠를 바꿨으면, 관리자가 열 때 모두 새 열쇠로 바꾼다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const second = seat(vault, '정민재', [], 'admin');
  const group = createTeam(vault, '운영팀');
  const [one, two] = [seat(vault, '박도윤', [group]), seat(vault, '최준호', [group])];
  const id = addItem(vault, fields('와이파이', 'shared'), group);
  const other = openAs(vault, second, clock);
  clock.pass(1000);
  offboard(vault, one.id, {});
  clock.pass(1000);
  setTeamMember(other, group, two.id, false);
  suspend(other, two.id);
  vault.absorb(saved(other));
  expect(vault.state.stale).toBe(true);
  expect(heal(vault)).toBe(true);
  expect(vault.state.stale).toBe(false);
  expect(readable(vault, id).content.password).toBe('shared');
  settle(vault, openAs(vault, second, clock));
  expect(heal(vault)).toBe(false);
});

test('권한을 빼는 변경은, 함께 적힌 사람이 그 사이 퇴사했어도 살아남는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const second = seat(vault, '정민재', [], 'admin');
  const [stays, leaves] = [seat(vault, '박도윤'), seat(vault, '최준호')];
  const id = addItem(vault, fields('메일'), null);
  setAccess(vault, id, { [person(stays.id)]: 2 });
  const other = openAs(vault, second, clock);
  clock.pass(1000);
  offboard(other, leaves.id, {});
  clock.pass(1000);
  setAccess(vault, id, { [person(stays.id)]: 0, [person(leaves.id)]: 1 });
  settle(vault, other);
  expect(vault.state.items.get(id)?.holders).toEqual({ [person(vault.me.id)]: 3 });
});

test('두 사람이 따로 같은 이름의 팀을 만들었으면 둘 다 남기고 번호를 붙인다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const other = openAs(vault, seat(vault, '정민재', [], 'admin'), clock);
  createTeam(vault, '운영팀');
  clock.pass(1000);
  createTeam(other, '운영팀');
  settle(vault, other);
  expect([...vault.state.teams.values()].map((group) => group.name)).toEqual(['전 직원', '운영팀', '운영팀 2']);
});

test('다른 보관 파일은 합치지 않는다', () => {
  const clock = new Clock();
  expect(() => newVault(clock).absorb(saved(newVault(clock)))).toThrow('다른 보관 파일');
});
