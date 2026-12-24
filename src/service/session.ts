/** 지금 열려 있는 파일과 로그인 상태. 자동 잠금, 다른 사람의 변경 받기, 저장 실패 뒤 다시 저장을 맡는다. */
import { heal } from '../core/access.ts';
import type { LoginSlot, VaultFile } from '../core/container.ts';
import { identityFrom, wipe } from '../core/crypto.ts';
import { BeomkeyError, type ErrorCode, must } from '../core/errors.ts';
import { newPhoneHandle, openLogin, type PhoneKey, readPhoneHandle } from '../core/login.ts';
import { PHONE_WAIT_MS } from '../core/settings.ts';
import { addUsage, type UsageEntry } from '../core/usage-log.ts';
import { Vault } from '../core/vault.ts';
import type { LockReason } from '../shared/api.ts';
import { ClipboardGuard } from './clipboard.ts';
import { FileStore } from './file-store.ts';
import type { Ports } from './ports.ts';

/** 다른 사람이 저장했는지 보는 간격, 열람 기록을 모았다 쓰는 간격, 저장에 실패했을 때 다시 해 보는 간격 */
const WATCH_MS = 4_000;
const USAGE_MS = 30_000;
const RETRY_MS = 20_000;

export class Session {
  readonly ports: Ports;
  readonly clipboard: ClipboardGuard;
  store: FileStore | null = null;
  file: VaultFile | null = null;
  vault: Vault | null = null;
  lockedBy: LockReason = '';
  waiting: '' | 'login' | 'register' = '';
  recovery = '';
  saveError = '';

  private approved: { phone: PhoneKey; until: number } | null = null;
  private phoneWait: AbortController | null = null;
  private lastActive = 0;
  private usage: UsageEntry[] = [];
  private usageSince = 0;
  private lastWatch = 0;
  private lastTry = 0;
  private ticking = false;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

  constructor(ports: Ports) {
    this.ports = ports;
    this.clipboard = new ClipboardGuard(ports.clipboard, ports.now);
  }

