/** 지금의 구성원·팀·비밀번호. 받아들인 변경을 하나씩 적용해 만든다 (순서는 merge.ts, 규칙은 rules.ts). */
import {
  ALL_TEAM,
  type ChangeBody,
  type Fresh,
  type KeyRef,
  type Level,
  type LoginRef,
  type Principal,
  person,
  type PublicKeys,
  RECOVERY,
  type Role,
  team as teamPrincipal,
} from './changes.ts';
import { ALL_TEAM_NAME, DEFAULT_TIMES, type Times } from './settings.ts';

export type MemberStatus = 'invited' | 'active' | 'suspended' | 'reissued' | 'cancelled' | 'left';

export interface Member {
  id: string;
  /** 이름이 든 조각의 이름표. 퇴사하고 3년이 지나면 조각이 지워진다. */
  name: string;
  role: Role;
  status: MemberStatus;
  /** 정지하기 전의 상태. 정지를 풀면 여기로 돌아간다. */
  paused: 'active' | 'reissued' | null;
  keys: PublicKeys;
  /** 지금까지 쓴 서명 열쇠 — 열람 기록을 확인할 때 쓴다 */
  signPks: string[];
  login: LoginRef | null;
  until: number | null;
  since: number;
  leftAt: number | null;
}

export interface Team {
  id: string;
  name: string;
  key: KeyRef;
  members: Set<string>;
}

export interface Version {
  id: string;
  by: string;
  at: number;
  blob: string;
  key: string;
}

export interface Mark {
  at: number;
  why: 'left' | 'revoked';
}

export interface Item {
  id: string;
  key: string;
  holders: Record<Principal, Level>;
  /** 보통 하나. 두 사람이 서로 다르게 고쳤으면 둘 이상이다. */
  versions: Map<string, Version>;
  /** 볼 수 있던 사람이 빠져서 새 비밀번호로 바꿔야 한다는 표시 */
  marks: Map<string, Mark>;
  trashed: { at: number; by: string } | null;
  erased: boolean;
  /** 새 열쇠로 다시 암호화해야 하는데 아직 하지 못함 */
  stale: boolean;
}

export interface State {
  vaultId: string;
  name: string;
  members: Map<string, Member>;
  teams: Map<string, Team>;
  items: Map<string, Item>;
  vaultKey: string;
  org: KeyRef;
  /** 지난 것까지 모든 관리자 열쇠의 이름표 */
  orgIds: string[];
  recovery: PublicKeys;
  times: Times;
  /** 처리가 끝난 가입 신청 */
  settled: Set<string>;
  /** 초대 키·다시 등록 키의 공개 열쇠 → 썼는지, 취소했는지, 언제까지인지 */
  codes: Map<string, 'used' | 'cancelled' | number>;
  accepted: { id: string; body: ChangeBody }[];
  rejected: Set<string>;
  /** 앞의 기록이 빠져 있어 아직 판단하지 못한 것 */
  pending: Set<string>;
  heads: string[];
  /** 지금까지 받아들인, 접근을 줄인 변경들 */
  cutoffs: Cutoff[];
  /** 갈라진 동안 열쇠가 엇갈려 모두 새로 바꿔야 함 */
  stale: boolean;
}

export const emptyState = (vaultId: string): State => ({
  vaultId,
  name: '',
  members: new Map(),
  teams: new Map(),
  items: new Map(),
  vaultKey: '',
  org: { id: '', pk: '' },
  orgIds: [],
  recovery: { kemPk: '', signPk: '' },
  times: DEFAULT_TIMES,
  settled: new Set(),
  codes: new Map(),
  accepted: [],
  rejected: new Set(),
  pending: new Set(),
  heads: [],
  cutoffs: [],
  stale: false,
});

/* ── 물어보기 ─────────────────────────────────────────── */

/** 파일 안에 자리가 있는 사람 (정지·초대 중 포함) */
export const isPresent = (member: Member | undefined): member is Member =>
  member !== undefined && member.status !== 'left' && member.status !== 'cancelled';

/** 지금 열쇠를 받을 수 있는 사람. 유효 기간이 지난 초대는 빠진다. */
export const isKeyed = (member: Member, now: number): boolean =>
  member.status === 'active' || ((member.status === 'invited' || member.status === 'reissued') && now < (member.until ?? 0));

/** 개인 권한과 팀 권한 가운데 높은 쪽 */
export function levelOf(state: State, memberId: string, item: Item): Level | 0 {
  if (!isPresent(state.members.get(memberId))) return 0;
  let best: Level | 0 = item.holders[person(memberId)] ?? 0;
  for (const [id, group] of state.teams) {
    const level = item.holders[teamPrincipal(id)] ?? 0;
    if (level > best && (id === ALL_TEAM || group.members.has(memberId))) best = level;
  }
  return best;
}

