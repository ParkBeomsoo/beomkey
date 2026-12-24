import { beforeEach, expect, test } from 'vitest';
import { person } from '../../src/core/changes.ts';
import { setAccess } from '../../src/core/access.ts';
import { addItem, readable, visibleItems } from '../../src/core/items.ts';
import { identityFrom } from '../../src/core/crypto.ts';
import { openLogin, type PhoneKey } from '../../src/core/login.ts';
import {
  approve,
  cancelInvite,
  changeLogin,
  checkMyLogin,
  createRequest,
  enroll,
  invite,
  openWithCode,
  readRequests,
  refuse,
  reissue,
  numberOf,
  resume,
  setRole,
  suspend,
} from '../../src/core/members.ts';
import { createVault, openWithRecovery, recover } from '../../src/core/recovery.ts';
import { DAY_MS } from '../../src/core/settings.ts';
import { Vault } from '../../src/core/vault.ts';
import { Clock, fields, newPhone, openAs, saved, tryOpen } from '../kit.ts';

const PASSWORD = 'office-pass-2026';
let clock: Clock;
let vault: Vault;
let paper: string;

beforeEach(() => {
  clock = new Clock();
  ({ vault, code: paper } = createVault('우리회사', '김서연', PASSWORD, newPhone(), clock.now));
});

/** 비밀번호와 핸드폰으로 여는 것까지 실제 길 그대로 */
function login(from: Vault, password: string, phone: PhoneKey): Vault | null {
  const file = saved(from);
  const slot = file.header.logins.find((entry) => entry.slot === phone.slot);
  const content = slot && openLogin(file.header.vault, slot, password, phone);
  return content ? Vault.open(file, identityFrom(content.seed), clock.now) : null;
}

/** 초대 키를 받아 가입한 사람 */
function join(name: string, phone: PhoneKey): Vault {
  const { code } = invite(vault, name, 'member', []);
  const { vault: theirs } = openWithCode(saved(vault), code, clock.now);
  enroll(theirs, PASSWORD, phone);
  vault.absorb(saved(theirs));
  return theirs;
}

test('초대 키로 가입하면 그 뒤로는 비밀번호와 핸드폰으로 열고, 키는 다시 쓰지 못한다', () => {
  const phone = newPhone();
  const { code } = invite(vault, '박도윤', 'member', []);
  expect(code).toMatch(/^(.{4}-){3}.{4}$/);
  const { vault: theirs, member } = openWithCode(saved(vault), code, clock.now);
  expect(theirs.nameOf(member.id)).toBe('박도윤');
  enroll(theirs, PASSWORD, phone);
  expect(login(theirs, PASSWORD, phone)?.nameOf(member.id)).toBe('박도윤');
  expect(login(theirs, 'wrong-password', phone)).toBeNull();
  expect(() => openWithCode(saved(theirs), code, clock.now)).toThrow('이미 쓴 키');
});

test('초대 키는 유효 기간이 끝나는 순간부터 쓸 수 없고, 파일에서도 그 열쇠가 빠진다', () => {
  const { code } = invite(vault, '박도윤', 'member', []);
  const file = saved(vault);
  clock.pass(3 * DAY_MS - 1);
  expect(openWithCode(file, code, clock.now).member.status).toBe('invited');
  clock.pass(1);
  expect(() => openWithCode(file, code, clock.now)).toThrow('유효 기간');
  expect(() => openWithCode(saved(vault), code, clock.now)).toThrow('유효 기간');
});

test('취소한 초대와 잘못 적은 키는 까닭이 다르다', () => {
  const { code, member } = invite(vault, '박도윤', 'member', []);
  cancelInvite(vault, member);
  expect(() => openWithCode(saved(vault), code, clock.now)).toThrow('취소된 키');
  expect(() => openWithCode(saved(vault), 'AAAA-BBBB-CCCC-DDDD', clock.now)).toThrow('키가 맞지 않습니다');
});

test('같은 이름의 구성원은 받지 않는다', () => {
  expect(() => invite(vault, ' 김서연 ', 'member', [])).toThrow('같은 이름');
  expect(() => invite(vault, ' ', 'member', [])).toThrow('이름을 넣어');
});

