/** 복구 키: 관리자가 모두 핸드폰을 잃었을 때 종이에 적어 둔 32글자로 다시 여는 길 */
import { freshFor } from './access.ts';
import { RECOVERY } from './changes.ts';
import type { VaultFile } from './container.ts';
import { type Identity, identityFromCode, newCode, newIdentity } from './crypto.ts';
import { BeomkeyError, must } from './errors.ts';
import { createLogin, loginRef, type PhoneKey } from './login.ts';
import { RECOVERY_CODE_LENGTH } from './settings.ts';
import { isPresent, type Member } from './state.ts';
import { type Clock, Vault } from './vault.ts';

const issue = (vaultId: string): { code: string; identity: Identity } => {
  const code = newCode(RECOVERY_CODE_LENGTH);
  return { code, identity: must(identityFromCode(code, RECOVERY_CODE_LENGTH, vaultId), 'badChange') };
};

/** 새 보관 파일을 만들고, 내 로그인 정보와 첫 복구 키를 넣는다. */
export function createVault(vaultName: string, myName: string, password: string, phone: PhoneKey, now: Clock): { vault: Vault; code: string } {
  if (!vaultName.trim()) throw new BeomkeyError('needVaultName');
  if (!myName.trim()) throw new BeomkeyError('needName');
  const identity = newIdentity();
  const vault = Vault.create(vaultName.trim(), myName.trim(), identity, now);
  const login = createLogin(vault.id, password, phone, { member: vault.me.id, seed: identity.seed });
  vault.change<'member.login'>({ do: 'member.login', member: vault.me.id, login: loginRef(login) });
  vault.addLogin(login);
  return { vault, code: renewRecovery(vault) };
}

/** 복구 키를 새로 만든다. 예전 복구 키로는 새 파일이 열리지 않는다. */
export function renewRecovery(vault: Vault): string {
  const { code, identity } = issue(vault.id);
  vault.change<'recovery.set'>({ do: 'recovery.set', recovery: { kemPk: identity.kemPk, signPk: identity.signPk } });
  return code;
}

export function openWithRecovery(file: VaultFile, code: string, now: Clock): Vault {
  const identity = identityFromCode(code, RECOVERY_CODE_LENGTH, file.header.vault);
  const vault = identity && Vault.open(file, identity, now);
  if (!vault || vault.me.id !== RECOVERY) throw new BeomkeyError('wrongRecovery');
  return vault;
}

/** 복구 키로 다시 등록할 수 있는 관리자 */
export const recoverable = (vault: Vault): Member[] =>
  [...vault.state.members.values()].filter((member) => member.role === 'admin' && isPresent(member) && member.status !== 'invited');

/** 관리자 한 명의 비밀번호와 핸드폰을 새로 등록하고, 쓴 복구 키 대신 새 복구 키를 돌려준다. */
export function recover(vault: Vault, memberId: string, password: string, phone: PhoneKey): string {
  const member = must(recoverable(vault).find((entry) => entry.id === memberId));
  const identity = newIdentity();
  const login = createLogin(vault.id, password, phone, { member: member.id, seed: identity.seed });
  const next = issue(vault.id);
  vault.unlockAll();
  vault.change<'member.recover'>({
    do: 'member.recover',
    member: member.id,
    keys: { kemPk: identity.kemPk, signPk: identity.signPk },
    login: loginRef(login),
    recovery: { kemPk: next.identity.kemPk, signPk: next.identity.signPk },
    fresh: freshFor(vault, member),
  });
  vault.addLogin(login);
  vault.me = { id: member.id, identity };
  return next.code;
}