/** 권한을 받을 수 있는 쪽인지. 그 사이 퇴사했거나 지운 팀이면 아니다. */
const canHold = (state: State, who: Principal): boolean =>
  who.startsWith('m:') ? isPresent(state.members.get(who.slice(2))) : state.teams.has(who.slice(2));

export const hasTeamName = (state: State, name: string, except?: string): boolean =>
  [...state.teams.values()].some((group) => group.id !== except && group.name === name);

export const activeAdmins = (state: State): Member[] =>
  [...state.members.values()].filter((member) => member.role === 'admin' && member.status === 'active');

export function isLastAdmin(state: State, memberId: string): boolean {
  const admins = activeAdmins(state);
  return admins.length === 1 && admins[0]?.id === memberId;
}

export const liveItems = (state: State): Item[] => [...state.items.values()].filter((item) => !item.erased);

/** 이 사람이 직접 관리하는 비밀번호 */
export const managedBy = (state: State, memberId: string): Item[] => liveItems(state).filter((item) => item.holders[person(memberId)] === 3);

/** 이 사람이 열쇠를 손에 넣을 수 있던 비밀번호. 관리자는 인수인계를 위해 모두 열 수 있다. */
export function reachableBy(state: State, memberId: string): Item[] {
  const isAdmin = state.members.get(memberId)?.role === 'admin';
  return liveItems(state).filter((item) => isAdmin || levelOf(state, memberId, item) > 0);
}

/**
 * 이 열쇠 이름표가 이미 다른 곳(보관함·조직·팀·다른 항목)에 매여 있는지.
 * 열쇠를 나눠 줄 때 이름표만 믿으므로, 남의 열쇠 이름표를 끌어다 자기 항목에 적어
 * 그 열쇠를 받아 가는 것을 규칙에서 막는다. forItem 은 그 항목 자신의 열쇠는 뺀다.
 */
export function keyBoundElsewhere(state: State, id: string, forItem?: string): boolean {
  if (id === state.vaultKey || state.orgIds.includes(id)) return true;
  for (const group of state.teams.values()) if (group.key.id === id) return true;
  for (const item of state.items.values()) {
    if (item.erased || item.id === forItem) continue;
    if (item.key === id || [...item.versions.values()].some((version) => version.key === id)) return true;
  }
  return false;
}

/* ── 적용하기 ─────────────────────────────────────────── */

type Levels = Map<string, Map<string, Level | 0>>;

/** 접근을 줄이는 변경. 같은 때 갈라진 쪽에서 그 사람이 한 변경은 받아들이지 않는다. */
export interface Cutoff {
  id: string;
  /** 접근을 잃은 사람들. scope 가 items 면 비워 둔다. */
  who: string[];
  scope: 'all' | 'admin' | 'items';
  /** 비밀번호 → 사람 → 줄어든 뒤의 권한 */
  lowered: Levels;
}

function levelsOf(state: State, items: Item[]): Levels {
  const people = [...state.members.keys()];
  return new Map(items.map((item) => [item.id, new Map(people.map((id) => [id, levelOf(state, id, item)]))]));
}

function loweredSince(before: Levels, state: State): Levels {
  const out: Levels = new Map();
  for (const [itemId, people] of before) {
    const item = state.items.get(itemId);
    if (!item) continue;
    const changed = [...people].flatMap(([id, level]): [string, Level | 0][] => {
      const now = levelOf(state, id, item);
      return now < level ? [[id, now]] : [];
    });
    if (changed.length > 0) out.set(itemId, new Map(changed));
  }
  return out;
}

function applyFresh(state: State, fresh: Fresh | undefined): void {
  if (!fresh) return;
  if (fresh.vaultKey) state.vaultKey = fresh.vaultKey;
  if (fresh.org) {
    state.org = fresh.org;
    state.orgIds.push(fresh.org.id);
  }
  for (const [id, key] of Object.entries(fresh.teams ?? {})) {
    const group = state.teams.get(id);
    if (group) group.key = key;
  }
  for (const [id, renewed] of Object.entries(fresh.items ?? {})) {
    const item = state.items.get(id);
    if (!item || item.erased) continue;
    item.key = renewed.key;
    for (const version of item.versions.values()) {
      const blob = renewed.blobs[version.id];
      if (blob) Object.assign(version, { blob, key: renewed.key });
    }
    item.stale = [...item.versions.values()].some((version) => version.key !== item.key);
  }
}

/** 규칙을 통과한 변경 하나를 적용하고 줄 끝을 옮긴다. */
export function apply(state: State, id: string, body: ChangeBody): void {
  const cutoff = applyTo(state, id, body);
  if (cutoff) state.cutoffs.push(cutoff);
  state.accepted.push({ id, body });
  const parents = new Set(body.p);
  state.heads = [...state.heads.filter((head) => !parents.has(head)), id].sort();
}