  get phase(): 'start' | 'locked' | 'open' {
    if (!this.store) return 'start';
    return this.vault ? 'open' : 'locked';
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  changed(): void {
    for (const listener of this.listeners) listener();
  }

  /** 파일을 고치는 일은 한 번에 하나씩 한다. */
  inTurn<T>(work: () => Promise<T> | T): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  opened(): Vault {
    return must(this.vault, 'locked');
  }

  touch(): void {
    this.lastActive = this.ports.now();
  }

  /* ── 파일 ── */

  async open(path: string): Promise<void> {
    await this.close();
    const store = new FileStore(path, this.ports.disk, this.ports.copies);
    this.file = await store.read();
    this.store = store;
    this.lockedBy = '';
    await this.ports.recent.remember({ path, name: fileName(path) });
    this.changed();
  }

  async close(): Promise<void> {
    await this.lock('');
    this.forgetPhone();
    this.store = null;
    this.file = null;
    this.changed();
  }

  /** 프로그램을 끌 때: 복사한 비밀번호를 지우고 남은 기록을 저장한다. 저장은 오래 걸릴 수 있어 나중에 한다. */
  async quit(): Promise<void> {
    await this.clipboard.clear().catch(() => undefined);
    await this.close();
  }

  /** 로그인하기 전에 다룰 파일. 그 사이 바뀌었을 수 있어 늘 새로 읽는다. */
  async freshFile(): Promise<{ store: FileStore; file: VaultFile }> {
    const store = must(this.store, 'fileMissing');
    this.file = await store.read();
    return { store, file: this.file };
  }

  /* ── 핸드폰 ── */

  private async askPhone(ask: Parameters<Ports['phone']['ask']>[0]): Promise<PhoneKey> {
    this.phoneWait?.abort();
    const wait = new AbortController();
    this.phoneWait = wait;
    this.waiting = ask.kind;
    this.changed();
    try {
      const answer = await this.ports.phone.ask(ask, wait.signal);
      return must(readPhoneHandle(answer.handle, answer.prf), 'unknownPhone');
    } finally {
      if (this.phoneWait === wait) {
        this.phoneWait = null;
        this.waiting = '';
        this.changed();
      }
    }
  }

  cancelPhone(): void {
    this.phoneWait?.abort();
  }

  /** 핸드폰 승인. 방금 승인했으면 비밀번호를 다시 넣는 동안 그대로 쓴다. */
  async approvePhone(): Promise<PhoneKey> {
    if (this.approved && this.ports.now() < this.approved.until) return this.approved.phone;
    const phone = await this.askPhone({ kind: 'login', name: fileName(must(this.store).path) });
    this.approved = { phone, until: this.ports.now() + PHONE_WAIT_MS };
    return phone;
  }

  forgetPhone(): void {
    if (this.approved) wipe(this.approved.phone.secret);
    this.approved = null;
  }

  /** 새 핸드폰을 등록한다. 다시 등록하면 핸드폰에 예전 것과 나란히 보이므로 이름에 날짜를 붙인다. */
  registerPhone(vaultName: string, person: string): Promise<PhoneKey> {
    const day = new Date(this.ports.now()).toLocaleDateString('sv-SE');
    return this.askPhone({ kind: 'register', handle: newPhoneHandle(), name: `${vaultName} · ${person} (${day})` });
  }

  /* ── 로그인 ── */

  /** 비밀번호와 핸드폰이 모두 맞아야 열린다. 되살린 변경 수를 돌려준다. */
  async login(password: string): Promise<number> {
    await this.freshFile();
    const phone = await this.approvePhone();
    return this.inTurn(async () => {
      const { file } = await this.freshFile();
      const { login, waiting } = this.findLogin(file, phone);
      const content = openLogin(file.header.vault, login, password, phone);
      if (!content) throw new BeomkeyError(login.prf && !phone.prf ? 'phoneIncomplete' : 'wrongPassword');
      if (waiting) this.refuse('notApproved');
      if (login.held) this.refuse('suspended');
      const vault = Vault.open(file, identityFrom(content.seed), this.ports.now) ?? this.refuse('noAccess');
      return this.begin(vault, file);
    });
  }

  private refuse(code: ErrorCode): never {
    this.forgetPhone();
    throw new BeomkeyError(code);
  }

  private findLogin(file: VaultFile, phone: PhoneKey): { login: LoginSlot; waiting: boolean } {
    const known = file.header.logins.find((login) => login.slot === phone.slot);
    if (known) return { login: known, waiting: false };
    const request = file.header.requests.find((entry) => entry.login.slot === phone.slot);
    return request ? { login: request.login, waiting: true } : this.refuse('unknownPhone');
  }

  /**
   * 이 컴퓨터가 마지막으로 본 내용에 파일을 합친다. 빠진 변경은 되살아나고, 이미 접근을 잃은 사람이
   * 파일에 꾸며 넣은 변경은 걸러진다. 파일에 없던 변경 수를 함께 돌려준다.
   */
  private async recall(vault: Vault, file: VaultFile): Promise<{ vault: Vault; restored: number }> {
    const copy = await must(this.store).lastCopy(vault.id);
    if (!copy) return { vault, restored: 0 };
    try {
      const known = Vault.open(copy, vault.me.identity, this.ports.now);
      if (!known) return { vault, restored: vault.absorb(copy).added };
      const inFile = new Set(vault.state.accepted.map((entry) => entry.id));
      known.absorb(file);
      return { vault: known, restored: known.state.accepted.filter((entry) => !inFile.has(entry.id)).length };
    } catch {
      // 예전에 다른 사람이 쓰던 사본처럼 열 수 없는 것은 두고 넘어간다.
      return { vault, restored: 0 };
    }
  }

  /** 열린 파일로 일을 시작한다. file 을 주면 이 컴퓨터의 사본과 맞춰 보고, 되살린 변경 수를 돌려준다. */
  async begin(opened: Vault, file: VaultFile | null, mustSave = false): Promise<number> {
    const store = must(this.store);
    const { vault, restored } = file ? await this.recall(opened, file) : { vault: opened, restored: 0 };
    this.assertAccess(vault);
    const healed = heal(vault);
    if (mustSave) await store.save(vault);
    this.vault = vault;
    this.file = null;
    this.lockedBy = '';
    this.saveError = '';
    this.usage = [];
    this.forgetPhone();
    this.touch();
    this.lastWatch = this.ports.now();
    if (!mustSave && (restored > 0 || healed)) await this.save();
    this.changed();
    return restored;
  }

  /** 정지되거나 내보내졌으면 더 쓰지 못한다. */
  private assertAccess(vault: Vault): void {
    const status = vault.state.members.get(vault.me.id)?.status;
    if (status === 'suspended') throw new BeomkeyError('suspended');
    if (status !== 'active') throw new BeomkeyError('noAccess');
  }

  /* ── 저장 ── */

  /** 바꾼 것을 저장한다. 실패해도 바꾼 것은 잃지 않고, 다시 저장할 수 있게 까닭을 남긴다. */
  async save(): Promise<boolean> {
    const vault = this.opened();
    const store = must(this.store);
    this.lastTry = this.ports.now();
    try {
      this.moveUsage(vault);
      await store.save(vault);
      this.saveError = '';
    } catch (error) {
      if (isShutOut(error)) void this.lock('access');
      this.saveError = (error instanceof BeomkeyError ? error : new BeomkeyError('saveFailed')).message;
    }
    this.changed();
    return this.saveError === '';
  }

  /** 저장되어야만 뜻이 있는 일(까닭을 남기고 열기 등)에 쓴다. */
  async saveOrStop(): Promise<void> {
    if (!(await this.save())) throw new BeomkeyError('saveFailed');
  }

  note(entry: Omit<UsageEntry, 't'>): void {
    if (this.usage.length === 0) this.usageSince = this.ports.now();
    this.usage.push({ t: this.ports.now(), ...entry });
  }

  private moveUsage(vault: Vault): void {
    addUsage(vault, this.usage);
    this.usage = [];
  }

  async flushUsage(): Promise<void> {
    if (this.usage.length > 0) await this.save();
  }

  /* ── 잠그기 ── */

  /** 화면을 먼저 잠그고, 하던 저장이 끝난 뒤 남은 것을 저장하고 열쇠를 버린다. 파일을 고치는 중(inTurn 안)에는 기다리지 않고 부른다. */
  async lock(why: LockReason): Promise<void> {
    const { vault, store } = this;
    this.phoneWait?.abort();
    if (!vault) return;
    this.vault = null;
    this.recovery = '';
    this.lockedBy = why;
    this.changed();
    await this.inTurn(async () => {
      if ((this.usage.length > 0 || this.saveError !== '') && why !== 'access') {
        this.moveUsage(vault);
        // 여기서 저장하지 못해도 이 컴퓨터의 사본에 남아 다음에 열 때 되살아난다.
        await store?.save(vault).catch(() => undefined);
      }
      this.usage = [];
      this.saveError = '';
      for (const secret of [vault.me.identity.seed, vault.me.identity.kemSk, vault.me.identity.signSk]) wipe(secret);
    });
    this.changed();
  }

  /** 1초마다 부른다. 복사한 것 지우기와 자동 잠금은 저장이 늦어지고 있어도 제때 한다. */
  async tick(): Promise<void> {
    await this.clipboard.tick();
    const { vault } = this;
    if (!vault) return;
    if (this.ports.now() - this.lastActive >= vault.state.times.lockMinutes * 60_000) {
      await this.lock('idle');
      return;
    }
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.lookAround();
    } finally {
      this.ticking = false;
    }
  }

