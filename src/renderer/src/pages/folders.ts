import type { ItemView } from '../../../shared/api.ts';
import type { Holder } from '../components/AccessEditor.tsx';

/** 폴더 이름을 가나다순으로. 폴더 없는 것은 들어가지 않는다. */
export const folderNames = (items: readonly ItemView[]): string[] => [...new Set(items.map((item) => item.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));

/**
 * 여러 비밀번호가 가진 권한을 한 목록으로 모은다.
 * 모두 같은 권한으로 가진 사람·팀만 그 권한이 적히고, 일부만 가졌거나 권한이 다르면 빈칸('서로 다름')이다.
 */
export function sharedHolders(items: readonly ItemView[]): Holder[] {
  const all = new Map<string, Holder>();
  for (const item of items)
    for (const { who, name, kind, team, level } of item.holders) {
      const seen = all.get(who);
      if (!seen) all.set(who, { who, name, about: kind === 'team' ? '' : team, kind, level });
      else if (seen.level !== level) seen.level = '';
    }
  return [...all.values()].map((holder) => (items.every((item) => item.holders.some(({ who }) => who === holder.who)) ? holder : { ...holder, level: '' }));
}
