import { expect, test } from 'vitest';
import { addItem, readable, visibleItems } from '../../src/core/items.ts';
import { createTeam, deleteTeam, madeTeams, renameTeam, setTeamMember } from '../../src/core/teams.ts';
import { Clock, fields, newVault, openAs, seat } from '../kit.ts';

const clock = new Clock();

test('팀에 넣으면 팀이 보는 비밀번호가 보이고, 빼면 보이지 않는다', () => {
  const vault = newVault(clock);
  const group = createTeam(vault, '운영팀');
  const member = seat(vault, '박도윤');
  const id = addItem(vault, fields('와이파이', 'team-pass'), group);
  expect(visibleItems(openAs(vault, member, clock))).toEqual([]);

  setTeamMember(vault, group, member.id, true);
  expect(readable(openAs(vault, member, clock), id).content.password).toBe('team-pass');

  const oldKeys = [vault.state.teams.get(group)?.key.id, vault.state.items.get(id)?.key];
  setTeamMember(vault, group, member.id, false);
  expect([vault.state.teams.get(group)?.key.id, vault.state.items.get(id)?.key]).not.toEqual(oldKeys);
  expect(vault.state.items.get(id)?.marks.size).toBe(1);
  const after = openAs(vault, member, clock);
  expect(visibleItems(after)).toEqual([]);
  expect(after.key(vault.state.items.get(id)?.key ?? '')).toBeNull();
});

test('팀 이름은 겹칠 수 없고, 지우면 그 팀의 권한도 사라진다', () => {
  const vault = newVault(clock);
  const group = createTeam(vault, '운영팀');
  const other = createTeam(vault, '재무팀');
  expect(() => createTeam(vault, ' 운영팀 ')).toThrow('같은 이름의 팀');
  expect(() => renameTeam(vault, other, '운영팀')).toThrow('같은 이름의 팀');
  expect(() => createTeam(vault, '전 직원')).toThrow('같은 이름의 팀');
  expect(() => createTeam(vault, ' ')).toThrow('팀 이름');
  const member = seat(vault, '박도윤', [group]);
  addItem(vault, fields('와이파이'), group);
  deleteTeam(vault, group);
  expect(madeTeams(vault).map((entry) => entry.name)).toEqual(['재무팀']);
  expect(visibleItems(openAs(vault, member, clock))).toEqual([]);
});
