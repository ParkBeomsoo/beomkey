/**
 * 기록. 권한·구성원 변경은 서명된 변경 기록에서 그대로 읽고, 누가 보고 복사했는지는 따로 모아 관리자만 읽게 잠근다.
 * 열람 기록은 한 사람이 한 달에 한 조각만 쓰도록 묶어서 파일이 빨리 커지지 않게 한다.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { type ChangeBody, type Level, RECOVERY } from './changes.ts';
import type { UsageChunk } from './container.ts';
import { hash, keyId, seal, sign, unseal, unwrapKey, verify, wrapKey } from './crypto.ts';
import { b64, canonical, framed, fromB64, fromUtf8, utf8 } from './encoding.ts';
import { BeomkeyError } from './errors.ts';
import { contentOf } from './items.ts';
import type { State } from './state.ts';
import type { Vault } from './vault.ts';

export type UsageKind = 'show' | 'copy' | 'account' | 'old' | 'handover' | 'export' | 'import';

export interface UsageEntry {
  /** 언제 */
  t: number;
  a: UsageKind;
  /** 어떤 비밀번호 */
  i?: string;
  /** 까닭이나 개수 */
  n?: string;
}

interface Chunk {
  by: string;
  month: string;
  org: string;
  /** 이 조각의 열쇠를 관리자 앞으로 감싼 것 */
  key: string;
  keyId: string;
  box: string;
  /** 이 조각에 옮겨 담아 이제 필요 없는 조각들 (최근 것부터) */
  over: string[];
}

/** 옮겨 담은 조각을 몇 개까지 적어 둘지. 이보다 오래된 것이 되돌아와도 읽을 때 한 번만 센다. */
const OVER_KEPT = 20;

/** 갈라진 사본을 합치면 같은 기록이 두 조각에 들어 있을 수 있어, 이것으로 한 번만 센다. */
const entryId = (by: string, entry: UsageEntry): string => `${by}:${entry.t}:${entry.a}:${entry.i ?? ''}`;

const signedBytes = (vaultId: string, text: string): Uint8Array => framed('beomkey/usage', vaultId, text);
const binding = (vaultId: string, chunk: Pick<Chunk, 'by' | 'month'>): Uint8Array => framed('beomkey/usage-box', vaultId, chunk.by, chunk.month);
const pack = (entries: UsageEntry[]): Uint8Array => deflateRawSync(utf8(JSON.stringify(entries)));
const unpack = (bytes: Uint8Array): UsageEntry[] => JSON.parse(fromUtf8(inflateRawSync(bytes))) as UsageEntry[];

/** 조각을 쓴 사람. 서명이 맞지 않으면 null */
function writerOf(vaultId: string, state: State, chunk: UsageChunk, content: Chunk): string | null {
  const signers = state.members.get(content.by)?.signPks ?? [];
  return signers.some((signPk) => verify(signedBytes(vaultId, chunk.b), chunk.s, signPk)) ? content.by : null;
}

/** 합치면서 되돌아온 옛 조각을 버린다. 쓴 사람 자신이 새 조각에 옮겨 담은 것만 버린다. */
export function dropReplaced(vaultId: string, state: State, usage: UsageChunk[]): UsageChunk[] {
  const all = usage.map((chunk) => ({ chunk, content: JSON.parse(chunk.b) as Chunk }));
  const replaced = new Set<string>();
  for (const { chunk, content } of all) {
    if (content.over.length === 0 || writerOf(vaultId, state, chunk, content) === null) continue;
    for (const old of content.over) replaced.add(`${content.by}:${old}`);
  }
  return all.filter(({ chunk, content }) => !replaced.has(`${content.by}:${chunk.id}`)).map(({ chunk }) => chunk);
}

/** 이번 달 조각을 다시 써서 새 기록을 더한다. 내 조각은 내 열쇠로 다시 열 수 있다. */
export function addUsage(vault: Vault, entries: UsageEntry[]): void {
  if (entries.length === 0) return;
  const { id: by, identity } = vault.me;
  const month = new Date(vault.now()).toISOString().slice(0, 7);
  const key = hash(32, 'beomkey/usage-key', identity.seed, month);
  const mine = vault.usage().flatMap((chunk) => {
    const content = JSON.parse(chunk.b) as Chunk;
    if (content.by !== by || content.month !== month) return [];
    const plain = unseal(key, fromB64(content.box), binding(vault.id, content));
    return plain ? [{ id: chunk.id, over: content.over, entries: unpack(plain) }] : [];
  });
  const all = new Map([...mine.flatMap((chunk) => chunk.entries), ...entries].map((entry) => [entryId(by, entry), entry]));
  const head = { by, month };
  const chunk: Chunk = {
    ...head,
    org: vault.state.org.id,
    key: wrapKey(vault.state.org.pk, key),
    keyId: keyId(key),
    box: b64(seal(key, pack([...all.values()]), binding(vault.id, head))),
    over: [...mine.map((old) => old.id), ...mine.flatMap((old) => old.over)].slice(0, OVER_KEPT),
  };
  const text = canonical(chunk);
  const replaced = new Set(mine.map((old) => old.id));
  vault.setUsage([
    ...vault.usage().filter((old) => !replaced.has(old.id)),
    { id: b64(hash(16, 'beomkey/usage-id', text)), b: text, s: sign(signedBytes(vault.id, text), identity.signSk) },
  ]);
}

