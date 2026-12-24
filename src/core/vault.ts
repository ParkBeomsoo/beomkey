/** 열린 보관 파일 하나. 열쇠를 풀고, 변경을 쌓고, 저장할 바이트를 만든다. */
import { ALL_TEAM, type Change, type ChangeBody, type ChangeData, type ChangeKind, type ChangeOf, readChange, RECOVERY, signChange } from './changes.ts';
import { blobId, type Body, type Header, type JoinRequest, type LoginSlot, openBody, sealBody, type SpentWhy, type VaultFile } from './container.ts';
import { hash, type Identity, identityFrom, kemTag, keyId, newId, newKey, random, seal, unseal, unwrapKey, wrapKey } from './crypto.ts';
import { b64, canonical, framed, fromB64, fromUtf8, utf8 } from './encoding.ts';
import { BeomkeyError, must } from './errors.ts';
import { loginHash } from './login.ts';
import { evaluate, mergeBodies, mergeLogins, mergeRequests, mergeWraps, settleChanges } from './merge.ts';
import { check } from './rules.ts';
import { DEFAULT_TIMES, DEPARTED_NAME_YEARS, FORMAT_VERSION } from './settings.ts';
import { apply, isKeyed, isPresent, liveItems, type Member, type State } from './state.ts';
import { dropReplaced } from './usage-log.ts';

export type Clock = () => number;

/** '전 직원'에게 준 열쇠는 몸을 연 사람이면 누구나 쓸 수 있으므로 감싸지 않고 넣는다. */
const OPEN_TAG = 'all';

/** 열쇠 이름표 → 받는 쪽 이름표 → 받는 쪽 공개 열쇠 */
type Recipients = Map<string, Map<string, string>>;

export class Vault {
  readonly id: string;
  readonly now: Clock;
  state: State;
  me: { id: string; identity: Identity };
  private body: Body;
  private vaultWraps: Body['wraps'];
  private logins: LoginSlot[];
  private requestList: JoinRequest[];
  private readonly ring = new Map<string, Uint8Array>();
  private readonly pairs = new Map<string, Identity>();
  private readonly resolving = new Set<string>();

  private constructor(id: string, now: Clock, me: Vault['me'], body: Body, header: Pick<Header, 'key' | 'wraps' | 'logins' | 'requests'>, state: State) {
    this.id = id;
    this.now = now;
    this.me = me;
    this.body = body;
    this.vaultWraps = { [header.key]: header.wraps };
    this.logins = header.logins;
    this.requestList = header.requests;
    this.state = state;
  }

  /** 새 보관 파일. 만든 사람이 첫 관리자가 된다. */
  static create(vaultName: string, myName: string, identity: Identity, now: Clock): Vault {
    const vaultKey = newKey();
    const orgSeed = newKey();
    const memberId = newId();
    const name = nameBlob(myName);
    const body: ChangeBody = {
      do: 'vault.create',
      name: vaultName,
      member: { id: memberId, name: blobId(name), kemPk: identity.kemPk, signPk: identity.signPk },
      vaultKey: keyId(vaultKey),
      org: { id: keyId(orgSeed), pk: identityFrom(orgSeed).kemPk },
      times: DEFAULT_TIMES,
      p: [],
      by: memberId,
      at: now(),
    };
    const first = signChange('', body, identity);
    const vault = new Vault(
      first.id,
      now,
      { id: memberId, identity },
      { changes: [first], blobs: { [blobId(name)]: b64(name) }, wraps: {}, usage: [], vaultKeys: { [keyId(vaultKey)]: b64(vaultKey) } },
      { key: keyId(vaultKey), wraps: {}, logins: [], requests: [] },
      evaluate(first.id, [first]),
    );
    vault.hold(orgSeed);
    return vault;
  }

  /** 열쇠 한 벌로 파일을 연다. 이 열쇠 앞으로 감싼 것이 없으면 null */
  static open(file: VaultFile, identity: Identity, now: Clock): Vault | null {
    const { header } = file;
    const box = header.wraps[kemTag(identity.kemPk)];
    const key = box ? unwrapKey(identity.kemSk, box, header.key) : null;
    const body = key && openBody(file, key);
    if (!key || !body) return null;
    body.vaultKeys[header.key] = b64(key);
    const state = evaluate(header.vault, body.changes);
    const mine = [...state.members.values()].find((member) => member.keys.kemPk === identity.kemPk);
    const id = mine?.id ?? (state.recovery.kemPk === identity.kemPk ? RECOVERY : null);
    return id ? new Vault(header.vault, now, { id, identity }, body, header, state) : null;
  }

