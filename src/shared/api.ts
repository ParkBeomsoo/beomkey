/** 화면과 프로그램 안쪽이 주고받는 요청과 응답의 모양. 비밀번호는 '보기'를 눌렀을 때만 화면으로 간다. */

import type { GeneratorOptions, Times } from '../core/settings.ts';

export { ALL_TEAM_NAME } from '../core/settings.ts';

export type LevelName = '보기' | '수정' | '관리';
export type RoleName = '관리자' | '구성원';
export const LEVEL_NAMES: readonly LevelName[] = ['보기', '수정', '관리'];
export const ROLE_NAMES: readonly RoleName[] = ['구성원', '관리자'];

export interface HolderView {
  /** 'm:사람' 또는 't:팀' */
  who: string;
  name: string;
  kind: 'person' | 'team';
  level: LevelName;
  /** 사람이면 속한 팀 */
  team: string;
  /** 나이거나, 내가 들어 있는 팀 */
  mine: boolean;
}

export interface RivalView {
  id: string;
  by: string;
  at: number;
  name: string;
  url: string;
  account: string;
  memo: string;
  changedAt: number;
}

export interface ItemView {
  id: string;
  name: string;
  url: string;
  account: string;
  memo: string;
  /** 묶어 보는 폴더. 없으면 빈칸 */
  folder: string;
  /** 목록에 보일 대표 팀. 없으면 빈칸 */
  team: string;
  level: LevelName;
  /** 새 비밀번호로 바꿔야 하는 까닭. 없으면 빈칸 */
  rotate: string;
  changedAt: number;
  past: { from: number; until: number }[];
  holders: HolderView[];
  rivals: RivalView[];
}

export interface TrashView {
  id: string;
  name: string;
  at: number;
  by: string;
}

export interface PersonView {
  id: string;
  name: string;
  team: string;
  me: boolean;
}

export interface HeldView {
  id: string;
  name: string;
  level: LevelName;
  /** 팀이 아니라 이 사람이 직접 관리해서, 퇴사할 때 넘겨받을 사람을 정해야 하는지 */
  toGive: boolean;
  /** 보고 있는 나도 볼 수 있는지 */
  mine: boolean;
}

export interface MemberView extends PersonView {
  role: RoleName;
  status: '사용 중' | '정지' | '다시 등록 중' | '퇴사';
  since: number;
  leftAt: number | null;
  /** 관리자가 이 사람뿐인지 */
  lastAdmin: boolean;
  /** 볼 수 있는 비밀번호 */
  held: HeldView[];
}

export interface InviteView {
  id: string;
  name: string;
  team: string;
  role: RoleName;
  until: number;
}

export interface RequestView {
  id: string;
  name: string;
  at: number;
}

export interface TeamView {
  id: string;
  name: string;
  members: string[];
  items: number;
}

export interface RecentView {
  path: string;
  name: string;
}

export type LockReason = '' | 'button' | 'idle' | 'access';

export interface View {
  /** 이 상태를 읽은 시각 */
  now: number;
  phase: 'start' | 'locked' | 'open';
  recent: RecentView[];
  file: RecentView | null;
  lockedBy: LockReason;
  /** 핸드폰을 기다리는 중이면 무엇을 기다리는지 */
  waiting: '' | 'login' | 'register';
  /** 아직 적어 두었다고 하지 않은 복구 키 */
  recovery: string;
  /** 저장하지 못한 변경이 있으면 까닭 */
  saveError: string;
  me: { id: string; name: string; role: RoleName; team: string } | null;
  times: Times;
  items: ItemView[];
  trash: TrashView[];
  people: PersonView[];
  teams: TeamView[];
  /** 아래는 관리자에게만 채워진다 */
  members: MemberView[];
  invites: InviteView[];
  requests: RequestView[];
}

export interface ItemInput {
  name: string;
  url: string;
  account: string;
  password: string;
  memo: string;
  folder: string;
}

/** 폴더에 든 것들을 한꺼번에 바꾼 결과 */
export interface FolderResultView {
  changed: number;
  /** 권한이 모자라 그대로 둔 개수 */
  skipped: number;
}

