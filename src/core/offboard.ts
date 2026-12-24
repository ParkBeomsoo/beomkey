/** 퇴사 처리: 관리하던 비밀번호를 넘기고, 열쇠를 바꾸고, 로그인 정보를 지운다. */
import { freshFor } from './access.ts';
import { BeomkeyError, must } from './errors.ts';
import { contentOf } from './items.ts';
import { type Item, levelOf, liveItems, managedBy } from './state.ts';
import type { Vault } from './vault.ts';

/** 넘겨받을 사람을 정해야 하는 비밀번호. 휴지통에 있는 것은 처리하는 관리자가 넘겨받는다. */
export const toHandOver = (vault: Vault, memberId: string): Item[] => managedBy(vault.state, memberId).filter((item) => !item.trashed);

/** 그 사람이 볼 수 있던 비밀번호 — 실제 사이트에서도 새 비밀번호로 바꿔야 한다. */
export const seenBy = (vault: Vault, memberId: string): Item[] =>
  liveItems(vault.state).filter((item) => !item.trashed && levelOf(vault.state, memberId, item) > 0);

/** give: 비밀번호 → 넘겨받을 사람. 교체해야 할 비밀번호를 돌려준다. */
export function offboard(vault: Vault, memberId: string, give: Record<string, string>): string[] {
  const member = must(vault.state.members.get(memberId));
  if (toHandOver(vault, memberId).some((item) => !give[item.id])) throw new BeomkeyError('needSuccessor');
  const heirs = Object.fromEntries(managedBy(vault.state, memberId).map((item) => [item.id, give[item.id] ?? vault.me.id]));
  const seen = seenBy(vault, memberId).map((item) => item.id);
  vault.change<'member.offboard'>({ do: 'member.offboard', member: memberId, give: heirs, fresh: freshFor(vault, member) });
  return seen;
}

/** 관리자가 권한 없는 비밀번호를 인수인계용으로 읽는다. 까닭을 먼저 기록에 남긴 뒤에 불러야 한다. */
export function readForHandover(vault: Vault, itemId: string) {
  if (vault.state.members.get(vault.me.id)?.role !== 'admin') throw new BeomkeyError('adminOnly');
  const item = must(vault.state.items.get(itemId));
  return must(contentOf(vault, item), 'cannotView');
}