function applyTo(state: State, id: string, body: ChangeBody): Cutoff | null {
  if (body.do === 'vault.create') {
    const { id: memberId, name, kemPk, signPk } = body.member;
    Object.assign(state, { name: body.name, vaultKey: body.vaultKey, org: body.org, orgIds: [body.org.id], times: body.times });
    state.teams.set(ALL_TEAM, { id: ALL_TEAM, name: ALL_TEAM_NAME, key: { id: '', pk: '' }, members: new Set() });
    addMember(state, body.at, { id: memberId, name, role: 'admin', status: 'active', keys: { kemPk, signPk }, login: null, until: null }, []);
    return null;
  }
  if (body.do.startsWith('item.')) return applyItem(state, id, body);
  if (body.do.startsWith('team.')) return applyTeam(state, id, body);
  if (body.do.startsWith('member.')) return applyMember(state, id, body);
  if (body.do === 'vault.rekey') {
    applyFresh(state, body.fresh);
    state.stale = false;
  } else if (body.do === 'recovery.set') {
    state.recovery = body.recovery;
    return { id, who: [RECOVERY], scope: 'all', lowered: new Map() };
  } else if (body.do === 'settings.set') state.times = body.times;
  return null;
}

function addMember(state: State, since: number, entry: Omit<Member, 'paused' | 'signPks' | 'since' | 'leftAt'>, teams: string[]): void {
  state.members.set(entry.id, { ...entry, paused: null, signPks: [entry.keys.signPk], since, leftAt: null });
  for (const id of teams) if (id !== ALL_TEAM) state.teams.get(id)?.members.add(entry.id);
}

/** 두 사람이 따로 같은 이름의 팀을 만들었으면 뒤의 것에 번호를 붙인다. */
function freeTeamName(state: State, name: string, id: string): string {
  let free = name;
  for (let number = 2; hasTeamName(state, free, id); number += 1) free = `${name} ${number}`;
  return free;
}

function setKeys(member: Member, keys: PublicKeys): void {
  member.keys = keys;
  if (!member.signPks.includes(keys.signPk)) member.signPks.push(keys.signPk);
}

/** 접근을 잃은 사람이 열쇠를 알고 있는데 새 열쇠로 바꾸지 못한 비밀번호를 표시한다. */
function markStale(items: Item[], fresh: Fresh | undefined): void {
  for (const item of items) if (!item.erased && !fresh?.items?.[item.id]) item.stale = true;
}

/** 더는 볼 수 없게 된 사람이 생긴 비밀번호에 '교체 필요'를 남긴다. */
function noteRevoked(state: State, id: string, at: number, lowered: Levels, fresh: Fresh | undefined): void {
  for (const [itemId, people] of lowered) {
    const item = state.items.get(itemId);
    if (!item || ![...people.values()].includes(0)) continue;
    item.marks.set(id, { at, why: 'revoked' });
    markStale([item], fresh);
  }
}

