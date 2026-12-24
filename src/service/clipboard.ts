/** 복사한 것을 정한 시간 뒤에 지운다. 그 사이 다른 것을 복사했으면 건드리지 않는다. */
import { hash } from '../core/crypto.ts';
import { b64 } from '../core/encoding.ts';
import type { ClipboardPort } from './ports.ts';

const print = (text: string): string => b64(hash(16, 'beomkey/clipboard', text));

export class ClipboardGuard {
  private readonly clipboard: ClipboardPort;
  private readonly now: () => number;
  /** 복사한 글 대신 지문만 기억한다. */
  private copied: { print: string; until: number } | null = null;

  constructor(clipboard: ClipboardPort, now: () => number) {
    this.clipboard = clipboard;
    this.now = now;
  }

  async copy(text: string, seconds: number): Promise<void> {
    await this.clipboard.write(text);
    this.copied = { print: print(text), until: this.now() + seconds * 1000 };
  }

  /** 시간이 되었으면 지운다. */
  async tick(): Promise<void> {
    if (this.copied && this.now() >= this.copied.until) await this.clear();
  }

  /** 프로그램을 끌 때는 기다리지 않고 지운다. */
  async clear(): Promise<void> {
    const copied = this.copied;
    this.copied = null;
    if (copied && print(await this.clipboard.read()) === copied.print) await this.clipboard.clear();
  }
}