test('가입 신청은 승인해야 열리고, 신청한 사람과 관리자가 같은 확인 번호를 본다', () => {
  const phone = newPhone();
  const file = saved(vault);
  const { request, number } = createRequest(file, '오지훈', PASSWORD, phone, clock.now);
  vault.absorb({ ...file, header: { ...file.header, requests: [request] } });
  const [waiting] = readRequests(vault);
  if (!waiting) throw new Error('신청이 없습니다');
  expect(waiting.name).toBe('오지훈');
  expect(numberOf(vault, waiting.id)).toBe(number);
  expect(login(vault, PASSWORD, phone)).toBeNull();

  approve(vault, waiting.id, 'member', []);
  expect(readRequests(openAs(vault, vault.me.identity, clock))).toEqual([]);
  expect(login(vault, PASSWORD, phone)?.nameOf(waiting.id)).toBe('오지훈');
});

test('거절한 신청은 사라진다', () => {
  const file = saved(vault);
  const { request } = createRequest(file, '오지훈', PASSWORD, newPhone(), clock.now);
  vault.absorb({ ...file, header: { ...file.header, requests: [request] } });
  refuse(vault, request.id);
  expect(saved(vault).header.requests).toEqual([]);
});

test('정지하면 열리지 않고, 풀면 예전처럼 열린다', () => {
  const phone = newPhone();
  const id = join('박도윤', phone).me.id;
  suspend(vault, id);
  expect(saved(vault).header.logins.find((entry) => entry.slot === phone.slot)?.held).toBe(true);
  expect(login(vault, PASSWORD, phone)).toBeNull();
  resume(vault, id);
  expect(login(vault, PASSWORD, phone)?.me.id).toBe(id);
});

test('다시 등록하면 예전 핸드폰으로는 열리지 않고 권한은 그대로다', () => {
  const lost = newPhone();
  const member = join('박도윤', lost);
  const item = addItem(vault, fields('메일', 'still-here'), null);
  setAccess(vault, item, { [person(member.me.id)]: 2 });

  const { code } = reissue(vault, member.me.id);
  expect(login(vault, PASSWORD, lost)).toBeNull();
  expect(tryOpen(vault, member.me.identity, clock)).toBeNull();

  const phone = newPhone();
  const { vault: again } = openWithCode(saved(vault), code, clock.now);
  enroll(again, 'new-password-1', phone);
  const opened = login(again, 'new-password-1', phone);
  expect(opened && readable(opened, item).content.password).toBe('still-here');
});

test('관리자에서 내려온 사람은 남의 비밀번호를 열 수 없게 된다', () => {
  const member = join('박도윤', newPhone());
  setRole(vault, member.me.id, 'admin');
  const org = vault.state.org.id;
  expect(openAs(vault, member.me.identity, clock).orgPair(org)).not.toBeNull();
  setRole(vault, member.me.id, 'member');
  expect(vault.state.org.id).not.toBe(org);
  expect(openAs(vault, member.me.identity, clock).orgPair(vault.state.org.id)).toBeNull();
});

test('내 비밀번호와 핸드폰을 바꾸면 예전 것으로는 열리지 않는다', () => {
  const [old, next] = [newPhone(), newPhone()];
  const mine = join('박도윤', old);
  expect(() => checkMyLogin(mine, 'wrong-password', old)).toThrow('지금 비밀번호');
  expect(() => checkMyLogin(mine, PASSWORD, next)).toThrow('내가 등록한 핸드폰');
  checkMyLogin(mine, PASSWORD, old);
  changeLogin(mine, 'new-password-1', next);
  expect(login(mine, PASSWORD, old)).toBeNull();
  expect(login(mine, 'new-password-1', next)?.me.id).toBe(mine.me.id);
});

test('복구 키로 관리자를 다시 등록하면 모든 비밀번호가 그대로 열리고, 쓴 복구 키는 못 쓴다', () => {
  const item = addItem(vault, fields('메일', 'still-here'), null);
  const opened = openWithRecovery(saved(vault), paper, clock.now);
  const phone = newPhone();
  const nextPaper = recover(opened, vault.me.id, 'new-password-1', phone);
  const admin = login(opened, 'new-password-1', phone);
  expect(admin && visibleItems(admin).map((entry) => entry.id)).toEqual([item]);
  expect(admin && readable(admin, item).content.password).toBe('still-here');
  expect(() => openWithRecovery(saved(opened), paper, clock.now)).toThrow('복구 키가 맞지');
  expect(openWithRecovery(saved(opened), nextPaper, clock.now).me.id).toBe('recovery');
  expect(tryOpen(opened, vault.me.identity, clock)).toBeNull();
});
