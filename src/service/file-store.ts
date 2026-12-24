/**
 * 공유 폴더의 보관 파일을 읽고 저장한다.
 *  - 새 파일을 다 쓴 뒤 바꿔치기해서, 도중에 끊겨도 원래 파일이 남는다.
 *  - 저장하기 직전에 그 사이 다른 사람이 바꾼 내용을 합친다.
 *  - 마지막으로 본 내용을 이 컴퓨터에도 암호문 그대로 두어, 파일이 옛것으로 바뀌어도 되살린다.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { decodeFile, encodeFile, type VaultFile } from '../core/container.ts';
import { checksum, equal } from '../core/crypto.ts';
import { BeomkeyError } from '../core/errors.ts';
import type { Vault } from '../core/vault.ts';
import type { DiskPort } from './ports.ts';

const LOCK_STALE_MS = 15_000;
const LOCK_TRIES = 20;
const LOCK_WAIT_MS = 100;
const REPLACE_TRIES = 5;

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const errorCode = (error: unknown): string => (error instanceof Error && 'code' in error ? String(error.code) : '');

export const nodeDisk: DiskPort = {
  read: async (path) => new Uint8Array(await readFile(path)),
  async stamp(path) {
    try {
      const { mtimeMs, size } = await stat(path);
      return `${mtimeMs}:${size}`;
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return null;
      throw error;
    }
  },
  async write(path, bytes) {
    await mkdir(dirname(path), { recursive: true });
    const file = await open(path, 'w');
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  },
  async replace(from, to) {
    // 동기화 프로그램이나 백신이 잠깐 잡고 있으면 조금 기다렸다 다시 한다.
    for (let tries = 0; ; tries += 1) {
      try {
        await rename(from, to);
        return;
      } catch (error) {
        if (tries >= REPLACE_TRIES || !['EPERM', 'EBUSY', 'EACCES'].includes(errorCode(error))) throw error;
        await pause(LOCK_WAIT_MS);
      }
    }
  },
  remove: (path) => rm(path, { force: true }),
  async lock(path) {
    try {
      await writeFile(path, String(process.pid), { flag: 'wx' });
      return true;
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error;
      // 공유 폴더의 시계가 앞서거나 뒤처져 있을 수 있어 차이의 크기로 본다.
      const age = Math.abs(Date.now() - (await stat(path).then((info) => info.mtimeMs, () => Date.now())));
      if (age > LOCK_STALE_MS) await unlink(path).catch(() => undefined);
      return false;
    }
  },
};

export class FileStore {
  readonly path: string;
  private readonly disk: DiskPort;
  private readonly copies: string;
  /** 마지막으로 읽거나 쓴 파일의 확인값과 표시. 바뀌었는지 보는 데 쓴다. */
  private seen: { sum: Uint8Array; stamp: string | null } | null = null;
  /** 마지막으로 이쪽이 저장한 내용. 이것과 같을 때만 합치지 않고 덮어쓴다. */
  private written: Uint8Array | null = null;

  constructor(path: string, disk: DiskPort, copies: string) {
    this.path = path;
    this.disk = disk;
    this.copies = copies;
  }

  /** 파일을 읽는다. 깨졌으면 알리고 파일은 건드리지 않는다. */
  read = async (): Promise<VaultFile> => (await this.load()).file;

  private async load(): Promise<{ file: VaultFile; sum: Uint8Array }> {
    const stamp = await this.disk.stamp(this.path).catch(() => null);
    let bytes: Uint8Array;
    try {
      bytes = await this.disk.read(this.path);
    } catch {
      throw new BeomkeyError('fileMissing');
    }
    const file = decodeFile(bytes);
    const sum = checksum(bytes);
    this.seen = { sum, stamp };
    return { file, sum };
  }

  /** 다른 사람이 바꿨으면 그 내용을, 아니면 null */
  async changed(): Promise<VaultFile | null> {
    const stamp = await this.disk.stamp(this.path).catch(() => null);
    if (stamp === null || stamp === this.seen?.stamp) return null;
    const before = this.seen?.sum;
    const { file, sum } = await this.load();
    return before && equal(before, sum) ? null : file;
  }

  /** 새 보관 파일. 같은 자리에 이미 있던 파일은 저장 창에서 바꾸겠다고 한 것이다. */
  create = (vault: Vault): Promise<void> => this.exclusively(() => this.write(vault));

  /** 그 사이 바뀐 내용을 합쳐 저장한다. */
  async save(vault: Vault): Promise<void> {
    // 이 컴퓨터의 사본에 먼저 남겨, 공유 폴더가 끊겨도 바꾼 것이 사라지지 않게 한다.
    await this.keep(vault, encodeFile(vault.toFile())).catch(() => undefined);
    await this.exclusively(async () => {
      if ((await this.disk.stamp(this.path)) !== null) await this.mergeLatest(vault);
      await this.write(vault);
    });
  }

  private async mergeLatest(vault: Vault): Promise<void> {
    const bytes = await this.disk.read(this.path);
    if (this.written && equal(checksum(bytes), this.written)) return;
    let file: VaultFile;
    try {
      file = decodeFile(bytes);
    } catch {
      // 저장하는 사이 깨진 파일이 놓였으면, 덮어쓰지 않고 멈춘다.
      throw new BeomkeyError('saveFailed');
    }
    vault.absorb(file);
  }

  private async write(vault: Vault): Promise<void> {
    const bytes = encodeFile(vault.toFile());
    const draft = `${this.path}.${randomUUID().slice(0, 8)}.tmp`;
    try {
      await this.disk.write(draft, bytes);
      const written = await this.disk.read(draft);
      if (!equal(checksum(written), checksum(bytes))) throw new BeomkeyError('saveFailed');
      await this.disk.replace(draft, this.path);
    } catch (error) {
      await this.disk.remove(draft).catch(() => undefined);
      throw error;
    }
    this.written = checksum(bytes);
    this.seen = { sum: this.written, stamp: await this.disk.stamp(this.path).catch(() => null) };
    await this.keep(vault, bytes).catch(() => undefined);
  }

  /** 두 컴퓨터가 같은 순간에 바꿔치기하지 않게 잠깐 자리를 잡는다. */
  private async exclusively(work: () => Promise<void>): Promise<void> {
    const lock = `${this.path}.lock`;
    try {
      let held = false;
      for (let tries = 0; tries < LOCK_TRIES && !held; tries += 1) {
        held = await this.disk.lock(lock);
        if (!held) await pause(LOCK_WAIT_MS);
      }
      if (!held) throw new BeomkeyError('saveFailed');
      try {
        await work();
      } finally {
        await this.disk.remove(lock).catch(() => undefined);
      }
    } catch (error) {
      throw error instanceof BeomkeyError ? error : new BeomkeyError('saveFailed');
    }
  }

  private copyPath = (vaultId: string): string => join(this.copies, `${vaultId}.beomkey`);
  private keep = (vault: Vault, bytes: Uint8Array): Promise<void> => this.disk.write(this.copyPath(vault.id), bytes);

  /** 이 컴퓨터에 남은 마지막 사본. 없거나 깨졌으면 null */
  async lastCopy(vaultId: string): Promise<VaultFile | null> {
    try {
      return decodeFile(await this.disk.read(this.copyPath(vaultId)));
    } catch {
      return null;
    }
  }

  /** 로그인하지 않은 채 가입 신청만 더한다. */
  async edit(change: (file: VaultFile) => VaultFile): Promise<void> {
    await this.exclusively(async () => {
      const bytes = encodeFile(change(await this.read()));
      const draft = `${this.path}.${randomUUID().slice(0, 8)}.tmp`;
      try {
        await this.disk.write(draft, bytes);
        await this.disk.replace(draft, this.path);
      } catch (error) {
        await this.disk.remove(draft).catch(() => undefined);
        throw error;
      }
      this.seen = null;
    });
  }
}
