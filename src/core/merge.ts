/**
 * 갈라진 파일 둘을 하나로 합치고, 합친 기록을 한 줄로 세워 지금 상태를 계산한다.
 * 합치기는 기록을 모두 모으는 것이라 어느 쪽에서 합쳐도, 몇 번을 합쳐도 결과가 같다.
 */
import { type Change, type ChangeBody, readChange, RECOVERY, verifyChange } from './changes.ts';
import type { Body, JoinRequest, LoginSlot } from './container.ts';
import { ADMIN_CHANGES, check, levelNeeded } from './rules.ts';
import { apply, type Cutoff, emptyState, type State } from './state.ts';

interface Entry {
  change: Change;
  body: ChangeBody;
}

const earlier = (a: Entry, b: Entry): number => a.body.at - b.body.at || (a.change.id < b.change.id ? -1 : 1);

/** 앞의 기록이 먼저 오게, 갈라진 것끼리는 시각과 이름표 순서로 세운다. */
function lineUp(entries: Map<string, Entry>): { order: Entry[]; pending: Set<string> } {
  const waiting = new Map<string, number>();
  const next = new Map<string, string[]>();
  const ready: Entry[] = [];
  for (const [id, entry] of entries) {
    waiting.set(id, entry.body.p.length);
    for (const parent of entry.body.p) {
      const followers = next.get(parent);
      if (followers) followers.push(id);
      else next.set(parent, [id]);
    }
    if (entry.body.p.length === 0) ready.push(entry);
  }
  const order: Entry[] = [];
  ready.sort((a, b) => earlier(b, a));
  for (let entry = ready.pop(); entry; entry = ready.pop()) {
    order.push(entry);
    for (const id of next.get(entry.change.id) ?? []) {
      const left = (waiting.get(id) ?? 0) - 1;
      waiting.set(id, left);
      const follower = entries.get(id);
      if (left !== 0 || !follower) continue;
      // 가장 이른 것이 맨 뒤에 오도록 자리를 찾아 끼운다.
      const at = ready.findIndex((other) => earlier(other, follower) < 0);
      ready.splice(at < 0 ? ready.length : at, 0, follower);
    }
  }
  const placed = new Set(order.map((entry) => entry.change.id));
  return { order, pending: new Set([...entries.keys()].filter((id) => !placed.has(id))) };
}

/** 어느 기록이 어느 기록을 알고 만들어졌는지 */
class Ancestry {
  private readonly entries: Map<string, Entry>;
  private readonly known = new Map<string, Set<string>>();

  constructor(entries: Map<string, Entry>) {
    this.entries = entries;
  }

  private of(id: string): Set<string> {
    const seen = this.known.get(id);
    if (seen) return seen;
    const found = new Set<string>();
    const queue = [...(this.entries.get(id)?.body.p ?? [])];
    for (let parent = queue.pop(); parent !== undefined; parent = queue.pop()) {
      if (found.has(parent)) continue;
      found.add(parent);
      queue.push(...(this.entries.get(parent)?.body.p ?? []));
    }
    this.known.set(id, found);
    return found;
  }

  /** 서로 모르는 채로 만들어졌는지 */
  apart(a: string, b: string): boolean {
    return a !== b && !this.of(a).has(b) && !this.of(b).has(a);
  }
}

/** 접근을 잃은 사람이, 그 사실을 모르는 쪽(옛 사본)에서 한 변경인지 */
function isCutOff({ change, body }: Entry, cutoffs: Cutoff[], ancestry: Ancestry): boolean {
  return cutoffs.some((cutoff) => {
    const mine = cutoff.who.includes(body.by);
    let affected = false;
    if (cutoff.scope === 'all') affected = mine;
    else if (cutoff.scope === 'admin') affected = mine && ADMIN_CHANGES.has(body.do);
    else if ('item' in body) {
      const level = cutoff.lowered.get(body.item)?.get(body.by);
      affected = level !== undefined && level < levelNeeded(body.do);
    }
    return affected && ancestry.apart(change.id, cutoff.id);
  });
}

/** 서명한 사람이 맞고, 그때 그럴 권한이 있었는지 */
function isAcceptable(state: State, { change, body }: Entry): boolean {
  const first = state.accepted.length === 0;
  if (first !== (body.do === 'vault.create')) return false;
  let signPk: string | undefined;
  if (body.do === 'vault.create') signPk = change.id === state.vaultId && body.by === body.member.id ? body.member.signPk : undefined;
  else signPk = body.by === RECOVERY ? state.recovery.signPk : state.members.get(body.by)?.keys.signPk;
  return signPk !== undefined && verifyChange(first ? '' : state.vaultId, change, signPk) && check(state, body) === null;
}

function run(vaultId: string, order: Entry[], ancestry: Ancestry, known: Cutoff[]): State {
  const state = emptyState(vaultId);
  for (const entry of order) {
    if (isCutOff(entry, known, ancestry) || !isAcceptable(state, entry)) {
      state.rejected.add(entry.change.id);
    } else apply(state, entry.change.id, entry.body);
  }
  return state;
}

function readAll(changes: Iterable<Change>): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  for (const change of changes) {
    const body = readChange(change);
    if (body) entries.set(change.id, { change, body });
  }
  return entries;
}

/** 이만큼 되풀이해도 끝나지 않으면 서로 물고 물린 것이다 (셋이 동시에 서로를 차례로 내보낸 경우). */
const MANY_TURNS = 8;

