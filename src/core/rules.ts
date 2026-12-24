/**
 * 누가 무엇을 바꿀 수 있는지. 프로그램이 변경을 만들 때도, 남이 만든 변경을 읽을 때도 같은 규칙으로 본다 —
 * 프로그램을 뜯어고쳐 만든 변경은 다른 사람의 프로그램에서 걸러진다.
 *
 * 갈라진 사본을 합치면 그 사이 사라진 팀·사람을 가리키는 변경이 생긴다. 그런 것까지 막으면 함께 들어 있던
 * 퇴사 처리나 권한 빼기도 무효가 되므로, 여기서는 넘기고 적용할 때 그 부분만 뺀다 (state.ts).
 */
import { ALL_TEAM, type ChangeBody, type ChangeKind, type Fresh, type Level, RECOVERY, person } from './changes.ts';
import type { ErrorCode } from './errors.ts';
import { TIME_CHOICES } from './settings.ts';
import { activeAdmins, isLastAdmin, isPresent, keyBoundElsewhere, levelOf, type State } from './state.ts';

export const ADMIN_CHANGES: ReadonlySet<ChangeKind> = new Set<ChangeKind>([
  'vault.rekey',
  'recovery.set',
  'settings.set',
  'member.invite',
  'member.cancel',
  'member.admit',
  'member.refuse',
  'member.suspend',
  'member.resume',
  'member.reissue',
  'member.role',
  'member.offboard',
  'team.create',
  'team.rename',
  'team.delete',
  'team.join',
  'team.leave',
]);

/** 비밀번호를 바꾸는 데 필요한 권한 */
export const levelNeeded = (kind: ChangeKind): Level | 0 => {
  if (kind === 'item.put') return 2;
  return kind.startsWith('item.') && kind !== 'item.create' ? 3 : 0;
};

const isLevel = (value: unknown): value is Level => value === 1 || value === 2 || value === 3;

const isPrincipal = (who: string): boolean => who.startsWith('m:') || who.startsWith('t:');

/** 새 열쇠는 이 변경이 다루는 비밀번호의 것만 바꿀 수 있다 (관리자는 모두). */
const onlyItem = (fresh: Fresh | undefined, item: string): boolean =>
  !fresh || (!fresh.vaultKey && !fresh.org && !fresh.teams && Object.keys(fresh.items ?? {}).every((id) => id === item));

/** fresh 가 새로 들이는 열쇠 이름표는 모두 아직 어디에도 매이지 않은 것이어야 한다. */
function freshBindsElsewhere(state: State, fresh: Fresh): boolean {
  const ids = [
    ...(fresh.vaultKey ? [fresh.vaultKey] : []),
    ...(fresh.org ? [fresh.org.id] : []),
    ...Object.values(fresh.teams ?? {}).map((key) => key.id),
    ...Object.values(fresh.items ?? {}).map((renewed) => renewed.key),
  ];
  return ids.some((id) => keyBoundElsewhere(state, id));
}

/** 받아들일 수 있으면 null, 아니면 까닭 */
export function check(state: State, body: ChangeBody): ErrorCode | null {
  if (body.do === 'vault.create') return state.accepted.length === 0 ? null : 'badChange';

  // 새 열쇠로 바꾸는 변경은, 그 새 열쇠가 남의 것을 끌어다 쓴 것이 아니어야 한다.
  if ('fresh' in body && body.fresh && freshBindsElsewhere(state, body.fresh)) return 'badChange';

  if (body.do === 'member.recover') {
    const target = state.members.get(body.member);
    return body.by === RECOVERY && target?.role === 'admin' && isPresent(target) && target.status !== 'invited' ? null : 'badChange';
  }

  const author = state.members.get(body.by);
  if (!author) return 'badChange';

  if (body.do === 'member.enroll') {
    if (body.member !== body.by || (author.status !== 'invited' && author.status !== 'reissued')) return 'keyUsed';
    return body.at < (author.until ?? 0) ? null : 'keyExpired';
  }

  if (author.status !== 'active') return 'notActive';
  if (ADMIN_CHANGES.has(body.do)) return author.role === 'admin' ? checkAdmin(state, body) : 'adminOnly';
  if (body.do === 'member.login') return body.member === body.by ? null : 'badChange';
  return checkItem(state, body);
}

