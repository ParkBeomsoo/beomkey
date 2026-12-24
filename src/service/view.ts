/** 화면에 보일 모양을 만든다. 비밀번호는 여기 담지 않고, 관리자에게만 보일 것은 관리자일 때만 채운다. */
import { ALL_TEAM, type Level, type Role, team as teamPrincipal } from '../core/changes.ts';
import { must } from '../core/errors.ts';
import { contentOf, folderOf, rivals, trashedItems, visibleItems } from '../core/items.ts';
import { readRequests } from '../core/members.ts';
import { toHandOver } from '../core/offboard.ts';
import { DEFAULT_TIMES } from '../core/settings.ts';
import { isLastAdmin, isPresent, type Item, levelOf, liveItems, type Member } from '../core/state.ts';
import { madeTeams } from '../core/teams.ts';
import { personName } from '../core/usage-log.ts';
import { isForgotten, type Vault } from '../core/vault.ts';
import { ALL_TEAM_NAME, type HolderView, type ItemView, LEVEL_NAMES, type LevelName, type MemberView, type PersonView, type RoleName, type View } from '../shared/api.ts';
import { fileName, type Session } from './session.ts';

const levelName = (level: Level): LevelName => LEVEL_NAMES[level - 1] ?? '보기';
export const roleName = (role: Role): RoleName => (role === 'admin' ? '관리자' : '구성원');
const byName = <T extends { name: string }>(a: T, b: T): number => a.name.localeCompare(b.name, 'ko');

export const nameOfItem = (vault: Vault, item: Item | undefined): string => (item && contentOf(vault, item)?.name) ?? '열 수 없는 비밀번호';

export const teamsOf = (vault: Vault, memberId: string): string =>
  madeTeams(vault)
    .filter((group) => group.members.has(memberId))
    .map((group) => group.name)
    .join(', ');

export function personView(vault: Vault, member: Member): PersonView {
  return { id: member.id, name: personName(vault, member.id), team: teamsOf(vault, member.id), me: member.id === vault.me.id };
}

function holdersOf(vault: Vault, item: Item): HolderView[] {
  const { state, me } = vault;
  return Object.entries(item.holders)
    .flatMap(([who, level]): HolderView[] => {
      const id = who.slice(2);
      if (who.startsWith('m:')) {
        const member = state.members.get(id);
        if (!isPresent(member) || member.status === 'invited') return [];
        return [{ who, name: personName(vault, id), kind: 'person', level: levelName(level), team: teamsOf(vault, id), mine: id === me.id }];
      }
      const group = state.teams.get(id);
      return group ? [{ who, name: group.name, kind: 'team', level: levelName(level), team: '', mine: id === ALL_TEAM || group.members.has(me.id) }] : [];
    })
    .sort((a, b) => LEVEL_NAMES.indexOf(b.level) - LEVEL_NAMES.indexOf(a.level) || byName(a, b));
}

/** 목록에 보일 팀: 권한이 가장 높은 팀 */
export const mainTeam = (vault: Vault, item: Item): string => holdersOf(vault, item).find((holder) => holder.kind === 'team')?.name ?? '';

function itemView(vault: Vault, item: Item): ItemView | null {
  const content = contentOf(vault, item);
  const level = levelOf(vault.state, vault.me.id, item);
  if (!content || level === 0) return null;
  const marks = [...item.marks.values()];
  const holders = holdersOf(vault, item);
  return {
    id: item.id,
    name: content.name,
    url: content.url,
    account: content.account,
    memo: content.memo,
    folder: folderOf(content),
    team: holders.find((holder) => holder.kind === 'team')?.name ?? '',
    level: levelName(level),
    rotate: marks.length === 0 ? '' : marks.some((mark) => mark.why === 'left') ? '퇴사한 사람이 봤을 수 있습니다.' : '권한이 빠진 사람이 봤을 수 있습니다.',
    changedAt: content.changedAt,
    past: content.past.map(({ from, until }) => ({ from, until })),
    holders,
    rivals: rivals(vault, item).flatMap((rival) =>
      rival.content
        ? [{ id: rival.id, by: personName(vault, rival.by), at: rival.at, name: rival.content.name, url: rival.content.url, account: rival.content.account, memo: rival.content.memo, changedAt: rival.content.changedAt }]
        : [],
    ),
  };
}

const STATUS_NAMES = { active: '사용 중', suspended: '정지', reissued: '다시 등록 중', left: '퇴사' } as const;

function memberView(vault: Vault, member: Member): MemberView | null {
  if (member.status === 'invited' || member.status === 'cancelled') return null;
  const given = new Set(toHandOver(vault, member.id));
  return {
    ...personView(vault, member),
    role: roleName(member.role),
    status: STATUS_NAMES[member.status],
    since: member.since,
    leftAt: member.leftAt,
    lastAdmin: isLastAdmin(vault.state, member.id),
    held: liveItems(vault.state).flatMap((item) => {
      const level = item.trashed ? 0 : levelOf(vault.state, member.id, item);
      return level === 0 ? [] : [{ id: item.id, name: nameOfItem(vault, item), level: levelName(level), toGive: given.has(item), mine: levelOf(vault.state, vault.me.id, item) > 0 }];
    }),
  };
}

export function buildView(session: Session, recent: View['recent']): View {
  const { vault, store, lockedBy, waiting, recovery, saveError } = session;
  const base: View = {
    now: session.ports.now(),
    phase: session.phase,
    recent,
    file: store && { path: store.path, name: fileName(store.path) },
    lockedBy,
    waiting,
    recovery,
    saveError,
    me: null,
    times: DEFAULT_TIMES,
    items: [],
    trash: [],
    people: [],
    teams: [],
    members: [],
    invites: [],
    requests: [],
  };
  if (!vault) return base;

  const { state } = vault;
  const me = must(state.members.get(vault.me.id));
  const isAdmin = me.role === 'admin';
  const members = [...state.members.values()];
  return {
    ...base,
    me: { id: me.id, name: personName(vault, me.id), role: roleName(me.role), team: teamsOf(vault, me.id) },
    times: state.times,
    items: visibleItems(vault)
      .flatMap((item) => itemView(vault, item) ?? [])
      .sort(byName),
    trash: trashedItems(vault).map((item) => ({ id: item.id, name: nameOfItem(vault, item), at: item.trashed?.at ?? 0, by: personName(vault, item.trashed?.by ?? '') })),
    people: members.filter((member) => isPresent(member) && member.status !== 'invited').map((member) => personView(vault, member)).sort(byName),
    teams: [
      { id: ALL_TEAM, name: ALL_TEAM_NAME, members: [], items: 0 },
      ...madeTeams(vault)
        .map((group) => ({
          id: group.id,
          name: group.name,
          members: isAdmin ? [...group.members] : [],
          items: liveItems(state).filter((item) => item.holders[teamPrincipal(group.id)] !== undefined).length,
        }))
        .sort(byName),
    ],
    members: isAdmin
      ? members
          .flatMap((member) => (isForgotten(member, vault.now()) ? [] : (memberView(vault, member) ?? [])))
          .sort((a, b) => Number(a.status === '퇴사') - Number(b.status === '퇴사') || byName(a, b))
      : [],
    invites: isAdmin
      ? members
          .filter((member) => member.status === 'invited')
          .map((member) => ({ id: member.id, name: personName(vault, member.id), team: teamsOf(vault, member.id), role: roleName(member.role), until: member.until ?? 0 }))
      : [],
    requests: isAdmin
      ? readRequests(vault).map((request) => ({ id: request.id, name: request.name, at: request.at }))
      : [],
  };
}
