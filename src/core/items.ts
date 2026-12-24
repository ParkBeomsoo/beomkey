/** 비밀번호 항목: 추가·고치기·지난 비밀번호·휴지통 */
import { type Level, type Principal, person, team as teamPrincipal } from './changes.ts';
import { newId, newKey } from './crypto.ts';
import { BeomkeyError, must } from './errors.ts';
import { type Item, levelOf, liveItems, type Version } from './state.ts';
import { FOLDER_MAX } from './settings.ts';
import type { Vault } from './vault.ts';

export interface PastPassword {
  password: string;
  from: number;
  until: number;
}

export interface Content {
  name: string;
  url: string;
  account: string;
  password: string;
  memo: string;
  /** 지금 비밀번호로 바꾼 때 */
  changedAt: number;
  past: PastPassword[];
  /** 묶어 볼 폴더. 이름·아이디와 함께 암호화되어 파일에서는 보이지 않는다. 없으면 폴더에 넣지 않은 것 */
  folder?: string;
}

/** 사용자가 적는 칸. 폴더를 적지 않으면(undefined) 고칠 때 지금 폴더를 그대로 둔다. */
export type ItemFields = Pick<Content, 'name' | 'url' | 'account' | 'password' | 'memo' | 'folder'>;

/** 폴더 이름: 앞뒤와 겹친 빈칸을 정리한다. */
export const cleanFolder = (name: string): string => [...name.replace(/\s+/g, ' ').trim()].slice(0, FOLDER_MAX).join('');

export const folderOf = (content: Content): string => content.folder ?? '';

/** 폴더가 없으면 칸 자체를 두지 않아, 예전에 만든 내용과 모양이 같다. */
function inFolder(content: Content, folder: string): Content {
  const out = { ...content };
  if (folder) out.folder = folder;
  else Reflect.deleteProperty(out, 'folder');
  return out;
}

export const latest = (item: Item): Version | undefined => [...item.versions.values()].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))[0];

/** 내용을 푼다. 아직 받은 열쇠가 없으면 null */
export function contentOf(vault: Vault, item: Item, version = latest(item)): Content | null {
  return version ? (vault.openItem(item.id, version.key, version.blob) as Content | null) : null;
}

/** 볼 권한이 있는 항목만 돌려준다. 관리자도 인수인계용으로 열 때가 아니면 권한이 있어야 한다. */
export function readable(vault: Vault, id: string): { item: Item; content: Content } {
  const item = must(vault.state.items.get(id));
  if (item.erased) throw new BeomkeyError('notFound');
  if (levelOf(vault.state, vault.me.id, item) === 0) throw new BeomkeyError('cannotView');
  return { item, content: must(contentOf(vault, item), 'cannotView') };
}

export const visibleItems = (vault: Vault): Item[] =>
  liveItems(vault.state).filter((item) => !item.trashed && levelOf(vault.state, vault.me.id, item) > 0);

/** 휴지통에서 되살리거나 완전히 지울 수 있는 것 */
export const trashedItems = (vault: Vault): Item[] =>
  liveItems(vault.state)
    .filter((item) => item.trashed && levelOf(vault.state, vault.me.id, item) === 3)
    .sort((a, b) => (b.trashed?.at ?? 0) - (a.trashed?.at ?? 0));

function clean(fields: ItemFields): ItemFields {
  const { folder, ...rest } = fields;
  const out: ItemFields = { ...rest, name: fields.name.trim(), url: fields.url.trim(), account: fields.account.trim(), memo: fields.memo.trim() };
  if (folder !== undefined) out.folder = cleanFolder(folder);
  if (!out.name) throw new BeomkeyError('needName');
  return out;
}

/** 추가한 사람이 관리하고, 팀을 고르면 그 팀 모두가 볼 수 있다. */
export function addItem(vault: Vault, fields: ItemFields, teamId: string | null): string {
  const kept = clean(fields);
  if (!kept.password) throw new BeomkeyError('needPassword');
  const id = newId();
  const key = newKey();
  const holders: Record<Principal, Level> = { [person(vault.me.id)]: 3 };
  if (teamId) holders[teamPrincipal(teamId)] = 1;
  const content = inFolder({ ...kept, changedAt: vault.now(), past: [] }, kept.folder ?? '');
  vault.change<'item.create'>({ do: 'item.create', item: id, key: vault.hold(key), blob: vault.sealItem(id, key, content), holders });
  return id;
}