  /* ── 변경 ── */

  /** 규칙에 맞으면 서명해 쌓는다. */
  change<K extends ChangeKind>(data: ChangeOf<K>): string {
    const body = { ...(data as ChangeData), p: this.state.heads, by: this.me.id, at: this.now() } as ChangeBody;
    const refused = check(this.state, body);
    if (refused) throw new BeomkeyError(refused);
    return this.push(signChange(this.id, body, this.me.identity), body);
  }

  private push(change: Change, body: ChangeBody): string {
    this.body.changes.push(change);
    apply(this.state, change.id, body);
    return change.id;
  }

  /* ── 조각과 이름 ── */

  addBlob(bytes: Uint8Array): string {
    const id = blobId(bytes);
    this.body.blobs[id] = b64(bytes);
    return id;
  }

  addName = (name: string): string => this.addBlob(nameBlob(name));

  /** 이름. 퇴사하고 3년이 지났으면 조각이 남아 있어도 읽지 않는다. */
  nameOf(memberId: string): string | null {
    const member = this.state.members.get(memberId);
    if (!member || isForgotten(member, this.now())) return null;
    const blob = this.body.blobs[member.name];
    return blob ? (JSON.parse(fromUtf8(fromB64(blob))) as { name: string }).name : null;
  }

  sealItem = (itemId: string, key: Uint8Array, content: unknown): string =>
    this.addBlob(seal(key, padded(utf8(JSON.stringify(content))), framed('beomkey/item', this.id, itemId)));

  openItem(itemId: string, keyName: string, blob: string): unknown {
    const key = this.key(keyName);
    const box = this.body.blobs[blob];
    const plain = key && box ? unseal(key, fromB64(box), framed('beomkey/item', this.id, itemId)) : null;
    return plain && (JSON.parse(fromUtf8(plain)) as unknown);
  }

  /* ── 열쇠 ── */

  hold(key: Uint8Array): string {
    const id = keyId(key);
    this.ring.set(id, key);
    return id;
  }

  newVaultKey(): string {
    const key = newKey();
    this.body.vaultKeys[keyId(key)] = b64(key);
    return keyId(key);
  }

  /** 내가 풀 수 있는 열쇠면 돌려준다. */
  key(id: string): Uint8Array | null {
    const held = this.ring.get(id);
    if (held) return held;
    const boxes = this.body.wraps[id];
    if (!boxes || this.resolving.has(id)) return null;
    this.resolving.add(id);
    try {
      const found = this.unlock(id, boxes);
      if (found) this.ring.set(id, found);
      return found;
    } finally {
      this.resolving.delete(id);
    }
  }

  private unlock(id: string, boxes: Record<string, string>): Uint8Array | null {
    const open = boxes[OPEN_TAG];
    if (open) {
      const key = fromB64(open);
      if (keyId(key) === id) return key;
    }
    const mine = boxes[kemTag(this.me.identity.kemPk)];
    const direct = mine ? unwrapKey(this.me.identity.kemSk, mine, id) : null;
    if (direct) return direct;
    for (const { id: groupKey, pk } of [this.state.org, ...[...this.state.teams.values()].map((group) => group.key)]) {
      const box = pk ? boxes[kemTag(pk)] : undefined;
      const pair = box ? this.pair(groupKey) : null;
      const key = box && pair ? unwrapKey(pair.kemSk, box, id) : null;
      if (key) return key;
    }
    return null;
  }

  /** 팀·조직의 씨앗을 열쇠 한 벌로 */
  private pair(id: string): Identity | null {
    const known = this.pairs.get(id);
    if (known) return known;
    const seed = this.key(id);
    if (!seed) return null;
    const pair = identityFrom(seed);
    this.pairs.set(id, pair);
    return pair;
  }

  /** 가입 신청·열람 기록처럼 관리자 앞으로 잠근 것을 여는 열쇠 */
  orgPair = (id: string): Identity | null => (this.state.orgIds.includes(id) ? this.pair(id) : null);

  /** 열쇠를 갈아 끼우기 전에, 지금 풀 수 있는 것을 모두 풀어 둔다. */
  unlockAll(): void {
    for (const id of Object.keys(this.body.wraps)) this.key(id);
  }