export interface FoundView {
  id: string;
  name: string;
  account: string;
  team: string;
  changedAt: number;
}

export interface CheckView {
  rotate: FoundView[];
  weak: FoundView[];
  reused: FoundView[][];
  old: FoundView[];
}

export type LogKind = '열람' | '권한' | '구성원' | '비밀번호' | '설정';
export const LOG_KINDS: readonly LogKind[] = ['열람', '권한', '구성원', '비밀번호', '설정'];

export interface LogView {
  id: string;
  at: number;
  who: string;
  kind: LogKind;
  target: string;
  text: string;
  note: string;
}

export interface GivenKeyView {
  kind: 'invite' | 'reissue';
  name: string;
  team: string;
  role: RoleName;
}

export interface IssuedKeyView {
  name: string;
  code: string;
  days: number;
}

export interface ImportView {
  names: string[];
  skipped: { line: number; why: string }[];
}

export interface Api {
  view(): View;
  touch(): void;

  openFile(): boolean;
  openRecent(path: string): void;
  closeFile(): void;
  createVault(input: { name: string; myName: string; password: string }): boolean;
  finishRecovery(): void;
  /** 되살린 변경이 있으면 알림 문구를 돌려준다. */
  login(password: string): string;
  cancelPhone(): void;
  lock(): void;
  checkKey(code: string): GivenKeyView;
  join(password: string): void;
  requestJoin(input: { name: string; password: string }): string;
  checkRecovery(code: string): PersonView[];
  recover(input: { member: string; password: string }): void;
  retrySave(): void;

  showPassword(id: string): string;
  showPast(id: string, index: number): string;
  copyPassword(id: string): number;
  copyAccount(id: string): void;
  copyKey(code: string): void;
  addItem(input: ItemInput & { team: string }): string;
  editItem(id: string, input: ItemInput): void;
  trashItem(id: string): void;
  restoreItem(id: string): void;
  eraseItem(id: string): void;
  pickVersion(id: string, version: string): void;
  setAccess(id: string, changes: { who: string; level: LevelName | '' }[]): void;
  /** 폴더 이름을 바꾼다. 빈 이름이면 폴더를 풀어 안의 것들을 폴더 없이 둔다. */
  renameFolder(from: string, to: string): FolderResultView;
  /** 폴더에 든 것 가운데 내가 관리하는 것 모두에 같은 권한을 준다. */
  setFolderAccess(folder: string, changes: { who: string; level: LevelName | '' }[]): FolderResultView;
  generate(options: GeneratorOptions): string;

  invite(input: { name: string; team: string; role: RoleName }): IssuedKeyView;
  cancelInvite(id: string): void;
  /** 신청한 사람의 화면에 뜬 번호와 맞춰 볼 확인 번호 */
  requestNumber(id: string): string;
  approve(id: string, team: string): void;
  reject(id: string): void;
  setRole(id: string, role: RoleName): void;
  suspend(id: string): void;
  resume(id: string): void;
  reissue(id: string): IssuedKeyView;
  openForHandover(id: string, reason: string): { name: string; url: string; account: string; password: string; memo: string };
  /** 교체해야 할 비밀번호의 이름들 */
  offboard(id: string, give: Record<string, string>): string[];

  createTeam(name: string): void;
  renameTeam(id: string, name: string): void;
  deleteTeam(id: string): void;
  setTeamMember(id: string, member: string, inTeam: boolean): void;

  check(): CheckView;
  log(): LogView[];
  setTimes(times: Times): void;
  pickImport(): ImportView | null;
  confirmImport(team: string): number;
  exportCsv(): number | null;
  mergeCopy(): number | null;
  changePassword(input: { current: string; next: string }): void;
  changePhone(current: string): void;
  renewRecovery(): void;
}

export type Method = keyof Api;

export type Reply = { ok: true; value: unknown } | { ok: false; code: string; message: string };

/** preload 가 화면에 열어 주는 것 전부 */
export interface Bridge {
  call(method: Method, args: unknown[]): Promise<Reply>;
  /** 상태가 바뀌면 부른다. 돌려준 함수를 부르면 그만 듣는다. */
  onChange(listener: () => void): () => void;
}
