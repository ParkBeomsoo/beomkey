import { expect, test } from 'vitest';
import { person, team } from '../../src/core/changes.ts';
import { setAccess, setFolderAccess } from '../../src/core/access.ts';
import { readImport, writeCsv } from '../../src/core/csv.ts';
import { addItem, editItem, folderOf, readable, renameFolder, visibleItems } from '../../src/core/items.ts';
import { FOLDER_MAX } from '../../src/core/settings.ts';
import { levelOf } from '../../src/core/state.ts';
import { createTeam } from '../../src/core/teams.ts';
import type { Vault } from '../../src/core/vault.ts';
import { Clock, fields, newVault, openAs, saved, seat } from '../kit.ts';

const folder = (vault: Vault, id: string): string => folderOf(readable(vault, id).content);
const itemOf = (vault: Vault, id: string) => {
  const item = vault.state.items.get(id);
  if (!item) throw new Error('항목이 없습니다');
  return item;
};

test('폴더를 적으면 저장되고, 적지 않고 고치면 그대로이며, 빈칸으로 고치면 폴더에서 나온다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const id = addItem(vault, { ...fields('운영 서버'), folder: '  서버   계정 ' }, null);
  expect(folder(vault, id)).toBe('서버 계정');
  editItem(vault, id, fields('운영 서버 1', ''));
  expect(folder(vault, id)).toBe('서버 계정');
  expect(folder(openAs(saved(vault), vault.me.identity, clock), id)).toBe('서버 계정');
  editItem(vault, id, { ...fields('운영 서버 1', ''), folder: '' });
  expect(folder(vault, id)).toBe('');
  expect('folder' in readable(vault, id).content).toBe(false);
});

test('폴더 이름은 정해진 길이까지만 남는다', () => {
  const vault = newVault(new Clock());
  const id = addItem(vault, { ...fields('메일'), folder: '가'.repeat(FOLDER_MAX + 5) }, null);
  expect([...folder(vault, id)]).toHaveLength(FOLDER_MAX);
});

test('폴더 이름을 바꾸면 고칠 수 있는 것만 옮겨지고, 빈 이름이면 폴더가 풀린다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const member = seat(vault, '박도윤');
  const mine = addItem(vault, { ...fields('운영 서버'), folder: '서버' }, null);
  const shown = addItem(vault, { ...fields('개발 서버'), folder: '서버' }, null);
  const edited = addItem(vault, { ...fields('시험 서버'), folder: '서버' }, null);
  const other = addItem(vault, { ...fields('메일'), folder: '업무' }, null);
  setAccess(vault, shown, { [person(member.id)]: 1 });
  setAccess(vault, edited, { [person(member.id)]: 2 });

  const theirs = openAs(vault, member, clock);
  expect(renameFolder(theirs, '서버', '인프라')).toEqual({ changed: 1, skipped: 1 });
  expect(folder(theirs, edited)).toBe('인프라');
  expect(folder(theirs, shown)).toBe('서버');

  const back = openAs(saved(theirs), vault.me.identity, clock);
  expect(renameFolder(back, '서버', '')).toEqual({ changed: 2, skipped: 0 });
  expect([mine, shown, edited, other].map((id) => folder(back, id))).toEqual(['', '', '인프라', '업무']);
  expect(renameFolder(back, '없는 폴더', '무엇')).toEqual({ changed: 0, skipped: 0 });
});

test('폴더 전체에 팀과 개인 권한을 한꺼번에 주고 뺀다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const group = createTeam(vault, '운영팀');
  const inTeam = seat(vault, '박도윤', [group]);
  const alone = seat(vault, '이하은');
  const a = addItem(vault, { ...fields('운영 서버'), folder: '서버' }, null);
  const b = addItem(vault, { ...fields('개발 서버'), folder: '서버' }, null);
  const outside = addItem(vault, { ...fields('메일'), folder: '업무' }, null);

  expect(setFolderAccess(vault, '서버', { [team(group)]: 1, [person(alone.id)]: 2 })).toEqual({ changed: 2, skipped: 0 });
  for (const id of [a, b]) {
    expect(levelOf(vault.state, inTeam.id, itemOf(vault, id))).toBe(1);
    expect(levelOf(vault.state, alone.id, itemOf(vault, id))).toBe(2);
  }
  expect(levelOf(vault.state, alone.id, itemOf(vault, outside))).toBe(0);
  expect(visibleItems(openAs(vault, alone, clock)).map((item) => item.id).sort()).toEqual([a, b].sort());

  // 같은 것을 다시 주면 바뀌는 것이 없다
  expect(setFolderAccess(vault, '서버', { [team(group)]: 1 })).toEqual({ changed: 0, skipped: 0 });
  expect(setFolderAccess(vault, '서버', { [person(alone.id)]: 0 })).toEqual({ changed: 2, skipped: 0 });
  expect(visibleItems(openAs(vault, alone, clock))).toEqual([]);
});

test('폴더 권한은 내가 관리하는 것에만 적용되고, 관리하는 사람이 없어지게는 하지 않는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const member = seat(vault, '박도윤');
  const third = seat(vault, '이하은');
  const managed = addItem(vault, { ...fields('운영 서버'), folder: '서버' }, null);
  const editable = addItem(vault, { ...fields('개발 서버'), folder: '서버' }, null);
  setAccess(vault, managed, { [person(member.id)]: 3 });
  setAccess(vault, editable, { [person(member.id)]: 2 });

  const theirs = openAs(vault, member, clock);
  expect(setFolderAccess(theirs, '서버', { [person(third.id)]: 1 })).toEqual({ changed: 1, skipped: 1 });
  expect(levelOf(theirs.state, third.id, itemOf(theirs, managed))).toBe(1);
  expect(levelOf(theirs.state, third.id, itemOf(theirs, editable))).toBe(0);

  // 관리하는 두 사람을 한꺼번에 빼려 하면 그 비밀번호는 그대로 둔다
  const both = { [person(member.id)]: 0 as const, [person(vault.me.id)]: 0 as const };
  expect(setFolderAccess(theirs, '서버', both)).toEqual({ changed: 0, skipped: 2 });
  expect(levelOf(theirs.state, member.id, itemOf(theirs, managed))).toBe(3);
});

test('표 파일로 내보내고 다시 가져와도 폴더가 그대로다', () => {
  const rows = [
    { ...fields('운영 서버'), folder: '서버' },
    { ...fields('메일') },
  ];
  const text = writeCsv(rows);
  expect(text.split('\n')[0]).toContain('folder');
  expect(readImport(text).added).toEqual(rows);
  expect(readImport('Title,Username,Password,Group\n메일,me,pw1,업무\n').added[0]).toMatchObject({ name: '메일', folder: '업무' });
});