  private recipients(): Recipients {
    const { state } = this;
    const now = this.now();
    const out: Recipients = new Map();
    const give = (key: string, pks: string[]): void => {
      if (key) out.set(key, new Map(pks.filter(Boolean).map((pk) => [pk === OPEN_TAG ? OPEN_TAG : kemTag(pk), pk])));
    };
    const keyed = [...state.members.values()].filter((member) => isKeyed(member, now));
    const pkOf = (id: string): string => keyed.find((member) => member.id === id)?.keys.kemPk ?? '';

    give(state.vaultKey, [...keyed.map((member) => member.keys.kemPk), state.recovery.kemPk]);
    for (const id of state.orgIds) if (id !== state.org.id) give(id, [state.org.pk]);
    give(state.org.id, [...keyed.filter((member) => member.role === 'admin').map((member) => member.keys.kemPk), state.recovery.kemPk]);
    for (const group of state.teams.values()) give(group.key.id, [state.org.pk, ...[...group.members].map(pkOf)]);
    for (const item of liveItems(state)) {
      const holders = Object.keys(item.holders).map((who) => {
        const id = who.slice(2);
        if (who.startsWith('m:')) return pkOf(id);
        return id === ALL_TEAM ? OPEN_TAG : (state.teams.get(id)?.key.pk ?? '');
      });
      for (const key of new Set([item.key, ...[...item.versions.values()].map((version) => version.key)])) give(key, [state.org.pk, ...holders]);
    }
    return out;
  }

  /**
   * 지금 권한에 맞게 열쇠를 나눠 주고, 더 쓰지 않는 것을 지운다.
   * 빠진 사람의 로그인 정보와 열쇠, 옛 내용, 3년 지난 이름이 여기서 파일에서 사라진다.
   */
  tidy(): void {
    const { state } = this;
    const recipients = this.recipients();
    const wraps: Body['wraps'] = {};
    for (const [id, people] of recipients) {
      const now = id === state.vaultKey ? (this.vaultWraps[id] ?? {}) : (this.body.wraps[id] ?? {});
      const boxes: Record<string, string> = {};
      for (const [tag, pk] of people) {
        const existing = now[tag];
        const key = existing ? null : id === state.vaultKey ? this.bodyKey(id) : this.key(id);
        if (existing) boxes[tag] = existing;
        else if (key) boxes[tag] = pk === OPEN_TAG ? b64(key) : wrapKey(pk, key);
      }
      if (id === state.vaultKey) this.vaultWraps = { [id]: boxes };
      else wraps[id] = boxes;
    }
    const alive = new Set<string>([
      ...[...state.members.values()].filter((member) => !isForgotten(member, this.now())).map((member) => member.name),
      ...liveItems(state).flatMap((item) => [...item.versions.values()].map((version) => version.blob)),
      ...this.waitingBlobs(),
    ]);
    this.body.wraps = wraps;
    this.body.blobs = Object.fromEntries(Object.entries(this.body.blobs).filter(([id]) => alive.has(id)));
    this.logins = this.logins.flatMap((login) => {
      const owner = [...state.members.values()].find((member) => member.login?.slot === login.slot && member.login.hash === loginHash(login));
      return isPresent(owner) ? [owner.status === 'suspended' ? { ...login, held: true } : withoutHold(login)] : [];
    });
    this.requestList = this.requestList.filter((request) => !state.settled.has(request.id));
  }

  /** 앞의 기록을 기다리는 변경이 쓰는 조각은 아직 지우지 않는다. */
  private waitingBlobs(): string[] {
    if (this.state.pending.size === 0) return [];
    return this.body.changes
      .filter((change) => this.state.pending.has(change.id))
      .flatMap((change) => {
        const body = readChange(change);
        return body && 'blob' in body ? [body.blob] : body && 'name' in body ? [body.name] : [];
      });
  }

  private bodyKey(id: string): Uint8Array | null {
    const key = this.body.vaultKeys[id];
    return key ? fromB64(key) : null;
  }

  /* ── 로그인 정보와 가입 신청 ── */

  addLogin = (login: LoginSlot): void => void this.logins.push(login);
  loginOf = (member: Member): LoginSlot | undefined =>
    this.logins.find((login) => login.slot === member.login?.slot && loginHash(login) === member.login.hash);
  requests = (): readonly JoinRequest[] => this.requestList;

  /* ── 열람 기록 조각 ── */

