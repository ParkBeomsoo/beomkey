import { type KeyboardEvent, useRef, useState } from 'react';
import type { ItemView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { namedChoices, NamedSelect } from '../components/Field.tsx';
import { Icon } from '../components/Icon.tsx';
import { Level } from '../components/KeyAccess.tsx';
import { useVault } from '../hooks/useVault.ts';
import { FolderDialog } from './FolderDialog.tsx';
import { folderNames } from './folders.ts';
import { ItemDetail } from './ItemDetail.tsx';
import { ItemEditor } from './ItemEditor.tsx';

const matches = (item: ItemView, query: string): boolean => [item.name, item.account, item.url, item.folder].join(' ').toLowerCase().includes(query.trim().toLowerCase());

const Row = ({ item, current, onPick }: { item: ItemView; current: boolean; onPick: () => void }) => (
  <button type="button" className="row" data-item={item.name} aria-current={current ? 'true' : undefined} onClick={onPick}>
    <span className="nm truncate">{item.name}</span>
    <span className="lv">
      <span className="sr">내 권한 </span>
      <Level level={item.level} />
    </span>
    <span className={`id truncate ${item.account ? 'code' : 'muted'}`}>{item.account || '아이디 없음'}</span>
    {item.rotate ? (
      <span className="badge" data-tone="danger">
        <Icon name="renew" />
        교체 필요
      </span>
    ) : (
      item.team && (
        <span className="tm truncate">
          <span className="sr">팀 </span>
          {item.team}
        </span>
      )
    )}
  </button>
);

/** 왼쪽에서 찾고 오른쪽에서 꺼내 쓴다. 폴더가 있으면 폴더별로 묶어 보인다. */
export function PasswordsPage({ picked, onPick }: { picked: string; onPick: (id: string) => void }) {
  const { view } = useVault();
  const [query, setQuery] = useState('');
  const [team, setTeam] = useState('');
  const [mode, setMode] = useState<'view' | 'add' | 'edit'>('view');
  const [closed, setClosed] = useState<readonly string[]>([]);
  const [managing, setManaging] = useState('');
  /** 좁은 창에서는 목록과 상세 가운데 하나만 보인다 */
  const [open, setOpen] = useState(picked !== '');
  const list = useRef<HTMLDivElement>(null);

  const folders = folderNames(view.items);
  const found = view.items.filter((item) => (!team || item.team === team) && matches(item, query));
  /** 찾는 중에는 접어 둔 폴더도 펼쳐 보인다 */
  const isClosed = (folder: string): boolean => !query.trim() && closed.includes(folder);
  const groups = (folders.length > 0 ? [...folders, ''] : ['']).map((folder) => ({ folder, items: folders.length > 0 ? found.filter((item) => item.folder === folder) : found })).filter((group) => group.items.length > 0);
  const shown = groups.flatMap((group) => (isClosed(group.folder) ? [] : group.items));
  const current = found.find((item) => item.id === picked) ?? shown[0];

  const pick = (id: string): void => {
    onPick(id);
    setMode('view');
    setOpen(true);
  };
  const focusRow = (index: number): void => list.current?.querySelectorAll<HTMLElement>('.row')[index]?.focus();
  const onSearchKey = (event: KeyboardEvent): void => {
    if (event.key === 'Enter' && current) {
      pick(current.id);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-act="copy-password"]')?.focus());
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusRow(0);
    }
  };
  const onListKey = (event: KeyboardEvent): void => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const rows = [...(list.current?.querySelectorAll('.row') ?? [])];
    const at = rows.indexOf(document.activeElement as Element);
    if (!step || at < 0) return;
    event.preventDefault();
    focusRow(at + step);
  };
  const showAll = (): void => {
    setQuery('');
    setTeam('');
  };
  const toggle = (folder: string): void => setClosed(closed.includes(folder) ? closed.filter((name) => name !== folder) : [...closed, folder]);

  return (
    <div className="split" data-open={open || mode !== 'view' ? '' : undefined}>
      <section className="list" aria-label="비밀번호 목록">
        {view.items.length > 0 && (
          <div className="tools">
            <div className="search">
              <Icon name="search" />
              <input id="search" className="input" type="text" placeholder="이름·아이디·주소·폴더로 찾기" aria-label="비밀번호 찾기" autoComplete="off" spellCheck={false} autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onSearchKey} />
            </div>
            <NamedSelect id="team-filter" label="팀으로 거르기" empty="모든 팀" choices={namedChoices(view.teams).choices} value={team} onPick={setTeam} />
            <Button act="add-item" variant="outline" icon="plus" onClick={() => setMode('add')}>
              비밀번호 추가
            </Button>
          </div>
        )}
        <div className="roll" ref={list} onKeyDown={onListKey}>
          {groups.map(({ folder, items }) => (
            <section key={folder} className="folder" data-folder={folder || '폴더 없음'} aria-label={folder ? `${folder} 폴더` : '폴더 없는 비밀번호'}>
              {folders.length > 0 && (
                <header className="group">
                  <button type="button" className="fold" data-act="toggle-folder" aria-expanded={!isClosed(folder)} onClick={() => toggle(folder)}>
                    <Icon name="chevron" />
                    {folder && <Icon name="folder" />}
                    <span className="truncate">{folder || '폴더 없음'}</span>
                    <span className="n">{items.length}</span>
                  </button>
                  {folder && items.some((item) => item.level !== '보기') && (
                    <Button act="manage-folder" variant="ghost" size="sm" aria-label={`${folder} 폴더 관리`} onClick={() => setManaging(folder)}>
                      폴더 설정
                    </Button>
                  )}
                </header>
              )}
              {!isClosed(folder) && (
                <ul className="rows">
                  {items.map((item) => (
                    <li key={item.id}>
                      <Row item={item} current={mode !== 'add' && item === current} onPick={() => pick(item.id)} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {view.items.length === 0 ? (
            <div className="none">
              <h2>아직 맡긴 비밀번호가 없습니다</h2>
              <p>함께 쓰는 비밀번호를 하나씩 맡겨 보세요. 다른 프로그램에서 쓰던 것은 설정에서 표 파일로 한꺼번에 가져올 수 있습니다.</p>
              <Button act="add-item" icon="plus" onClick={() => setMode('add')}>
                비밀번호 추가
              </Button>
            </div>
          ) : (
            found.length === 0 && (
              <div className="none">
                <h2>찾는 비밀번호가 없습니다</h2>
                <p>이름이나 아이디의 일부만 넣어 보세요. 그래도 없으면 볼 권한이 없는 비밀번호일 수 있습니다.</p>
                <Button act="show-all" variant="outline" onClick={showAll}>
                  모두 보기
                </Button>
              </div>
            )
          )}
        </div>
      </section>
      <main className="leaf">
        {mode === 'add' ? (
          <ItemEditor item={null} onDone={pick} onCancel={() => setMode('view')} />
        ) : (
          current &&
          (mode === 'edit' ? (
            <ItemEditor key={current.id} item={current} onDone={pick} onCancel={() => setMode('view')} />
          ) : (
            <ItemDetail key={`${current.id}:${current.changedAt}`} item={current} onBack={() => setOpen(false)} onEdit={() => setMode('edit')} />
          ))
        )}
      </main>
      {managing && <FolderDialog folder={managing} items={view.items.filter((item) => item.folder === managing)} onClose={() => setManaging('')} />}
    </div>
  );
}
