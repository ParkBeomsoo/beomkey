/** 화면이 부르는 요청 하나하나를 알맞은 처리로 잇는다. 권한은 여기와 규칙(rules.ts) 두 곳에서 본다. */
import { setAccess, setFolderAccess } from '../core/access.ts';
import type { Level, Role } from '../core/changes.ts';
import { type Finding, isTooWeak, runCheck } from '../core/check.ts';
import { decodeFile } from '../core/container.ts';
import { type ImportPlan, readImport, writeCsv } from '../core/csv.ts';
import { fromUtf8, utf8 } from '../core/encoding.ts';
import { BeomkeyError, must } from '../core/errors.ts';
import { generatePassword } from '../core/generator.ts';
import { addItem, contentOf, editItem, eraseItem, type ItemFields, pickVersion, readable, renameFolder, restoreItem, trashItem, visibleItems } from '../core/items.ts';
import { isLongEnough } from '../core/login.ts';
import {
  approve,
  cancelInvite,
  changeLogin,
  checkMyLogin,
  createRequest,
  enroll,
  invite,
  numberOf,
  openWithCode,
  refuse,
  reissue,
  resume,
  setRole,
  suspend,
} from '../core/members.ts';
import { offboard, readForHandover } from '../core/offboard.ts';
import { createVault, openWithRecovery, recover, recoverable, renewRecovery } from '../core/recovery.ts';
import { createTeam, deleteTeam, renameTeam, setTeamMember } from '../core/teams.ts';
import { buildLog, personName } from '../core/usage-log.ts';
import type { Vault } from '../core/vault.ts';
import { type Api, type FoundView, LEVEL_NAMES, type LevelName, type Method, type Reply, type RoleName } from '../shared/api.ts';
import { FileStore } from './file-store.ts';
import type { Ports } from './ports.ts';
import { fileName, Session } from './session.ts';
import { buildView, mainTeam, nameOfItem, personView, roleName, teamsOf } from './view.ts';

/** 안쪽에서는 모두 기다릴 수 있는 일이다. */
type Handlers = { [M in Method]: (...args: Parameters<Api[M]>) => ReturnType<Api[M]> | Promise<ReturnType<Api[M]>> };

const levelFrom = (name: LevelName | ''): Level | 0 => (LEVEL_NAMES.indexOf(name as LevelName) + 1) as Level | 0;
const roleFrom = (name: RoleName): Role => (name === '관리자' ? 'admin' : 'member');

const checkPassword = (password: string, hints: string[] = []): void => {
  if (!password) throw new BeomkeyError('needPassword');
  if (!isLongEnough(password)) throw new BeomkeyError('shortPassword');
  if (isTooWeak(password, hints)) throw new BeomkeyError('weakPassword');
};