function checkAdmin(state: State, body: ChangeBody): ErrorCode | null {
  const target = 'member' in body && typeof body.member === 'string' ? state.members.get(body.member) : undefined;
  switch (body.do) {
    case 'settings.set': {
      const { lockMinutes, clearSeconds, inviteDays } = body.times;
      const allowed =
        (TIME_CHOICES.lockMinutes as readonly number[]).includes(lockMinutes) &&
        (TIME_CHOICES.clearSeconds as readonly number[]).includes(clearSeconds) &&
        (TIME_CHOICES.inviteDays as readonly number[]).includes(inviteDays);
      return allowed ? null : 'badChange';
    }
    case 'member.invite':
    case 'member.admit':
      if (state.members.has(body.member)) return 'badChange';
      return body.do === 'member.admit' && state.settled.has(body.request) ? 'notFound' : null;
    case 'member.refuse':
      return state.settled.has(body.request) ? 'notFound' : null;
    case 'member.cancel':
      return target?.status === 'invited' ? null : 'notFound';
    case 'member.resume':
      return target?.status === 'suspended' ? null : 'notActive';
    case 'member.role':
      if (target?.status !== 'active') return 'notActive';
      return body.role === 'member' && isLastAdmin(state, target.id) ? 'lastAdmin' : null;
    case 'member.suspend':
    case 'member.reissue':
      if (target?.status !== 'active' && target?.status !== 'reissued') return 'notActive';
      if (isLastAdmin(state, target.id)) return 'lastAdmin';
      return target.id === body.by ? 'selfAction' : null;
    case 'member.offboard':
      if (!isPresent(target) || target.status === 'invited') return 'notActive';
      if (isLastAdmin(state, target.id)) return 'lastAdmin';
      return target.id === body.by ? 'selfAction' : null;
    case 'team.create':
      return state.teams.has(body.team) ? 'badChange' : null;
    case 'team.rename':
    case 'team.delete':
      return body.team !== ALL_TEAM && state.teams.has(body.team) ? null : 'notFound';
    case 'team.join':
    case 'team.leave':
      return body.team !== ALL_TEAM && state.teams.has(body.team) && isPresent(target) ? null : 'notFound';
    default:
      return activeAdmins(state).length > 0 ? null : 'badChange';
  }
}

function checkItem(state: State, body: ChangeBody): ErrorCode | null {
  if (!('item' in body)) return 'badChange';
  if (body.do === 'item.create') {
    if (state.items.has(body.item)) return 'badChange';
    if (keyBoundElsewhere(state, body.key)) return 'badChange';
    const holders = Object.entries(body.holders);
    if (body.holders[person(body.by)] !== 3) return 'needManager';
    return holders.every(([who, level]) => isLevel(level) && isPrincipal(who)) ? null : 'badChange';
  }

  const item = state.items.get(body.item);
  if (!item || item.erased) return 'notFound';
  const level = levelOf(state, body.by, item);
  if (body.do === 'item.rekey') {
    const isAdmin = state.members.get(body.by)?.role === 'admin';
    return (level === 3 || isAdmin) && onlyItem(body.fresh, item.id) ? null : 'managerOnly';
  }
  if (level < levelNeeded(body.do)) return body.do === 'item.put' ? 'notAllowed' : 'managerOnly';

  // 내용을 고칠 때 쓰는 열쇠 이름표는 이 항목 자신의 것이어야 한다 (남의 열쇠 이름표 금지).
  if (body.do === 'item.put' && keyBoundElsewhere(state, body.key, body.item)) return 'badChange';

  if (body.do === 'item.access') {
    if (!onlyItem(body.fresh, item.id)) return 'badChange';
    const after = { ...item.holders };
    for (const [who, wanted] of Object.entries(body.set)) {
      if (wanted === 0) Reflect.deleteProperty(after, who);
      else if (isLevel(wanted) && isPrincipal(who)) after[who] = wanted;
      else return 'badChange';
    }
    const managed = Object.entries(after).some(([who, wanted]) => wanted === 3 && who.startsWith('m:') && isPresent(state.members.get(who.slice(2))));
    return managed ? null : 'needManager';
  }
  return null;
}
