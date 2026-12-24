/** 시험에서 함께 쓰는 준비물: 멈춘 시계, 핸드폰, 구성원이 든 보관 파일 */
import { join } from 'node:path';
import type { LoginRef, Role } from '../src/core/changes.ts';
import { decodeFile, encodeFile, type VaultFile } from '../src/core/container.ts';
import { type Identity, newId, newIdentity, random } from '../src/core/crypto.ts';
import { b64 } from '../src/core/encoding.ts';
import { BeomkeyError } from '../src/core/errors.ts';
import type { ItemFields } from '../src/core/items.ts';
import { newPhoneHandle, type PhoneKey, readPhoneHandle } from '../src/core/login.ts';
import { Vault } from '../src/core/vault.ts';
import { nodeDisk } from '../src/service/file-store.ts';
import type { PhoneAnswer, PhoneAsk, PhonePort, Ports, RecentFile } from '../src/service/ports.ts';

export const START = Date.parse('2026-12-22T10:00:00+09:00');

/** 손으로 돌리는 시계 */
export class Clock {
  time = START;
  now = (): number => this.time;
  pass(ms: number): void {
    this.time += ms;
  }
}

export const newPhone = (): PhoneKey => readPhoneHandle(newPhoneHandle(), null) as PhoneKey;

export const fields = (name: string, password = `pw-${name}-9Kx!v2`): ItemFields => ({ name, url: '', account: `${name}@example.com`, password, memo: '' });

const noLogin = (): LoginRef => ({ slot: b64(random(16)), hash: '' });

export interface Seat {
  id: string;
  identity: Identity;
}

/** 관리자 한 명이 있는 보관 파일. 느린 비밀번호 계산은 하지 않는다. */
export function newVault(clock: Clock): Vault {
  return Vault.create('우리회사', '김서연', newIdentity(), clock.now);
}

/** 로그인 정보 없이 구성원을 바로 넣는다. */
export function seat(vault: Vault, name: string, teams: string[] = [], role: Role = 'member'): Seat {
  const identity = newIdentity();
  const id = newId();
  const { kemPk, signPk } = identity;
  vault.change<'member.admit'>({ do: 'member.admit', request: id, member: id, name: vault.addName(name), role, teams, keys: { kemPk, signPk }, login: noLogin() });
  return { id, identity };
}

/** 저장한 파일을 다시 읽은 것 */
export const saved = (vault: Vault): VaultFile => decodeFile(encodeFile(vault.toFile()));

export function openAs(from: Vault | VaultFile, who: Seat | Identity, clock: Clock): Vault {
  const vault = tryOpen(from, who, clock);
  if (!vault) throw new Error('열리지 않는 파일입니다');
  return vault;
}

export const tryOpen = (from: Vault | VaultFile, who: Seat | Identity, clock: Clock): Vault | null =>
  Vault.open(from instanceof Vault ? saved(from) : from, 'identity' in who ? who.identity : who, clock.now);

/** 사람 손에 든 핸드폰. 등록한 패스키를 기억하고, 승인하면 그 안의 값을 돌려준다. */
export class Phone implements PhonePort {
  handle: Uint8Array | null = null;
  /** 승인하지 않고 두고 있는 동안 true */
  idle = false;
  asked: PhoneAsk[] = [];

  async ask(ask: PhoneAsk, signal: AbortSignal): Promise<PhoneAnswer> {
    this.asked.push(ask);
    if (this.idle) await new Promise((_, stop) => signal.addEventListener('abort', () => stop(new BeomkeyError('phoneCancelled'))));
    if (ask.kind === 'register') this.handle = ask.handle.slice();
    return { handle: (this.handle ?? newPhoneHandle()).slice(), prf: null };
  }
}

export interface Desk {
  ports: Ports;
  clock: Clock;
  phone: Phone;
  /** 지금 클립보드에 있는 글 */
  clipboard: { text: string };
  /** 파일 고르기 창에서 고를 것 */
  picks: { vault: string | null; copy: string | null; csv: string | null; save: string | null };
  /** 공유 폴더가 끊긴 것처럼 저장이 실패하게 한다 */
  offline: { now: boolean };
}

/** 컴퓨터 한 대. folder 는 공유 폴더, own 은 그 컴퓨터의 사본을 두는 곳 */
export function newDesk(folder: string, own: string, clock = new Clock()): Desk {
  const phone = new Phone();
  const clipboard = { text: '' };
  const offline = { now: false };
  const picks: Desk['picks'] = { vault: null, copy: null, csv: null, save: null };
  const recent: RecentFile[] = [];
  const refuse = (path: string): void => {
    if (offline.now && path.startsWith(folder)) throw new Error('공유 폴더에 연결할 수 없습니다');
  };
  const ports: Ports = {
    now: clock.now,
    phone,
    clipboard: {
      write: async (text) => void (clipboard.text = text),
      read: async () => clipboard.text,
      clear: async () => void (clipboard.text = ''),
    },
    dialogs: {
      openVault: async () => picks.vault,
      newVault: async (name) => picks.vault ?? join(folder, `${name}.beomkey`),
      openCopy: async () => picks.copy,
      openCsv: async () => picks.csv,
      saveCsv: async () => picks.save,
    },
    disk: {
      ...nodeDisk,
      write: async (path, bytes) => (refuse(path), nodeDisk.write(path, bytes)),
      lock: async (path) => (refuse(path), nodeDisk.lock(path)),
    },
    recent: {
      list: async () => recent,
      remember: async (file) => void recent.splice(0, recent.length, file, ...recent.filter((old) => old.path !== file.path)),
    },
    copies: own,
  };
  return { ports, clock, phone, clipboard, picks, offline };
}
