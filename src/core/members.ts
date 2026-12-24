/** 구성원: 초대·가입 신청·승인·정지·역할·핸드폰 다시 등록 */
import { freshFor } from './access.ts';
import type { PublicKeys, Role } from './changes.ts';
import type { JoinRequest, LoginSlot, VaultFile } from './container.ts';
import { confirmNumber, type Identity, identityFromCode, kemTag, newCode, newId, newIdentity, sealTo, unsealWith } from './crypto.ts';
import { fromUtf8, utf8 } from './encoding.ts';
import { BeomkeyError, must } from './errors.ts';
import { createLogin, loginRef, openLogin, type PhoneKey } from './login.ts';
import { DAY_MS, INVITE_CODE_LENGTH } from './settings.ts';
import { hasTeamName, isPresent, type Member } from './state.ts';
import { type Clock, Vault } from './vault.ts';

const publicKeys = ({ kemPk, signPk }: Identity): PublicKeys => ({ kemPk, signPk });

/* ── 이름 ── */

export const hasMemberName = (vault: Vault, name: string): boolean =>
  [...vault.state.members.values()].some((member) => isPresent(member) && vault.nameOf(member.id) === name);

/** 한 파일 안에서 사람과 팀의 이름은 서로 달라야 권한을 줄 때 헷갈리지 않는다. */
export function cleanMemberName(vault: Vault, name: string): string {
  const clean = name.trim();
  if (!clean) throw new BeomkeyError('needName');
  if (hasMemberName(vault, clean)) throw new BeomkeyError('sameMemberName');
  if (hasTeamName(vault.state, clean)) throw new BeomkeyError('sameTeamName');
  return clean;
}

/* ── 초대 키 ── */

export interface IssuedCode {
  member: string;
  code: string;
  until: number;
}

const issue = (vault: Vault): { code: string; keys: PublicKeys; until: number } => {
  const code = newCode(INVITE_CODE_LENGTH);
  const identity = must(identityFromCode(code, INVITE_CODE_LENGTH, vault.id), 'badChange');
  return { code, keys: publicKeys(identity), until: vault.now() + vault.state.times.inviteDays * DAY_MS };
};

export function invite(vault: Vault, name: string, role: Role, teams: string[]): IssuedCode {
  const clean = cleanMemberName(vault, name);
  const { code, keys, until } = issue(vault);
  const member = newId();
  vault.change<'member.invite'>({ do: 'member.invite', member, name: vault.addName(clean), role, teams, keys, until });
  return { member, code, until };
}

export function cancelInvite(vault: Vault, id: string): void {
  const member = must(vault.state.members.get(id));
  vault.change<'member.cancel'>({ do: 'member.cancel', member: id, fresh: freshFor(vault, member) });
}

/** 초대 키나 다시 등록 키로 파일을 연다. 아직 등록하지 않은 상태로 열린다. */
export function openWithCode(file: VaultFile, code: string, now: Clock): { vault: Vault; member: Member } {
  const identity = identityFromCode(code, INVITE_CODE_LENGTH, file.header.vault);
  if (!identity) throw new BeomkeyError('wrongKey');
  const vault = Vault.open(file, identity, now);
  const member = vault?.state.members.get(vault.me.id);
  if (!vault || !member) {
    const spent = file.header.spent[kemTag(identity.kemPk)];
    throw new BeomkeyError(spent === 'expired' ? 'keyExpired' : spent === 'used' ? 'keyUsed' : spent === 'cancelled' ? 'keyCancelled' : 'wrongKey');
  }
  if (now() >= (member.until ?? 0)) throw new BeomkeyError('keyExpired');
  return { vault, member };
}

/** 받은 키로 연 파일에 내 비밀번호와 핸드폰을 등록하고, 받은 키 대신 새 열쇠를 쓴다. */
export function enroll(vault: Vault, password: string, phone: PhoneKey): void {
  const identity = newIdentity();
  const login = createLogin(vault.id, password, phone, { member: vault.me.id, seed: identity.seed });
  vault.unlockAll();
  vault.change<'member.enroll'>({ do: 'member.enroll', member: vault.me.id, keys: publicKeys(identity), login: loginRef(login) });
  vault.addLogin(login);
  vault.me = { id: vault.me.id, identity };
}

/* ── 가입 신청 ── */

interface RequestContent {
  name: string;
  keys: PublicKeys;
  at: number;
}

const requestPurpose = (vaultId: string, id: string): string => `request:${vaultId}:${id}`;

const requestNumber = (vaultId: string, orgPk: string, keys: PublicKeys, name: string): string =>
  confirmNumber(vaultId, orgPk, keys.kemPk, keys.signPk, name);

