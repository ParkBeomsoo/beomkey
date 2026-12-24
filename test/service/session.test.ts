import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createApi } from '../../src/service/api.ts';
import type { Method, View } from '../../src/shared/api.ts';
import { Clock, type Desk, newDesk } from '../kit.ts';

const PASSWORD = 'office-pass-2026';
const EMPTY = { url: '', account: '', memo: '', team: '' };

interface Seat {
  desk: Desk;
  session: ReturnType<typeof createApi>['session'];
  do: (method: Method, ...args: unknown[]) => Promise<unknown>;
  view: () => Promise<View>;
}

let dir: string;
let path: string;
let clock: Clock;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'beomkey-session-'));
  await mkdir(join(dir, 'shared'));
  path = join(dir, 'shared', '우리회사.beomkey');
  clock = new Clock();
});
afterEach(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }));

/** 컴퓨터 한 대에 앉은 사람 */
function sit(name: string): Seat {
  const desk = newDesk(join(dir, 'shared'), join(dir, name), clock);
  desk.picks.vault = path;
  const { session, call } = createApi(desk.ports);
  const run = async (method: Method, ...args: unknown[]): Promise<unknown> => {
    const reply = await call(method, args);
    if (!reply.ok) throw new Error(reply.message);
    return reply.value;
  };
  return { desk, session, do: run, view: async () => (await run('view')) as View };
}

async function create(): Promise<Seat> {
  const admin = sit('admin');
  await admin.do('createVault', { name: '우리회사', myName: '김서연', password: PASSWORD });
  await admin.do('finishRecovery');
  return admin;
}

async function joinAs(admin: Seat, name: string): Promise<Seat> {
  const { code } = (await admin.do('invite', { name, team: '', role: '구성원' })) as { code: string };
  const seat = sit(name);
  await seat.do('openFile');
  await seat.do('checkKey', code);
  await seat.do('join', PASSWORD);
  return seat;
}

/** 다른 사람이 저장한 것을 받아올 만큼 시간이 지난다. */
async function later(seat: Seat, ms = 4_000): Promise<void> {
  clock.pass(ms);
  await seat.session.tick();
}

test('새 파일을 만들고 잠근 뒤, 비밀번호와 핸드폰으로 다시 연다', async () => {
  const admin = await create();
  expect(await admin.view()).toMatchObject({ phase: 'open', me: { name: '김서연', role: '관리자' }, recovery: '' });
  await admin.do('lock');
  expect(await admin.view()).toMatchObject({ phase: 'locked', lockedBy: 'button', me: null, items: [] });
  await expect(admin.do('login', 'wrong-password')).rejects.toThrow('비밀번호가 맞지 않습니다');
  await admin.do('login', PASSWORD);
  expect((await admin.view()).phase).toBe('open');
  // 핸드폰을 한 번 승인했으면, 비밀번호를 고쳐 넣을 때 다시 묻지 않는다.
  expect(admin.desk.phone.asked.map((ask) => ask.kind)).toEqual(['register', 'login']);
});

test('핸드폰을 기다리다 취소하면 열리지 않는다', async () => {
  const admin = await create();
  await admin.do('lock');
  admin.desk.phone.idle = true;
  const login = admin.do('login', PASSWORD);
  await expect.poll(async () => (await admin.view()).waiting).toBe('login');
  await admin.do('cancelPhone');
  await expect(login).rejects.toThrow('취소했습니다');
  expect(await admin.view()).toMatchObject({ phase: 'locked', waiting: '' });
});

test('쓰지 않은 지 5분이 되면 잠기고, 그 사이 쓰면 다시 센다', async () => {
  const admin = await create();
  clock.pass(299_999);
  await admin.session.tick();
  await admin.do('touch');
  clock.pass(299_999);
  await admin.session.tick();
  expect((await admin.view()).phase).toBe('open');
  clock.pass(1);
  await admin.session.tick();
  expect(await admin.view()).toMatchObject({ phase: 'locked', lockedBy: 'idle' });
});

test('다른 사람이 저장한 내용이 저절로 들어오고, 정지되면 열려 있던 화면도 잠긴다', async () => {
  const admin = await create();
  const member = await joinAs(admin, '박도윤');
  await later(admin);
  expect((await admin.view()).members.map((entry) => entry.name)).toEqual(['김서연', '박도윤']);
  const id = (await member.view()).me?.id;
  await admin.do('suspend', id);
  await later(member);
  expect(await member.view()).toMatchObject({ phase: 'locked', lockedBy: 'access' });
  await expect(member.do('login', PASSWORD)).rejects.toThrow('일시 정지된 계정');
});

