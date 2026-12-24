import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { addItem } from '../../src/core/items.ts';
import { FileStore, nodeDisk } from '../../src/service/file-store.ts';
import type { DiskPort } from '../../src/service/ports.ts';
import { Clock, fields, newVault, openAs, seat } from '../kit.ts';

let dir: string;
let path: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'beomkey-store-'));
  await mkdir(join(dir, 'shared'));
  path = join(dir, 'shared', '우리회사.beomkey');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const store = (owner: string, disk: DiskPort = nodeDisk): FileStore => new FileStore(path, disk, join(dir, owner));

test('두 사람이 같은 파일에 이어서 저장해도 둘 다 남는다', async () => {
  const clock = new Clock();
  const vault = newVault(clock);
  const theirs = openAs(vault, seat(vault, '박도윤'), clock);
  const [mine, other] = [store('a'), store('b')];
  await mine.create(vault);
  await other.read();
  addItem(vault, fields('내 것'), null);
  addItem(theirs, fields('남의 것'), null);
  await mine.save(vault);
  expect(await other.changed()).not.toBeNull();
  await other.save(theirs);
  expect(theirs.state.items.size).toBe(2);
  expect(await other.changed()).toBeNull();
  expect(await readdir(join(dir, 'shared'))).toEqual(['우리회사.beomkey']);
});

test('저장하다가 끊기면 원래 파일이 그대로 남고, 다시 저장할 수 있다', async () => {
  const clock = new Clock();
  const vault = newVault(clock);
  await store('a').create(vault);
  const before = await readFile(path);
  let broken = true;
  const flaky: DiskPort = {
    ...nodeDisk,
    async replace(from, to) {
      if (broken && to === path) throw new Error('연결이 끊겼습니다');
      await nodeDisk.replace(from, to);
    },
  };
  const mine = store('a', flaky);
  await mine.read();
  addItem(vault, fields('새 계정'), null);
  await expect(mine.save(vault)).rejects.toThrow('저장하지 못했습니다');
  expect(await readFile(path)).toEqual(before);
  expect(await readdir(join(dir, 'shared'))).toEqual(['우리회사.beomkey']);
  // 공유 폴더에 쓰지 못한 변경도 이 컴퓨터의 사본에는 남아 있다.
  const copy = await mine.lastCopy(vault.id);
  expect(copy && openAs(copy, vault.me.identity, clock).state.items.size).toBe(1);
  broken = false;
  await mine.save(vault);
  expect(openAs(await store('b').read(), vault.me.identity, clock).state.items.size).toBe(1);
});

test('깨진 파일은 까닭을 알리고, 그 위에 저장하지 않는다', async () => {
  const vault = newVault(new Clock());
  const mine = store('a');
  await mine.create(vault);
  const half = (await readFile(path)).subarray(0, 300);
  await writeFile(path, half);
  await expect(store('b').read()).rejects.toThrow('파일이 깨져서');
  await expect(mine.save(vault)).rejects.toThrow('저장하지 못했습니다');
  expect(await readFile(path)).toEqual(half);
  await expect(new FileStore(join(dir, '없는 파일'), nodeDisk, dir).read()).rejects.toThrow('파일을 찾을 수 없습니다');
});
