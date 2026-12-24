/**
 * 모든 변경은 한 사람이 서명한 기록 한 줄이다. 기록은 고치지 않고 뒤에 쌓기만 한다.
 * p 는 이 변경을 만들 때 알고 있던 마지막 기록들 — 누가 무엇을 알고 바꿨는지가 남아서 갈라진 사본을 합칠 수 있다.
 */
import { type Identity, hash, sign, verify } from './crypto.ts';
import { b64, canonical, framed } from './encoding.ts';
import type { Times } from './settings.ts';

export type Role = 'admin' | 'member';
/** 1 보기 · 2 수정 · 3 관리 */
export type Level = 1 | 2 | 3;
/** 권한을 받는 쪽: 'm:사람' 또는 't:팀' */
export type Principal = string;

export const ALL_TEAM = 'all';
export const RECOVERY = 'recovery';

export const person = (id: string): Principal => `m:${id}`;
export const team = (id: string): Principal => `t:${id}`;

export interface PublicKeys {
  kemPk: string;
  signPk: string;
}

export interface LoginRef {
  slot: string;
  hash: string;
}

export interface KeyRef {
  id: string;
  pk: string;
}

/** 누군가 접근을 잃을 때 함께 바꾸는 새 열쇠들. 열쇠 자체가 아니라 이름표만 적는다. */
export interface Fresh {
  vaultKey?: string;
  org?: KeyRef;
  teams?: Record<string, KeyRef>;
  items?: Record<string, { key: string; blobs: Record<string, string> }>;
}

export type ChangeData =
  | { do: 'vault.create'; name: string; member: { id: string; name: string } & PublicKeys; vaultKey: string; org: KeyRef; times: Times }
  | { do: 'vault.rekey'; fresh: Fresh }
  | { do: 'recovery.set'; recovery: PublicKeys }
  | { do: 'settings.set'; times: Times }
  | { do: 'member.invite'; member: string; name: string; role: Role; teams: string[]; keys: PublicKeys; until: number }
  | { do: 'member.cancel'; member: string; fresh: Fresh }
  | { do: 'member.admit'; request: string; member: string; name: string; role: Role; teams: string[]; keys: PublicKeys; login: LoginRef }
  | { do: 'member.refuse'; request: string }
  | { do: 'member.enroll'; member: string; keys: PublicKeys; login: LoginRef }
  | { do: 'member.login'; member: string; login: LoginRef }
  | { do: 'member.suspend'; member: string; fresh: Fresh }
  | { do: 'member.resume'; member: string }
  | { do: 'member.reissue'; member: string; keys: PublicKeys; until: number; fresh: Fresh }
  | { do: 'member.role'; member: string; role: Role; fresh?: Fresh }
  | { do: 'member.offboard'; member: string; give: Record<string, string>; fresh: Fresh }
  | { do: 'member.recover'; member: string; keys: PublicKeys; login: LoginRef; recovery: PublicKeys; fresh: Fresh }
  | { do: 'team.create'; team: string; name: string; key: KeyRef }
  | { do: 'team.rename'; team: string; name: string }
  | { do: 'team.delete'; team: string; fresh: Fresh }
  | { do: 'team.join'; team: string; member: string }
  | { do: 'team.leave'; team: string; member: string; fresh: Fresh }
  | { do: 'item.create'; item: string; key: string; blob: string; holders: Record<Principal, Level> }
  | { do: 'item.put'; item: string; key: string; blob: string; over: string[]; password: boolean; clears: string[] }
  | { do: 'item.access'; item: string; set: Record<Principal, Level | 0>; fresh?: Fresh }
  | { do: 'item.rekey'; item: string; fresh: Fresh }
  | { do: 'item.trash'; item: string }
  | { do: 'item.restore'; item: string }
  | { do: 'item.erase'; item: string };

export type ChangeKind = ChangeData['do'];
export type ChangeOf<K extends ChangeKind> = Extract<ChangeData, { do: K }>;

export interface Stamp {
  /** 바로 앞의 기록들 */
  p: string[];
  by: string;
  at: number;
}

export type ChangeBody = ChangeData & Stamp;

export interface Change {
  id: string;
  /** 서명한 글 그대로 */
  b: string;
  s: string;
}

export const changeId = (text: string): string => b64(hash(20, 'beomkey/change', text));

const signedBytes = (vaultId: string, text: string): Uint8Array => framed('beomkey/signed-change', vaultId, text);

/** 첫 기록은 아직 파일 번호가 없다 — 첫 기록의 이름표가 곧 파일 번호가 된다. */
export function signChange(vaultId: string, body: ChangeBody, by: Identity): Change {
  const text = canonical(body);
  return { id: changeId(text), b: text, s: sign(signedBytes(vaultId, text), by.signSk) };
}

const verified = new Set<string>();

export function verifyChange(vaultId: string, change: Change, signPk: string): boolean {
  const seen = `${change.id}:${change.s}:${signPk}`;
  if (verified.has(seen)) return true;
  if (!verify(signedBytes(vaultId, change.b), change.s, signPk)) return false;
  verified.add(seen);
  return true;
}

/** 이름표가 맞고 뼈대가 갖춰진 기록만 읽는다. 자세한 규칙은 rules.ts 가 본다. */
export function readChange(change: Change): ChangeBody | null {
  if (typeof change?.b !== 'string' || changeId(change.b) !== change.id) return null;
  try {
    const body = JSON.parse(change.b) as ChangeBody;
    const sound = Array.isArray(body.p) && typeof body.by === 'string' && Number.isSafeInteger(body.at) && typeof body.do === 'string';
    return sound ? body : null;
  } catch {
    return null;
  }
}
