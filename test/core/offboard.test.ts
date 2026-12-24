import { expect, test } from 'vitest';
import { person } from '../../src/core/changes.ts';
import { setAccess } from '../../src/core/access.ts';
import { addItem, readable } from '../../src/core/items.ts';
import { offboard, readForHandover, seenBy, toHandOver } from '../../src/core/offboard.ts';
import { levelOf } from '../../src/core/state.ts';
import { DAY_MS } from '../../src/core/settings.ts';
import { Clock, fields, newVault, openAs, saved, seat, tryOpen } from '../kit.ts';

test('넘겨받을 사람을 정해야 퇴사 처리되고, 그 사람의 열쇠와 로그인 정보가 파일에서 사라진다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const heir = seat(vault, '이하은');
  const leaver = seat(vault, '박도윤');
  const theirs = openAs(vault, leaver, clock);
  const owned = addItem(theirs, fields('택배사 계정', 'deliver'), null);
  vault.absorb(saved(theirs));
  const seen = addItem(vault, fields('와이파이'), null);
  setAccess(vault, seen, { [person(leaver.id)]: 1 });

  expect(toHandOver(vault, leaver.id).map((item) => item.id)).toEqual([owned]);
  expect(seenBy(vault, leaver.id).map((item) => item.id).sort()).toEqual([owned, seen].sort());
  expect(readForHandover(vault, owned).password).toBe('deliver');
  expect(() => offboard(vault, leaver.id, {})).toThrow('넘겨받을 사람');

  expect(offboard(vault, leaver.id, { [owned]: heir.id }).sort()).toEqual([owned, seen].sort());
  const [ownedItem, seenItem] = [vault.state.items.get(owned), vault.state.items.get(seen)];
  if (!ownedItem || !seenItem) throw new Error('항목이 없습니다');
  expect(levelOf(vault.state, heir.id, ownedItem)).toBe(3);
  expect(levelOf(vault.state, leaver.id, ownedItem)).toBe(0);
  expect([ownedItem.marks.size, seenItem.marks.size]).toEqual([1, 1]);
  expect(readable(openAs(vault, heir, clock), owned).content.password).toBe('deliver');
  expect(tryOpen(vault, leaver, clock)).toBeNull();
  expect(saved(vault).header.logins.map((login) => login.slot)).not.toContain(leaver.id);
});

test('퇴사한 사람의 이름은 3년 동안만 남는다', () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const leaver = seat(vault, '박도윤');
  offboard(vault, leaver.id, {});
  clock.pass(3 * 365 * DAY_MS);
  expect(vault.nameOf(leaver.id)).toBe('박도윤');
  clock.pass(2 * DAY_MS);
  expect(vault.nameOf(leaver.id)).toBeNull();
  const file = openAs(vault, vault.me.identity, clock) as unknown as { body: { blobs: object } };
  expect(Object.keys(file.body.blobs)).toHaveLength(1);
});