export interface SignedUsage extends UsageEntry {
  by: string;
}

/** 관리자가 열람 기록을 읽는다. 서명이 맞지 않는 조각은 버린다. */
export function readUsage(vault: Vault): SignedUsage[] {
  requireAdmin(vault);
  const seen = new Set<string>();
  return vault.usage().flatMap((chunk) => {
    const content = JSON.parse(chunk.b) as Chunk;
    if (writerOf(vault.id, vault.state, chunk, content) === null) return [];
    const pair = vault.orgPair(content.org);
    const key = pair && unwrapKey(pair.kemSk, content.key, content.keyId);
    const plain = key && unseal(key, fromB64(content.box), binding(vault.id, content));
    if (!plain) return [];
    return unpack(plain).flatMap((entry) => {
      const same = entryId(content.by, entry);
      if (seen.has(same)) return [];
      seen.add(same);
      return [{ ...entry, by: content.by }];
    });
  });
}

const requireAdmin = (vault: Vault): void => {
  const me = vault.state.members.get(vault.me.id);
  if (me?.role !== 'admin' || me.status !== 'active') throw new BeomkeyError('adminOnly');
};

export type LogKind = '열람' | '권한' | '구성원' | '비밀번호' | '설정';

export interface LogEntry {
  id: string;
  at: number;
  who: string;
  kind: LogKind;
  target: string;
  text: string;
  note: string;
}

const LEVEL_NAMES: Record<Level, string> = { 1: '보기', 2: '수정', 3: '관리' };

const USAGE_TEXT: Record<UsageKind, string> = {
  show: '비밀번호를 봤습니다',
  copy: '비밀번호를 복사했습니다',
  account: '아이디를 복사했습니다',
  old: '지난 비밀번호를 봤습니다',
  handover: '인수인계용으로 열었습니다',
  export: '표 파일로 내보냈습니다',
  import: '표 파일에서 가져왔습니다',
};

/** 관리자가 보는 기록 전체. 최신이 위로 온다. */
export function buildLog(vault: Vault): LogEntry[] {
  requireAdmin(vault);
  const names = new Map<string, string>();
  const itemName = (id: string | undefined): string => {
    if (!id) return '';
    const known = names.get(id);
    if (known !== undefined) return known;
    const item = vault.state.items.get(id);
    const name = (item && contentOf(vault, item)?.name) ?? '완전히 지운 비밀번호';
    names.set(id, name);
    return name;
  };
  const usage = readUsage(vault).map(
    (entry): LogEntry => ({
      id: entryId(entry.by, entry),
      at: entry.t,
      who: personName(vault, entry.by),
      kind: '열람',
      target: itemName(entry.i),
      text: USAGE_TEXT[entry.a],
      note: entry.a === 'handover' ? `까닭: ${entry.n ?? ''}` : entry.n ? `${entry.n}개` : '',
    }),
  );
  return [...usage, ...changeEntries(vault, itemName)].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
}

/** 이름. 3년이 지나 지워졌으면 그렇게 적는다. */
export const personName = (vault: Vault, id: string): string => (id === RECOVERY ? '복구 키' : (vault.nameOf(id) ?? '퇴사한 사람'));

function changeEntries(vault: Vault, itemName: (id: string) => string): LogEntry[] {
  const teamNames = new Map<string, string>([['all', '전 직원']]);
  // 이미 가입한 사람. 다시 등록 키로 핸드폰을 바꾼 것과 처음 가입한 것을 구분한다.
  const enrolled = new Set<string>();
  return vault.state.accepted.flatMap(({ id, body }) => {
    const before = teamNames.get('team' in body ? body.team : '') ?? '';
    if (body.do === 'team.create' || body.do === 'team.rename') teamNames.set(body.team, body.name);
    const again = body.do === 'member.enroll' && enrolled.has(body.member);
    if (body.do === 'member.enroll' || body.do === 'member.admit') enrolled.add(body.member);
    if (body.do === 'vault.create') enrolled.add(body.member.id);
    return describe(vault, body, { itemName, teamNames, before, again }).map((line, index) => ({
      id: `${id}:${index}`,
      at: body.at,
      who: personName(vault, body.by),
      note: '',
      ...line,
    }));
  });
}