function applyMember(state: State, id: string, body: ChangeBody): Cutoff | null {
  switch (body.do) {
    case 'member.invite':
      addMember(state, body.at, { id: body.member, name: body.name, role: body.role, status: 'invited', keys: body.keys, login: null, until: body.until }, body.teams);
      state.codes.set(body.keys.kemPk, body.until);
      return null;
    case 'member.admit':
      state.settled.add(body.request);
      addMember(state, body.at, { id: body.member, name: body.name, role: body.role, status: 'active', keys: body.keys, login: body.login, until: null }, body.teams);
      return null;
    case 'member.refuse':
      state.settled.add(body.request);
      return null;
    default:
      break;
  }

  const target = 'member' in body && typeof body.member === 'string' ? state.members.get(body.member) : undefined;
  if (!target) return null;
  const reachable = reachableBy(state, target.id);
  const cutAll: Cutoff = { id, who: [target.id], scope: 'all', lowered: new Map() };

  switch (body.do) {
    case 'member.enroll':
      state.codes.set(target.keys.kemPk, 'used');
      if (target.status === 'invited') target.since = body.at;
      setKeys(target, body.keys);
      Object.assign(target, { login: body.login, status: 'active', until: null });
      return null;
    case 'member.login':
      target.login = body.login;
      return null;
    case 'member.resume':
      Object.assign(target, { status: target.paused ?? 'active', paused: null });
      return null;
    case 'member.role': {
      const demoted = target.role === 'admin' && body.role === 'member';
      target.role = body.role;
      applyFresh(state, body.fresh);
      if (demoted) markStale(reachable, body.fresh);
      return demoted ? { ...cutAll, scope: 'admin' } : null;
    }
    case 'member.suspend':
      Object.assign(target, { status: 'suspended', paused: target.status });
      break;
    case 'member.reissue':
      setKeys(target, body.keys);
      Object.assign(target, { status: 'reissued', until: body.until, login: null });
      state.codes.set(body.keys.kemPk, body.until);
      break;
    case 'member.recover':
      setKeys(target, body.keys);
      Object.assign(target, { status: 'active', until: null, login: body.login });
      state.recovery = body.recovery;
      cutAll.who.push(RECOVERY);
      break;
    case 'member.cancel':
    case 'member.offboard':
      if (body.do === 'member.offboard') {
        for (const item of reachable) if (levelOf(state, target.id, item) > 0) item.marks.set(id, { at: body.at, why: 'left' });
        // 넘겨받을 사람이 그 사이 빠졌거나 정해지지 않았으면 처리한 관리자가 맡는다.
        for (const item of managedBy(state, target.id)) {
          const heir = body.give[item.id] ?? '';
          item.holders[person(heir !== target.id && state.members.get(heir)?.status === 'active' ? heir : body.by)] = 3;
        }
      } else state.codes.set(target.keys.kemPk, 'cancelled');
      Object.assign(target, { status: body.do === 'member.offboard' ? 'left' : 'cancelled', leftAt: body.at, login: null, until: null });
      for (const group of state.teams.values()) group.members.delete(target.id);
      for (const item of state.items.values()) Reflect.deleteProperty(item.holders, person(target.id));
      break;
    default:
      return null;
  }
  // 여기까지 온 것은 모두 그 사람의 예전 열쇠를 더 쓰지 못하게 하는 변경이다.
  applyFresh(state, body.fresh);
  markStale(reachable, body.fresh);
  return cutAll;
}

function applyTeam(state: State, id: string, body: ChangeBody): Cutoff | null {
  switch (body.do) {
    case 'team.create':
      state.teams.set(body.team, { id: body.team, name: freeTeamName(state, body.name, body.team), key: body.key, members: new Set() });
      return null;
    case 'team.rename': {
      const group = state.teams.get(body.team);
      if (group) group.name = freeTeamName(state, body.name, body.team);
      return null;
    }
    case 'team.join':
      state.teams.get(body.team)?.members.add(body.member);
      return null;
    case 'team.leave':
    case 'team.delete': {
      const before = levelsOf(state, liveItems(state));
      if (body.do === 'team.leave') state.teams.get(body.team)?.members.delete(body.member);
      else {
        state.teams.delete(body.team);
        for (const item of state.items.values()) Reflect.deleteProperty(item.holders, teamPrincipal(body.team));
      }
      const lowered = loweredSince(before, state);
      applyFresh(state, body.fresh);
      noteRevoked(state, id, body.at, lowered, body.fresh);
      return { id, who: [], scope: 'items', lowered };
    }
    default:
      return null;
  }
}

function applyItem(state: State, id: string, body: ChangeBody): Cutoff | null {
  if (body.do === 'item.create') {
    state.items.set(body.item, {
      id: body.item,
      key: body.key,
      holders: Object.fromEntries(Object.entries(body.holders).filter(([who]) => canHold(state, who))),
      versions: new Map([[id, { id, by: body.by, at: body.at, blob: body.blob, key: body.key }]]),
      marks: new Map(),
      trashed: null,
      erased: false,
      stale: false,
    });
    return null;
  }
  const item = 'item' in body ? state.items.get(body.item) : undefined;
  if (!item) return null;
  switch (body.do) {
    case 'item.put':
      for (const old of body.over) item.versions.delete(old);
      item.versions.set(id, { id, by: body.by, at: body.at, blob: body.blob, key: body.key });
      if (body.password) for (const mark of body.clears) item.marks.delete(mark);
      if (body.key !== item.key) item.stale = true;
      return null;
    case 'item.access': {
      const before = levelsOf(state, [item]);
      for (const [who, level] of Object.entries(body.set)) {
        if (level === 0) Reflect.deleteProperty(item.holders, who);
        else if (canHold(state, who)) item.holders[who] = level;
      }
      const lowered = loweredSince(before, state);
      applyFresh(state, body.fresh);
      noteRevoked(state, id, body.at, lowered, body.fresh);
      return lowered.size > 0 ? { id, who: [], scope: 'items', lowered } : null;
    }
    case 'item.rekey':
      applyFresh(state, body.fresh);
      return null;
    case 'item.trash':
      item.trashed = { at: body.at, by: body.by };
      return null;
    case 'item.restore':
      item.trashed = null;
      return null;
    case 'item.erase':
      item.erased = true;
      item.versions.clear();
      item.marks.clear();
      return null;
    default:
      return null;
  }
}