test('저장하지 못하면 바꾼 것을 지닌 채 알리고, 연결되면 다시 저장한다', async () => {
  const admin = await create();
  admin.desk.offline.now = true;
  await admin.do('addItem', { ...EMPTY, name: '새 계정', password: 'Nw7-qK2m-Zr9x' });
  let view = await admin.view();
  expect(view.saveError).toContain('저장하지 못했습니다');
  expect(view.items.map((item) => item.name)).toEqual(['새 계정']);
  admin.desk.offline.now = false;
  await admin.do('retrySave');
  view = await admin.view();
  expect(view.saveError).toBe('');
});

test('파일이 옛것으로 바뀌면 이 컴퓨터의 사본에서 되살린다', async () => {
  const admin = await create();
  const old = await readFile(path);
  await admin.do('addItem', { ...EMPTY, name: '새 계정', password: 'Nw7-qK2m-Zr9x' });
  await admin.do('lock');
  await writeFile(path, old);
  expect(await admin.do('login', PASSWORD)).toContain('되살렸습니다');
  expect((await admin.view()).items.map((item) => item.name)).toEqual(['새 계정']);
  const other = sit('다른 컴퓨터');
  other.desk.phone.handle = admin.desk.phone.handle;
  await other.do('openFile');
  await other.do('login', PASSWORD);
  expect((await other.view()).items).toHaveLength(1);
});

test('갈라진 사본을 합치면 양쪽에서 더한 것이 모두 남는다', async () => {
  const admin = await create();
  const copy = join(dir, '사본.beomkey');
  await copyFile(path, copy);
  await admin.do('addItem', { ...EMPTY, name: '원본에서 추가', password: 'pw-1-original' });
  await admin.do('lock');
  const other = sit('다른 컴퓨터');
  other.desk.phone.handle = admin.desk.phone.handle;
  other.desk.picks.vault = copy;
  await other.do('openFile');
  await other.do('login', PASSWORD);
  await other.do('addItem', { ...EMPTY, name: '사본에서 추가', password: 'pw-2-copied' });
  await admin.do('login', PASSWORD);
  admin.desk.picks.copy = copy;
  expect(await admin.do('mergeCopy')).toBe(1);
  expect((await admin.view()).items.map((item) => item.name)).toEqual(['사본에서 추가', '원본에서 추가']);
});

test('화면으로 가는 목록에는 비밀번호가 들어 있지 않고, 관리자 정보는 구성원에게 가지 않는다', async () => {
  const admin = await create();
  await admin.do('addItem', { ...EMPTY, name: '와이파이', password: 'wifi-secret-77', team: 'all' });
  const member = await joinAs(admin, '박도윤');
  const view = await member.view();
  expect(view.items.map((item) => item.name)).toEqual(['와이파이']);
  expect(JSON.stringify(view)).not.toContain('wifi-secret-77');
  expect([view.members, view.invites, view.requests]).toEqual([[], [], []]);
  await expect(member.do('log')).rejects.toThrow('관리자만');
  await expect(member.do('exportCsv')).rejects.toThrow('관리자만');
  expect(await member.do('showPassword', view.items[0]?.id)).toBe('wifi-secret-77');
});

test('까닭을 남긴 기록이 저장된 뒤에만 인수인계용으로 열린다', async () => {
  const admin = await create();
  const member = await joinAs(admin, '이하은');
  const id = await member.do('addItem', { ...EMPTY, name: '급여 시스템', password: 'pay-roll-1' });
  await later(admin);
  await expect(admin.do('openForHandover', id, ' ')).rejects.toThrow('까닭을 적어');
  admin.desk.offline.now = true;
  await expect(admin.do('openForHandover', id, '휴가 중 문의')).rejects.toThrow('저장하지 못했습니다');
  admin.desk.offline.now = false;
  expect(await admin.do('openForHandover', id, '휴가 중 문의')).toMatchObject({ password: 'pay-roll-1' });
  const log = (await admin.do('log')) as { target: string; note: string }[];
  expect(log).toContainEqual(expect.objectContaining({ target: '급여 시스템', note: '까닭: 휴가 중 문의' }));
});

test('비밀번호와 핸드폰을 바꾸면 새것으로만 열린다', async () => {
  const admin = await create();
  await admin.do('changePassword', { current: PASSWORD, next: 'seoyeon-new-2026' });
  const old = admin.desk.phone.handle;
  await admin.do('changePhone', 'seoyeon-new-2026');
  await admin.do('lock');
  await admin.do('login', 'seoyeon-new-2026');
  await admin.do('lock');
  admin.desk.phone.handle = old;
  await expect(admin.do('login', 'seoyeon-new-2026')).rejects.toThrow('등록되지 않은 핸드폰');
});