/** 로그인하지 않은 사람이 파일에 남기는 가입 신청. 내용은 관리자만 읽는다. */
export function createRequest(file: VaultFile, name: string, password: string, phone: PhoneKey, now: Clock): { request: JoinRequest; number: string } {
  const clean = name.trim();
  if (!clean) throw new BeomkeyError('needName');
  const { vault, org } = file.header;
  const identity = newIdentity();
  const id = newId();
  const keys = publicKeys(identity);
  const content: RequestContent = { name: clean, keys, at: now() };
  return {
    request: {
      id,
      org: org.id,
      box: sealTo(org.pk, utf8(JSON.stringify(content)), requestPurpose(vault, id)),
      login: createLogin(vault, password, phone, { member: id, seed: identity.seed }),
    },
    number: requestNumber(vault, org.pk, keys, clean),
  };
}

export interface OpenRequest extends RequestContent {
  id: string;
  login: LoginSlot;
  orgPk: string;
}

/** 관리자가 읽을 수 있는 가입 신청 */
export function readRequests(vault: Vault): OpenRequest[] {
  return vault.requests().flatMap((request) => {
    const pair = vault.orgPair(request.org);
    const plain = pair && unsealWith(pair.kemSk, request.box, requestPurpose(vault.id, request.id));
    if (!pair || !plain) return [];
    return [{ ...(JSON.parse(fromUtf8(plain)) as RequestContent), id: request.id, login: request.login, orgPk: pair.kemPk }];
  });
}

const findRequest = (vault: Vault, id: string): OpenRequest => must(readRequests(vault).find((entry) => entry.id === id));

/** 신청한 사람의 화면에 뜬 것과 같아야 하는 확인 번호 */
export function numberOf(vault: Vault, requestId: string): string {
  const { orgPk, keys, name } = findRequest(vault, requestId);
  return requestNumber(vault.id, orgPk, keys, name);
}

export function approve(vault: Vault, requestId: string, role: Role, teams: string[]): string {
  const request = findRequest(vault, requestId);
  // 확인 번호에 이름이 들어 있어 관리자가 고쳐 줄 수 없다. 다른 이름으로 다시 신청받아야 한다.
  if (hasMemberName(vault, request.name) || hasTeamName(vault.state, request.name)) throw new BeomkeyError('sameRequestName');
  const name = vault.addName(request.name);
  vault.change<'member.admit'>({ do: 'member.admit', request: request.id, member: request.id, name, role, teams, keys: request.keys, login: loginRef(request.login) });
  vault.addLogin(request.login);
  return request.id;
}

export const refuse = (vault: Vault, requestId: string): void => void vault.change<'member.refuse'>({ do: 'member.refuse', request: requestId });

/* ── 정지·역할·다시 등록 ── */

export function suspend(vault: Vault, id: string): void {
  const member = must(vault.state.members.get(id));
  vault.change<'member.suspend'>({ do: 'member.suspend', member: id, fresh: freshFor(vault, member) });
}

export const resume = (vault: Vault, id: string): void => void vault.change<'member.resume'>({ do: 'member.resume', member: id });

export function setRole(vault: Vault, id: string, role: Role): void {
  const member = must(vault.state.members.get(id));
  if (member.role === role) return;
  const demoted = role === 'member';
  vault.change<'member.role'>({ do: 'member.role', member: id, role, ...(demoted ? { fresh: freshFor(vault, member) } : {}) });
}

/** 잃어버린 핸드폰 대신 쓸 다시 등록 키를 만들고, 예전 로그인 정보와 열쇠는 바로 못 쓰게 한다. */
export function reissue(vault: Vault, id: string): IssuedCode {
  const member = must(vault.state.members.get(id));
  const { code, keys, until } = issue(vault);
  vault.change<'member.reissue'>({ do: 'member.reissue', member: id, keys, until, fresh: freshFor(vault, member) });
  return { member: id, code, until };
}

/* ── 내 로그인 정보 ── */

/** 지금 쓰는 비밀번호와 핸드폰이 내 것이 맞는지 본다. */
export function checkMyLogin(vault: Vault, password: string, phone: PhoneKey): void {
  const login = must(vault.loginOf(must(vault.state.members.get(vault.me.id))));
  if (login.slot !== phone.slot) throw new BeomkeyError('notMyPhone');
  if (!openLogin(vault.id, login, password, phone)) throw new BeomkeyError('wrongCurrentPassword');
}

/** 새 로그인 정보로 바꾼다. 지금 것을 먼저 확인(checkMyLogin)한 뒤에 부른다. */
export function changeLogin(vault: Vault, password: string, phone: PhoneKey): void {
  const login = createLogin(vault.id, password, phone, { member: vault.me.id, seed: vault.me.identity.seed });
  vault.change<'member.login'>({ do: 'member.login', member: vault.me.id, login: loginRef(login) });
  vault.addLogin(login);
}
