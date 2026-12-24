import { expect, test } from 'vitest';
import type { ChangeBody, ChangeData } from '../../src/core/changes.ts';
import { person, signChange } from '../../src/core/changes.ts';
import { openBody, sealBody } from '../../src/core/container.ts';
import { BeomkeyError } from '../../src/core/errors.ts';
import { addItem, contentOf } from '../../src/core/items.ts';
import { setAccess } from '../../src/core/access.ts';
import type { Vault } from '../../src/core/vault.ts';
import { Clock, fields, newVault, openAs, saved, seat, type Seat } from '../kit.ts';

const clock = new Clock();

/** 프로그램을 뜯어고쳐 규칙을 보지 않고 서명해 넣은 파일 */
function forge(vault: Vault, who: Seat, data: ChangeData) {
  const file = saved(vault);
  const key = Buffer.from(Object.entries(bodyOf(vault).vaultKeys).find(([id]) => id === file.header.key)?.[1] ?? '', 'base64url');
  const body = openBody(file, key);
  if (!body) throw new Error('몸을 열지 못했습니다');
  body.changes.push(signChange(vault.id, { ...data, p: vault.state.heads, by: who.id, at: clock.now() } as ChangeBody, who.identity));
  return { header: file.header, body: sealBody(file.header, key, body) };
}
const bodyOf = (vault: Vault): { vaultKeys: Record<string, string> } => (vault as unknown as { body: { vaultKeys: Record<string, string> } }).body;

const code = (work: () => unknown): string => {
  try {
    work();
    return 'ok';
  } catch (error) {
    return error instanceof BeomkeyError ? error.code : String(error);
  }
};

test('보기만 되는 사람이 꾸며 넣은 수정·권한·승급은 다른 사람의 프로그램에서 걸러진다', () => {
  const vault = newVault(clock);
  const viewer = seat(vault, '박도윤');
  const item = addItem(vault, fields('사무실 와이파이', 'before'), null);
  setAccess(vault, item, { [person(viewer.id)]: 1 });
  const key = vault.state.items.get(item)?.key ?? '';
  const forged: ChangeData[] = [
    { do: 'item.put', item, key, blob: 'x', over: [], password: true, clears: [] },
    { do: 'item.access', item, set: { [person(viewer.id)]: 3 } },
    { do: 'member.role', member: viewer.id, role: 'admin' },
  ];
  for (const data of forged) {
    const opened = openAs(forge(vault, viewer, data), vault.me.identity, clock);
    expect(opened.state.rejected.size).toBe(1);
    const same = opened.state.items.get(item);
    expect(same && contentOf(opened, same)?.password).toBe('before');
    expect(same?.holders[person(viewer.id)]).toBe(1);
    expect(opened.state.members.get(viewer.id)?.role).toBe('member');
  }
});

test('구성원은 관리자 일을 할 수 없다', () => {
  const vault = newVault(clock);
  const member = seat(vault, '박도윤');
  const mine = openAs(vault, member, clock);
  expect(code(() => mine.change<'member.suspend'>({ do: 'member.suspend', member: vault.me.id, fresh: {} }))).toBe('adminOnly');
  expect(code(() => mine.change<'settings.set'>({ do: 'settings.set', times: { lockMinutes: 15, clearSeconds: 60, inviteDays: 7 } }))).toBe('adminOnly');
});

test('마지막 관리자는 내려오거나 정지·퇴사할 수 없다', () => {
  const vault = newVault(clock);
  const me = vault.me.id;
  expect(code(() => vault.change<'member.role'>({ do: 'member.role', member: me, role: 'member' }))).toBe('lastAdmin');
  expect(code(() => vault.change<'member.suspend'>({ do: 'member.suspend', member: me, fresh: {} }))).toBe('lastAdmin');
  expect(code(() => vault.change<'member.offboard'>({ do: 'member.offboard', member: me, give: {}, fresh: {} }))).toBe('lastAdmin');
});

test('정해진 선택지가 아닌 보안 시간은 받지 않는다', () => {
  const vault = newVault(clock);
  expect(code(() => vault.change<'settings.set'>({ do: 'settings.set', times: { lockMinutes: 600, clearSeconds: 30, inviteDays: 3 } }))).toBe('badChange');
});