  private async lookAround(): Promise<void> {
    const now = this.ports.now();
    if (now - this.lastWatch >= WATCH_MS) {
      this.lastWatch = now;
      await this.inTurn(() => this.watch());
    }
    const waited = this.usage.length > 0 && now - this.usageSince >= USAGE_MS;
    const retry = this.saveError !== '' && now - this.lastTry >= RETRY_MS;
    if (waited || retry) await this.inTurn(async () => void (this.vault && (await this.save())));
  }

  /** 다른 사람이 저장한 내용을 받아온다. */
  private async watch(): Promise<void> {
    const vault = this.vault;
    if (!vault || !this.store) return;
    try {
      const file = await this.store.changed();
      if (!file) return;
      const { added, ahead } = vault.absorb(file);
      this.assertAccess(vault);
      const healed = heal(vault);
      if (ahead || healed) await this.save();
      else if (added > 0) this.changed();
    } catch (error) {
      // 잠깐 끊기거나 저장 중인 파일은 다음에 다시 본다.
      if (isShutOut(error)) void this.lock('access');
    }
  }
}

/** 다른 관리자가 정지·퇴사 처리해서 지금 파일을 더 열 수 없는지 */
const isShutOut = (error: unknown): boolean => error instanceof BeomkeyError && ['suspended', 'noAccess', 'copyLocked'].includes(error.code);

/** C:\공유\우리회사.beomkey → 우리회사 */
export const fileName = (path: string): string => (path.split(/[\\/]/).pop() ?? path).replace(/\.beomkey$/i, '');