function put(vault: Vault, item: Item, content: Content, newPassword: boolean): string {
  const key = must(vault.key(item.key), 'cannotView');
  return vault.change<'item.put'>({
    do: 'item.put',
    item: item.id,
    key: item.key,
    blob: vault.sealItem(item.id, key, content),
    over: [...item.versions.keys()],
    password: newPassword,
    clears: newPassword ? [...item.marks.keys()] : [],
  });
}

/** 비밀번호 칸을 비워 두면 지금 비밀번호를 그대로 쓴다. */
export function editItem(vault: Vault, id: string, fields: ItemFields): void {
  const { item, content } = readable(vault, id);
  const kept = clean(fields);
  const changed = kept.password !== '' && kept.password !== content.password;
  const now = vault.now();
  put(
    vault,
    item,
    inFolder(
      {
        ...kept,
        password: changed ? kept.password : content.password,
        changedAt: changed ? now : content.changedAt,
        past: changed ? [{ password: content.password, from: content.changedAt, until: now }, ...content.past] : content.past,
      },
      kept.folder ?? folderOf(content),
    ),
    changed,
  );
}

export interface FolderResult {
  /** 바꾼 개수 */
  changed: number;
  /** 권한이 모자라 그대로 둔 개수 */
  skipped: number;
}

/**
 * 폴더 이름을 바꾸거나(to), 빈칸을 주면 폴더를 풀어 안의 것들을 폴더 없이 둔다.
 * 폴더는 비밀번호마다 적힌 이름이라, 내가 고칠 수 있는(수정 이상) 것만 바뀐다.
 */
export function renameFolder(vault: Vault, from: string, to: string): FolderResult {
  const next = cleanFolder(to);
  const result: FolderResult = { changed: 0, skipped: 0 };
  if (!from || next === from) return result;
  for (const item of visibleItems(vault)) {
    const content = contentOf(vault, item);
    if (!content || folderOf(content) !== from) continue;
    if (levelOf(vault.state, vault.me.id, item) < 2) result.skipped += 1;
    else {
      put(vault, item, inFolder(content, next), false);
      result.changed += 1;
    }
  }
  return result;
}

export interface Rival {
  id: string;
  by: string;
  at: number;
  content: Content | null;
}

/** 두 사람이 서로 다르게 고친 내용들. 내용이 같으면 다툼이 아니다. */
export function rivals(vault: Vault, item: Item): Rival[] {
  if (item.versions.size < 2) return [];
  const all = [...item.versions.values()]
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
    .map((version) => ({ id: version.id, by: version.by, at: version.at, content: contentOf(vault, item, version) }));
  const different = new Set(all.map(({ content }) => content && JSON.stringify([content.name, content.url, content.account, content.password, content.memo])));
  return different.size > 1 ? all : [];
}

/** 다르게 고친 것 가운데 하나로 정한다. 고르지 않은 비밀번호는 지난 비밀번호에 남긴다. */
export function pickVersion(vault: Vault, id: string, versionId: string): void {
  const { item } = readable(vault, id);
  const all = rivals(vault, item);
  const chosen = must(all.find((rival) => rival.id === versionId)?.content);
  const now = vault.now();
  const past = [...chosen.past];
  for (const { content } of all) {
    if (!content || content.password === chosen.password || past.some((old) => old.password === content.password)) continue;
    past.unshift({ password: content.password, from: content.changedAt, until: now });
  }
  put(vault, item, { ...chosen, past }, false);
}

export const trashItem = (vault: Vault, id: string): void => void vault.change<'item.trash'>({ do: 'item.trash', item: id });
export const restoreItem = (vault: Vault, id: string): void => void vault.change<'item.restore'>({ do: 'item.restore', item: id });
export const eraseItem = (vault: Vault, id: string): void => void vault.change<'item.erase'>({ do: 'item.erase', item: id });
