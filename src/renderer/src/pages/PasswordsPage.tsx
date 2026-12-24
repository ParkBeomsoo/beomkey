import { type KeyboardEvent, useRef, useState } from 'react';
import type { ItemView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { namedChoices, NamedSelect } from '../components/Field.tsx';
import { Icon } from '../components/Icon.tsx';
import { Level } from '../components/KeyAccess.tsx';
import { useVault } from '../hooks/useVault.ts';
import { ItemDetail } from './ItemDetail.tsx';
import { ItemEditor } from './ItemEditor.tsx';

const matches = (item: ItemView, query: string): boolean => [item.name, item.account, item.url].join(' ').toLowerCase().includes(query.trim().toLowerCase());

const Row = ({ item, current, onPick }: { item: ItemView; current: boolean; onPick: () => void }) => (
  <button type="button" className="row" data-item={item.name} data-rotate={item.rotate ? '' : undefined} aria-current={current ? 'true' : undefined} onClick={onPick}>
    <span className="nm truncate">{item.name}</span>
    {item.rotate && (
      <span className="badge" data-tone="danger">
        <Icon name="renew" />
        교체 필요
      </span>
    )}
    <span className={`id truncate ${item.account ? 'code' : 'muted'}`}>{item.account || '아이디 없음'}</span>
    <span className="tm">
      <span className="sr">팀 </span>
      {item.team}
    </span>
    <span className="lv">
      <span className="sr">내 권한 </span>
      <Level level={item.level} />
    </span>
  </button>
);

/** 왼쪽에서 찾고 오른쪽에서 꺼내 쓴다. */
export function PasswordsPage({ picked, onPick }: { picked: string; onPick: (id: string) => void }) {
  const { view } = useVault();
  const [query, setQuery] = useState('');
  const [team, setTeam] = useState('');
  const [mode, setMode] = useState<'view' | 'add' | 'edit'>('view');
  /** 좁은 창에서는 목록과 상세 가운데 하나만 보인다 */
  const [open, setOpen] = useState(picked !== '');
  const list = useRef<HTMLUListElement>(null);

  const found = view.items.filter((item) => (!team || item.team === team) && matches(item, query));
  const current = found.find((item) => item.id === picked) ?? found[0];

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
    if (!step) return;
    event.preventDefault();
    const rows = [...(list.current?.querySelectorAll('.row') ?? [])];
    focusRow(rows.indexOf(document.activeElement as Element) + step);
  };
  const showAll = (): void => {
    setQuery('');
    setTeam('');
  };

  return (
    <div className="split" data-open={open || mode !== 'view' ? '' : undefined}>
      <section className="list" aria-label="비밀번호 목록">
        {view.items.length > 0 && (
          <div className="tools">
            <div className="search">
              <Icon name="search" />
              <input id="search" className="input" type="text" placeholder="이름·아이디·주소로 찾기" aria-label="비밀번호 찾기" autoComplete="off" spellCheck={false} autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onSearchKey} />
            </div>
            <NamedSelect id="team-filter" label="팀으로 거르기" empty="모든 팀" choices={namedChoices(view.teams).choices} value={team} onPick={setTeam} />
            <Button act="add-item" variant="outline" icon="plus" onClick={() => setMode('add')}>
              비밀번호 추가
            </Button>
          </div>
        )}
        <div className="roll">
          {found.length > 0 && (
            <div className="cols" aria-hidden="true">
              <span>이름과 아이디</span>
              <span>팀</span>
              <span>내 권한</span>
            </div>
          )}
          <ul className="rows" ref={list} onKeyDown={onListKey}>
            {found.map((item) => (
              <li key={item.id}>
                <Row item={item} current={mode !== 'add' && item === current} onPick={() => pick(item.id)} />
              </li>
            ))}
          </ul>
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
    </div>
  );
}
