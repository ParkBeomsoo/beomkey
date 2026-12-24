/** 열쇠 이름표를 끌어다 쓰는 공격이 막히는지. 권한 규칙은 만들 때도 남의 변경을 읽을 때도 같이 적용된다. */
import { expect, test } from 'vitest';
import { person } from '../../src/core/changes.ts';
import { newId, newKey } from '../../src/core/crypto.ts';
import { BeomkeyError } from '../../src/core/errors.ts';
import { addItem } from '../../src/core/items.ts';
import { setAccess } from '../../src/core/access.ts';
import { Clock, fields, newVault, openAs, seat } from '../kit.ts';

const codeOf = (run: () => void): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof BeomkeyError ? error.code : 'other';
  }
};

type Vault = ReturnType<typeof newVault>;

const keyOf = (vault: Vault, id: string): string => {
  const item = vault.state.items.get(id);
  if (!item) throw new Error('항목이 없습니다');
  return item.key;
};

const sealed = (vault: Vault, item: string, key: Uint8Array): string =>
  vault.sealItem(item, key, { name: 'x', url: '', account: '', password: '', memo: '', changedAt: 0, past: [] });

test('남의 항목 열쇠 이름표로 새 항목을 만들 수 없다', () => {
  const clock = new Clock();
  const admin = newVault(clock);
  const attacker = seat(admin, '공격자');
  const x = addItem(admin, fields('관리자비밀'), null);
  const xKey = keyOf(admin, x);

  const av = openAs(admin, attacker, clock);
  const y = newId();
  const code = codeOf(() =>
    av.change({ do: 'item.create', item: y, key: xKey, blob: sealed(av, y, newKey()), holders: { [person(attacker.id)]: 3 } } as never),
  );
  expect(code).toBe('badChange');
});

test('남의 항목 열쇠 이름표로 내용을 고칠 수 없다', () => {
  const clock = new Clock();
  const admin = newVault(clock);
  const attacker = seat(admin, '공격자');
  const x = addItem(admin, fields('관리자비밀'), null);
  const xKey = keyOf(admin, x);
  // 공격자에게 자기 항목 하나를 준다(관리 권한).
  const mine = addItem(admin, fields('공격자항목'), null);
  setAccess(admin, mine, { [person(attacker.id)]: 3 });

  const av = openAs(admin, attacker, clock);
  const code = codeOf(() =>
    av.change({ do: 'item.put', item: mine, key: xKey, blob: sealed(av, mine, newKey()), over: [], password: false, clears: [] } as never),
  );
  expect(code).toBe('badChange');
});

test('관리 권한으로도 열쇠 교체에 남의 열쇠 이름표를 끼울 수 없다', () => {
  const clock = new Clock();
  const admin = newVault(clock);
  const attacker = seat(admin, '공격자');
  const x = addItem(admin, fields('관리자비밀'), null);
  const xKey = keyOf(admin, x);
  const mine = addItem(admin, fields('공격자항목'), null);
  setAccess(admin, mine, { [person(attacker.id)]: 3 });

  const av = openAs(admin, attacker, clock);
  const code = codeOf(() =>
    av.change({ do: 'item.rekey', item: mine, fresh: { items: { [mine]: { key: xKey, blobs: {} } } } } as never),
  );
  expect(code).toBe('badChange');
});

test('정상 흐름: 자기 항목은 만들고 고칠 수 있다', () => {
  const clock = new Clock();
  const admin = newVault(clock);
  const member = seat(admin, '구성원');
  const mv = openAs(admin, member, clock);
  const id = addItem(mv, fields('내항목'), null); // 새 열쇠 — 막히지 않는다
  expect(mv.state.items.has(id)).toBe(true);
});