/**
 * 접근을 줄인 변경에 걸리는 것을 빼고 다시 계산한다. 그렇게 빠진 변경도 남의 접근을 줄인 것이었으면
 * 그 효력도 함께 없어져야 하므로, 남는 것이 그대로일 때까지 되풀이한다.
 * 끝나지 않으면 지금까지 나온 것을 모두 인정해 더 많이 막는 쪽으로 정한다.
 */
function runSettled(first: State, again: (known: Cutoff[]) => State): State {
  const all = new Map(first.cutoffs.map((cutoff) => [cutoff.id, cutoff]));
  let known = first.cutoffs;
  for (let turn = 1; ; turn += 1) {
    const state = again(known);
    if (sameCutoffs(state.cutoffs, known)) return state;
    const added = state.cutoffs.filter((cutoff) => !all.has(cutoff.id));
    for (const cutoff of added) all.set(cutoff.id, cutoff);
    if (turn < MANY_TURNS) known = state.cutoffs;
    else if (turn > MANY_TURNS && added.length === 0) return Object.assign(state, { cutoffs: known });
    else known = [...all.values()];
  }
}

const sameCutoffs = (a: Cutoff[], b: Cutoff[]): boolean => {
  const print = (cutoffs: Cutoff[]): string => JSON.stringify(cutoffs.map(({ id, lowered }) => [id, [...lowered].map(([item, people]) => [item, ...people])]));
  return print(a) === print(b);
};

/** 쌓인 기록 모두로 지금 상태를 계산한다. */
export function evaluate(vaultId: string, changes: Iterable<Change>): State {
  const entries = readAll(changes);
  const { order, pending } = lineUp(entries);
  const ancestry = new Ancestry(entries);
  let state = run(vaultId, order, ancestry, []);
  const straight = order.every(({ body }, index) => index === 0 || (body.p.length === 1 && body.p[0] === order[index - 1]?.change.id));
  if (!straight && state.cutoffs.length > 0) {
    state = runSettled(state, (known) => run(vaultId, order, ancestry, known));
    const { cutoffs } = state;
    // 열쇠를 바꾼 두 변경이 서로를 몰랐으면, 한쪽에서 빠진 사람이 다른 쪽의 새 열쇠를 받았을 수 있다.
    const renewed = state.accepted.findLast(({ body }) => body.do === 'vault.rekey')?.id;
    state.stale = cutoffs.some((a) => (!renewed || ancestry.apart(renewed, a.id)) && cutoffs.some((b) => ancestry.apart(a.id, b.id)));
  }
  state.pending = pending;
  return state;
}

const byId = <T extends { id: string }>(mine: T[], theirs: T[]): T[] => [...new Map([...theirs, ...mine].map((entry) => [entry.id, entry])).values()];

/** 서명을 뗀 기록. 뒤에 이어진 기록들을 위해 자리만 지키고, 누구의 프로그램에서도 받아들여지지 않는다. */
const unsigned = (change: Change): Change => ({ ...change, s: '' });

/** 접근을 잃은 사람이 그 사실을 모르는 쪽에서 한 변경에서 서명을 뗀다. */
export function settleChanges(state: State, changes: Change[]): Change[] {
  if (state.cutoffs.length === 0) return changes;
  const entries = readAll(changes);
  const ancestry = new Ancestry(entries);
  return changes.map((change) => {
    const entry = change.s ? entries.get(change.id) : undefined;
    return entry && isCutOff(entry, state.cutoffs, ancestry) ? unsigned(change) : change;
  });
}

/**
 * 변경을 모은다. 이쪽이 이미 아는 '접근을 줄인 변경'에 걸리는 것이 처음 들어오면 서명을 떼고 받는다 —
 * 내보낸 관리자가 옛 사본에 날짜를 속인 변경을 꾸며 넣어 먼저 한 것처럼 끼어들지 못하게 한다.
 */
function mergeChanges(state: State, mine: Change[], theirs: Change[]): Change[] {
  const signed = new Map(mine.filter((change) => change.s).map((change) => [change.id, change]));
  const fresh = new Set(theirs.filter((change) => !signed.has(change.id)).map((change) => change.id));
  const all = byId([...signed.values()], byId(theirs, mine));
  return settleChanges(state, all).map((change) => (fresh.has(change.id) ? change : (signed.get(change.id) ?? change)));
}

/** 몸을 합친다. state 는 합치기 전 이쪽의 상태 */
export function mergeBodies(state: State, mine: Body, theirs: Body): Body {
  return {
    changes: mergeChanges(state, mine.changes, theirs.changes),
    blobs: { ...theirs.blobs, ...mine.blobs },
    wraps: mergeWraps(mine.wraps, theirs.wraps),
    usage: byId(mine.usage, theirs.usage),
    vaultKeys: { ...theirs.vaultKeys, ...mine.vaultKeys },
  };
}

type Wraps = Body['wraps'];

/** 같은 열쇠를 두 쪽에서 따로 감쌌으면 글자 순서로 하나를 골라, 어느 쪽에서 합쳐도 같게 한다. */
export function mergeWraps(mine: Wraps, theirs: Wraps): Wraps {
  const out: Wraps = {};
  for (const id of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const boxes = { ...theirs[id] };
    for (const [tag, box] of Object.entries(mine[id] ?? {})) {
      const other = boxes[tag];
      boxes[tag] = other !== undefined && other < box ? other : box;
    }
    out[id] = boxes;
  }
  return out;
}

export const mergeLogins = (mine: LoginSlot[], theirs: LoginSlot[]): LoginSlot[] => [
  ...new Map([...theirs, ...mine].map((login) => [`${login.slot}:${login.box}`, login])).values(),
];

export const mergeRequests = (mine: JoinRequest[], theirs: JoinRequest[]): JoinRequest[] => byId(mine, theirs);