type Line = Pick<LogEntry, 'kind' | 'target' | 'text'> & { note?: string };

interface Names {
  itemName: (id: string) => string;
  teamNames: Map<string, string>;
  before: string;
  again: boolean;
}

function describe(vault: Vault, body: ChangeBody, { itemName, teamNames, before, again }: Names): Line[] {
  const someone = (id: string): string => personName(vault, id);
  const about = (kind: LogKind, target: string, text: string, note = ''): Line[] => [{ kind, target, text, note }];
  const teamsNote = (teams: string[]): string => teams.map((id) => teamNames.get(id) ?? '').filter(Boolean).join(', ');
  switch (body.do) {
    case 'vault.create':
      return about('설정', body.name, '보관 파일을 만들었습니다');
    case 'recovery.set':
      return about('설정', '', '복구 키를 새로 만들었습니다');
    case 'settings.set':
      return about('설정', '', '보안 시간을 바꿨습니다', `잠금 ${body.times.lockMinutes}분 · 복사 ${body.times.clearSeconds}초 · 초대 ${body.times.inviteDays}일`);
    case 'member.invite':
      return about('구성원', someone(body.member), '초대했습니다', teamsNote(body.teams));
    case 'member.cancel':
      return about('구성원', someone(body.member), '초대를 취소했습니다');
    case 'member.admit':
      return about('구성원', someone(body.member), '가입을 승인했습니다', teamsNote(body.teams));
    case 'member.refuse':
      return about('구성원', '', '가입 신청을 거절했습니다');
    case 'member.enroll':
      return about('구성원', someone(body.member), again ? '핸드폰을 다시 등록했습니다' : '가입했습니다');
    case 'member.suspend':
      return about('구성원', someone(body.member), '일시 정지했습니다');
    case 'member.resume':
      return about('구성원', someone(body.member), '정지를 풀었습니다');
    case 'member.reissue':
      return about('구성원', someone(body.member), '다시 등록 키를 만들었습니다');
    case 'member.role':
      return about('구성원', someone(body.member), body.role === 'admin' ? '관리자로 바꿨습니다' : '구성원으로 바꿨습니다');
    case 'member.offboard':
      return [
        ...about('구성원', someone(body.member), '퇴사 처리했습니다'),
        ...Object.entries(body.give).flatMap(([item, heir]) => about('권한', itemName(item), `${someone(heir)} 님에게 넘겼습니다`)),
      ];
    case 'member.recover':
      return about('구성원', someone(body.member), '복구 키로 다시 등록했습니다');
    case 'team.create':
      return about('구성원', body.name, '팀을 만들었습니다');
    case 'team.rename':
      return about('구성원', body.name, '팀 이름을 바꿨습니다', `예전 이름: ${before}`);
    case 'team.delete':
      return about('구성원', before, '팀을 지웠습니다');
    case 'team.join':
      return about('구성원', someone(body.member), `${before}에 넣었습니다`);
    case 'team.leave':
      return about('구성원', someone(body.member), `${before}에서 뺐습니다`);
    case 'item.create':
      return about('비밀번호', itemName(body.item), '추가했습니다');
    case 'item.put':
      return about('비밀번호', itemName(body.item), body.password ? '새 비밀번호로 바꿨습니다' : '내용을 고쳤습니다');
    case 'item.access':
      return Object.entries(body.set).map(([who, level]) => {
        const name = who.startsWith('m:') ? someone(who.slice(2)) : (teamNames.get(who.slice(2)) ?? '');
        return { kind: '권한', target: itemName(body.item), text: level === 0 ? `${name}의 권한을 뺐습니다` : `${name}에게 ${LEVEL_NAMES[level]} 권한을 주었습니다` };
      });
    case 'item.trash':
      return about('비밀번호', itemName(body.item), '휴지통으로 옮겼습니다');
    case 'item.restore':
      return about('비밀번호', itemName(body.item), '휴지통에서 되살렸습니다');
    case 'item.erase':
      return about('비밀번호', itemName(body.item), '완전히 지웠습니다');
    default:
      return [];
  }
}