  usage = (): Body['usage'] => this.body.usage;
  setUsage = (usage: Body['usage']): void => void (this.body.usage = usage);

  /* ── 저장과 합치기 ── */

  private header(): Header {
    const { state } = this;
    const now = this.now();
    const spent: Record<string, SpentWhy> = {};
    for (const [pk, how] of state.codes) {
      if (typeof how === 'string') spent[kemTag(pk)] = how;
      else if (now >= how) spent[kemTag(pk)] = 'expired';
    }
    return {
      format: FORMAT_VERSION,
      vault: this.id,
      org: state.org,
      key: state.vaultKey,
      wraps: this.vaultWraps[state.vaultKey] ?? {},
      logins: sorted(this.logins, (login) => login.slot),
      requests: sorted(this.requestList, (request) => request.id),
      spent,
    };
  }

  toFile(): VaultFile {
    this.tidy();
    const header = this.header();
    const key = must(this.bodyKey(header.key), 'noAccess');
    return { header, body: sealBody(header, key, this.sortedBody()) };
  }

  private sortedBody = (): Body => ({
    ...this.body,
    changes: sorted(this.body.changes, (change) => change.id),
    usage: sorted(this.body.usage, (chunk) => chunk.id),
  });

  /** 담긴 내용의 지문. 같으면 다시 저장할 필요가 없다. */
  fingerprint(): string {
    this.tidy();
    return fingerprint(this.header(), this.sortedBody());
  }

  /** 다른 사본의 내용을 더한다. 새로 들어온 변경 수와, 그 사본에 없던 것이 이쪽에 있는지를 돌려준다. */
  absorb(file: VaultFile): { added: number; ahead: boolean } {
    const { header } = file;
    if (header.vault !== this.id) throw new BeomkeyError('otherVault');
    const box = header.wraps[kemTag(this.me.identity.kemPk)];
    const key = this.bodyKey(header.key) ?? (box ? unwrapKey(this.me.identity.kemSk, box, header.key) : null);
    if (!key) throw new BeomkeyError('copyLocked');
    const theirs = must(openBody(file, key), 'broken');
    const print = fingerprint(header, theirs);
    if (print === this.fingerprint()) return { added: 0, ahead: false };

    const before = new Set(this.state.accepted.map((entry) => entry.id));
    this.body = mergeBodies(this.state, this.body, { ...theirs, vaultKeys: { ...theirs.vaultKeys, [header.key]: b64(key) } });
    this.vaultWraps = mergeWraps(this.vaultWraps, { [header.key]: header.wraps });
    this.logins = mergeLogins(this.logins, header.logins);
    this.requestList = mergeRequests(this.requestList, header.requests);
    this.state = evaluate(this.id, this.body.changes);
    this.body.changes = settleChanges(this.state, this.body.changes);
    this.body.usage = dropReplaced(this.id, this.state, this.body.usage);
    return {
      added: this.state.accepted.filter((entry) => !before.has(entry.id)).length,
      ahead: print !== this.fingerprint(),
    };
  }
}

const sorted = <T>(list: T[], by: (entry: T) => string): T[] => [...list].sort((a, b) => (by(a) < by(b) ? -1 : by(a) > by(b) ? 1 : 0));

const fingerprint = (header: Header, body: Body): string => b64(hash(20, 'beomkey/fingerprint', canonical(header), canonical(body)));

/** 같은 이름이라도 매번 다른 조각이 되어, 이름을 맞혀 보는 데 쓸 수 없다. */
const nameBlob = (name: string): Uint8Array => utf8(JSON.stringify({ name, salt: b64(random(16)) }));

/** 길이로 내용을 짐작하지 못하게 256바이트 단위로 채운다 (JSON 뒤의 빈칸은 읽을 때 무시된다). */
const padded = (bytes: Uint8Array): Uint8Array => {
  const out = new Uint8Array(Math.ceil((bytes.length + 1) / 256) * 256).fill(0x20);
  out.set(bytes);
  return out;
};

const withoutHold = (login: LoginSlot): LoginSlot => {
  const copy = { ...login };
  delete copy.held;
  return copy;
};

/** 퇴사하고 3년이 지났는지 */
export function isForgotten(member: Member, now: number): boolean {
  if (member.leftAt === null) return false;
  const limit = new Date(member.leftAt);
  limit.setUTCFullYear(limit.getUTCFullYear() + DEPARTED_NAME_YEARS);
  return now > limit.getTime();
}
