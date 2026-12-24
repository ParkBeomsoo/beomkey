/** 권한을 주고 뺀다. 뺄 때는 새 열쇠로 다시 암호화해서, 빠진 사람이 알던 열쇠로는 그 뒤의 내용이 풀리지 않게 한다. */
import type { Fresh, Level, Principal } from './changes.ts';
import { identityFrom, newKey } from './crypto.ts';
import { must } from './errors.ts';
import { contentOf, type FolderResult, folderOf, visibleItems } from './items.ts';
import { isPresent, type Item, levelOf, liveItems, type Member, reachableBy } from './state.ts';
import type { Vault } from './vault.ts';

/** 비밀번호 하나를 새 열쇠로 다시 암호화한다. 내용을 열 수 없으면 null */
function reseal(vault: Vault, item: Item): { key: string; blobs: Record<string, string> } | null {
  const key = newKey();
  const blobs: Record<string, string> = {};
  for (const version of item.versions.values()) {
    const content = vault.openItem(item.id, version.key, version.blob);
    if (!content) return null;
    blobs[version.id] = vault.sealItem(item.id, key, content);
  }
  return { key: vault.hold(key), blobs };
}

export function freshItems(vault: Vault, items: Item[]): NonNullable<Fresh['items']> {
  const out: NonNullable<Fresh['items']> = {};
  for (const item of items) {
    const renewed = reseal(vault, item);
    if (renewed) out[item.id] = renewed;
  }
  return out;
}

export function freshPair(vault: Vault): { id: string; pk: string } {
  const seed = newKey();
  return { id: vault.hold(seed), pk: identityFrom(seed).kemPk };
}

/** 한 사람이 알 수 있던 열쇠를 모두 새것으로 바꾼다. */
export function freshFor(vault: Vault, member: Member): Fresh {
  const teams = [...vault.state.teams.values()].filter((group) => group.key.id && (group.members.has(member.id) || member.role === 'admin'));
  return {
    vaultKey: vault.newVaultKey(),
    ...(member.role === 'admin' ? { org: freshPair(vault) } : {}),
    teams: Object.fromEntries(teams.map((group) => [group.id, freshPair(vault)])),
    items: freshItems(vault, reachableBy(vault.state, member.id)),
  };
}

/** 권한을 바꾼다. 누군가 더는 볼 수 없게 되면 새 열쇠로 다시 암호화한다. */
export function setAccess(vault: Vault, itemId: string, set: Record<Principal, Level | 0>): void {
  const item = must(vault.state.items.get(itemId));
  const loses = Object.entries(set).some(([who, level]) => level === 0 && item.holders[who] !== undefined);
  vault.change<'item.access'>({
    do: 'item.access',
    item: itemId,
    set,
    ...(loses && levelOf(vault.state, vault.me.id, item) === 3 ? { fresh: { items: freshItems(vault, [item]) } } : {}),
  });
}

/**
 * 폴더에 든 비밀번호 모두에 같은 권한을 준다(0 이면 뺀다). 폴더는 묶어 보는 이름일 뿐이라
 * 권한은 비밀번호마다 따로 바뀌고, 내가 관리하는 것만 바뀐다. 나중에 폴더에 넣는 것에는 따로 줘야 한다.
 */
export function setFolderAccess(vault: Vault, folder: string, set: Record<Principal, Level | 0>): FolderResult {
  const result: FolderResult = { changed: 0, skipped: 0 };
  for (const item of visibleItems(vault)) {
    const content = contentOf(vault, item);
    if (!content || folderOf(content) !== folder) continue;
    const wanted = Object.fromEntries(Object.entries(set).filter(([who, level]) => (item.holders[who as Principal] ?? 0) !== level)) as Record<Principal, Level | 0>;
    if (Object.keys(wanted).length === 0) continue;
    const after = { ...item.holders, ...wanted };
    // 관리하는 사람이 한 명도 남지 않게 되는 것은 건너뛴다.
    const managed = Object.entries(after).some(([who, level]) => level === 3 && who.startsWith('m:') && isPresent(vault.state.members.get(who.slice(2))));
    if (levelOf(vault.state, vault.me.id, item) < 3 || !managed) result.skipped += 1;
    else {
      setAccess(vault, item.id, wanted);
      result.changed += 1;
    }
  }
  return result;
}

/**
 * 갈라진 사본을 합치면서 새 열쇠로 바꾸지 못하고 남은 것을 마저 바꾼다.
 * 할 수 있는 사람(관리자나 그 비밀번호를 관리하는 사람)이 파일을 열 때 저절로 한다.
 */
export function heal(vault: Vault): boolean {
  const { state, me } = vault;
  const mine = state.members.get(me.id);
  if (mine?.status !== 'active') return false;
  const isAdmin = mine.role === 'admin';
  if (state.stale && isAdmin) {
    const teams = [...state.teams.values()].filter((group) => group.key.id);
    const fresh: Fresh = {
      vaultKey: vault.newVaultKey(),
      org: freshPair(vault),
      teams: Object.fromEntries(teams.map((group) => [group.id, freshPair(vault)])),
      items: freshItems(vault, liveItems(state)),
    };
    vault.change<'vault.rekey'>({ do: 'vault.rekey', fresh });
    return true;
  }
  let healed = false;
  for (const item of liveItems(state)) {
    if (!item.stale || !(isAdmin || levelOf(state, me.id, item) === 3)) continue;
    const items = freshItems(vault, [item]);
    if (!items[item.id]) continue;
    vault.change<'item.rekey'>({ do: 'item.rekey', item: item.id, fresh: { items } });
    healed = true;
  }
  return healed;
}