export function createApi(ports: Ports): { session: Session; api: Handlers; call: (method: string, args: unknown[]) => Promise<Reply> } {
  const session = new Session(ports);
  let plan: ImportPlan | null = null;
  /** 맞는 것을 확인한 초대 키·다시 등록 키·복구 키. 등록할 때 그 사이 바뀐 파일을 다시 연다. */
  let givenKey = '';

  /** 열린 파일을 고치고 저장한다. */
  const edit = <T>(work: (vault: Vault) => T): Promise<T> =>
    session.inTurn(async () => {
      const result = work(session.opened());
      await session.save();
      return result;
    });

  const adminVault = (): Vault => {
    const vault = session.opened();
    if (vault.state.members.get(vault.me.id)?.role !== 'admin') throw new BeomkeyError('adminOnly');
    return vault;
  };

  const chosenTeam = (vault: Vault, id: string): string[] => (id ? [must(vault.state.teams.get(id)).id] : []);

  const api: Handlers = {
    view: async () => buildView(session, await ports.recent.list()),
    touch: () => session.touch(),

    /* ── 파일과 로그인 ── */
    openFile: async () => {
      const path = await ports.dialogs.openVault();
      if (path) await session.open(path);
      return path !== null;
    },
    openRecent: async (path) => {
      const known = (await ports.recent.list()).some((file) => file.path === path);
      if (!known) throw new BeomkeyError('fileMissing');
      await session.open(path);
    },
    closeFile: () => session.close(),
    createVault: async ({ name, myName, password }) => {
      if (!name.trim()) throw new BeomkeyError('needVaultName');
      if (!myName.trim()) throw new BeomkeyError('needName');
      checkPassword(password);
      const path = await ports.dialogs.newVault(name.trim());
      if (!path) return false;
      const phone = await session.registerPhone(name.trim(), myName.trim());
      await session.close();
      await session.inTurn(async () => {
        const { vault, code } = createVault(name, myName, password, phone, ports.now);
        const store = new FileStore(path, ports.disk, ports.copies);
        await store.create(vault);
        session.store = store;
        await ports.recent.remember({ path, name: fileName(path) });
        await session.begin(vault, null);
        session.recovery = code;
      });
      return true;
    },
    finishRecovery: () => {
      session.recovery = '';
    },
    login: async (password) => {
      if (!password) throw new BeomkeyError('needPassword');
      const restored = await session.login(password);
      return restored > 0 ? `파일에 빠져 있던 변경 ${restored}개를 이 컴퓨터의 사본에서 되살렸습니다.` : '';
    },
    cancelPhone: () => session.cancelPhone(),
    lock: () => session.lock('button'),

    /* ── 받은 키·가입 신청·복구 키 ── */
    checkKey: async (code) => {
      const { vault, member } = openWithCode((await session.freshFile()).file, code, ports.now);
      givenKey = code;
      return { kind: member.status === 'reissued' ? 'reissue' : 'invite', name: vault.nameOf(member.id) ?? '', team: teamsOf(vault, member.id), role: roleName(member.role) };
    },
    join: async (password) => {
      checkPassword(password);
      const open = async (): Promise<Vault> => openWithCode((await session.freshFile()).file, givenKey, ports.now).vault;
      const asked = await open();
      const phone = await session.registerPhone(asked.state.name, personName(asked, asked.me.id));
      await session.inTurn(async () => {
        const vault = await open();
        enroll(vault, password, phone);
        await session.begin(vault, null, true);
        givenKey = '';
      });
    },
    requestJoin: async ({ name, password }) => {
      if (!name.trim()) throw new BeomkeyError('needName');
      checkPassword(password);
      const { store, file } = await session.freshFile();
      const phone = await session.registerPhone(fileName(store.path), name.trim());
      return session.inTurn(async () => {
        const { request, number } = createRequest(file, name, password, phone, ports.now);
        await store.edit((latest) => ({ ...latest, header: { ...latest.header, requests: [...latest.header.requests, request] } }));
        return number;
      });
    },
    checkRecovery: async (code) => {
      const vault = openWithRecovery((await session.freshFile()).file, code, ports.now);
      givenKey = code;
      return recoverable(vault).map((member) => personView(vault, member));
    },
    recover: async ({ member, password }) => {
      checkPassword(password);
      const open = async (): Promise<Vault> => openWithRecovery((await session.freshFile()).file, givenKey, ports.now);
      const asked = await open();
      const phone = await session.registerPhone(asked.state.name, personName(asked, member));
      await session.inTurn(async () => {
        const vault = await open();
        const code = recover(vault, member, password, phone);
        await session.begin(vault, null, true);
        session.recovery = code;
        givenKey = '';
      });
    },
    retrySave: () => session.inTurn(async () => void (await session.save())),

    /* ── 비밀번호 ── */
    showPassword: (id) => {
      const { content } = readable(session.opened(), id);
      session.note({ a: 'show', i: id });
      return content.password;
    },
    showPast: (id, index) => {
      const { content } = readable(session.opened(), id);
      const old = must(content.past[index]);
      session.note({ a: 'old', i: id });
      return old.password;
    },
    copyPassword: async (id) => {
      const vault = session.opened();
      const { content } = readable(vault, id);
      await session.clipboard.copy(content.password, vault.state.times.clearSeconds);
      session.note({ a: 'copy', i: id });
      return vault.state.times.clearSeconds;
    },
    copyAccount: async (id) => {
      const vault = session.opened();
      await session.clipboard.copy(readable(vault, id).content.account, vault.state.times.clearSeconds);
      session.note({ a: 'account', i: id });
    },
    copyKey: (code) => session.clipboard.copy(code, session.opened().state.times.clearSeconds),
    addItem: (input) => edit((vault) => addItem(vault, fieldsOf(input), chosenTeam(vault, input.team)[0] ?? null)),
    editItem: (id, input) => edit((vault) => editItem(vault, id, fieldsOf(input))),
    trashItem: (id) => edit((vault) => trashItem(vault, id)),
    restoreItem: (id) => edit((vault) => restoreItem(vault, id)),
    eraseItem: (id) => edit((vault) => eraseItem(vault, id)),
    pickVersion: (id, version) => edit((vault) => pickVersion(vault, id, version)),
    setAccess: (id, changes) =>
      edit((vault) => setAccess(vault, id, Object.fromEntries(changes.map(({ who, level }) => [who, levelFrom(level)])))),
    renameFolder: (from, to) => edit((vault) => renameFolder(vault, from, to)),
    setFolderAccess: (folder, changes) =>
      edit((vault) => setFolderAccess(vault, folder, Object.fromEntries(changes.map(({ who, level }) => [who, levelFrom(level)])))),
    generate: (options) => generatePassword(options),

    /* ── 구성원 ── */
    invite: ({ name, team, role }) =>
      edit((vault) => {
        const issued = invite(vault, name, roleFrom(role), chosenTeam(vault, team));
        return { name: name.trim(), code: issued.code, days: vault.state.times.inviteDays };
      }),
    cancelInvite: (id) => edit((vault) => cancelInvite(vault, id)),
    // 일부러 느린 계산이라 승인하려고 열 때만 한다.
    requestNumber: (id) => numberOf(adminVault(), id),
    approve: (id, team) => edit((vault) => void approve(vault, id, 'member', chosenTeam(vault, team))),
    reject: (id) => edit((vault) => refuse(vault, id)),
    setRole: (id, role) => edit((vault) => setRole(vault, id, roleFrom(role))),
    suspend: (id) => edit((vault) => suspend(vault, id)),
    resume: (id) => edit((vault) => resume(vault, id)),
    reissue: (id) =>
      edit((vault) => {
        const issued = reissue(vault, id);
        return { name: personName(vault, id), code: issued.code, days: vault.state.times.inviteDays };
      }),
    openForHandover: (id, reason) =>
      session.inTurn(async () => {
        const vault = adminVault();
        if (!reason.trim()) throw new BeomkeyError('needReason');
        const { name, url, account, password, memo } = readForHandover(vault, id);
        // 기록이 파일에 남은 뒤에만 내용을 보여 준다.
        session.note({ a: 'handover', i: id, n: reason.trim() });
        await session.saveOrStop();
        return { name, url, account, password, memo };
      }),
    offboard: (id, give) =>
      edit((vault) => {
        const seen = offboard(vault, id, give);
        return seen.map((itemId) => nameOfItem(vault, vault.state.items.get(itemId)));
      }),

    /* ── 팀 ── */
    createTeam: (name) => edit((vault) => void createTeam(vault, name)),
    renameTeam: (id, name) => edit((vault) => renameTeam(vault, id, name)),
    deleteTeam: (id) => edit((vault) => deleteTeam(vault, id)),
    setTeamMember: (id, member, inTeam) => edit((vault) => setTeamMember(vault, id, member, inTeam)),

    /* ── 점검·기록·설정 ── */
    check: () => {
      const vault = session.opened();
      const { rotate, weak, reused, old } = runCheck(vault);
      const show = (found: Finding[]): FoundView[] =>
        found.map(({ item, content }) => ({ id: item.id, name: content.name, account: content.account, team: mainTeam(vault, item), changedAt: content.changedAt }));
      return { rotate: show(rotate), weak: show(weak), reused: reused.map(show), old: show(old) };
    },
    log: () =>
      session.inTurn(async () => {
        const vault = adminVault();
        await session.flushUsage();
        return buildLog(vault);
      }),
    setTimes: ({ lockMinutes, clearSeconds, inviteDays }) =>
      edit((vault) => void vault.change<'settings.set'>({ do: 'settings.set', times: { lockMinutes, clearSeconds, inviteDays } })),
    pickImport: async () => {
      session.opened();
      const path = await ports.dialogs.openCsv();
      if (!path) return null;
      let text: string;
      try {
        text = fromUtf8(await ports.disk.read(path));
      } catch {
        throw new BeomkeyError('csvEncoding');
      }
      plan = readImport(text);
      return { names: plan.added.map((fields) => fields.name), skipped: plan.skipped };
    },
    confirmImport: (team) =>
      edit((vault) => {
        const { added } = must(plan);
        plan = null;
        const teamId = chosenTeam(vault, team)[0] ?? null;
        for (const fields of added) addItem(vault, fields, teamId);
        session.note({ a: 'import', n: String(added.length) });
        return added.length;
      }),
    exportCsv: async () => {
      const path = await ports.dialogs.saveCsv(`${adminVault().state.name}-내보내기.csv`);
      if (!path) return null;
      return session.inTurn(async () => {
        const vault = adminVault();
        const rows = visibleItems(vault).flatMap((item) => contentOf(vault, item) ?? []);
        session.note({ a: 'export', n: String(rows.length) });
        await session.saveOrStop();
        await ports.disk.write(path, utf8(writeCsv(rows)));
        return rows.length;
      });
    },
    mergeCopy: async () => {
      session.opened();
      const path = await ports.dialogs.openCopy();
      if (!path) return null;
      const bytes = await ports.disk.read(path).catch(() => {
        throw new BeomkeyError('fileMissing');
      });
      return edit((vault) => vault.absorb(decodeFile(bytes)).added);
    },

    /* ── 내 계정 ── */
    changePassword: async ({ current, next }) => {
      checkPassword(next);
      session.opened();
      if (!current) throw new BeomkeyError('needPassword');
      const phone = await session.approvePhone();
      await edit((vault) => {
        checkMyLogin(vault, current, phone);
        changeLogin(vault, next, phone);
      });
      session.forgetPhone();
    },
    changePhone: async (current) => {
      if (!current) throw new BeomkeyError('needPassword');
      const vault = session.opened();
      // 새 핸드폰을 등록하기 전에 지금 비밀번호와 핸드폰이 맞는지 먼저 본다.
      checkMyLogin(vault, current, await session.approvePhone());
      const next = await session.registerPhone(vault.state.name, personName(vault, vault.me.id));
      await edit((open) => changeLogin(open, current, next));
      session.forgetPhone();
    },
    renewRecovery: () =>
      session.inTurn(async () => {
        // 저장에 실패해도 바꾼 것은 남아 다시 저장되므로, 새 키는 이때 꼭 보여 줘야 한다.
        session.recovery = renewRecovery(adminVault());
        await session.save();
      }),
  };

  /** 화면에서 온 요청. 모르는 이름은 받지 않고, 실패하면 사용자에게 보일 문구만 돌려준다. */
  const call = async (method: string, args: unknown[]): Promise<Reply> => {
    const handler = Object.hasOwn(api, method) ? (api[method as Method] as (...input: unknown[]) => unknown) : undefined;
    if (!handler) return { ok: false, code: 'badChange', message: '알 수 없는 요청입니다.' };
    if (method !== 'view' && method !== 'touch') session.touch();
    try {
      const value = await handler(...args);
      if (method !== 'view' && method !== 'touch') session.changed();
      return { ok: true, value };
    } catch (error) {
      session.changed();
      if (error instanceof BeomkeyError) return { ok: false, code: error.code, message: error.message };
      console.error(error);
      return { ok: false, code: 'unknown', message: '처리하지 못했습니다. 다시 해 보고, 계속되면 프로그램을 껐다 켜 주세요.' };
    }
  };

  return { session, api, call };
}

const fieldsOf = ({ name, url, account, password, memo, folder }: ItemFields): ItemFields => ({ name, url, account, password, memo, ...(typeof folder === 'string' ? { folder } : {}) });
