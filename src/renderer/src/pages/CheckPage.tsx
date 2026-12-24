import { type KeyboardEvent, useEffect, useState } from 'react';
import type { CheckView, FoundView } from '../../../shared/api.ts';
import { formatDay } from '../../../shared/format.ts';
import { call } from '../api/client.ts';
import { Icon } from '../components/Icon.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk } from '../hooks/useVault.ts';

type Kind = keyof CheckView;

const KINDS: { name: Kind; label: string; about: string; none: string }[] = [
  {
    name: 'rotate',
    label: '교체 필요',
    about: '권한이 빠진 사람이 이미 봤을 수 있습니다. 그 사이트에서 새 비밀번호로 바꾼 뒤 여기에도 넣으면 목록에서 사라집니다.',
    none: '바꿔야 할 비밀번호가 없습니다.',
  },
  { name: 'weak', label: '약함', about: '짧거나 흔한 말로 되어 있어 쉽게 맞힐 수 있습니다. 고치기에서 자동으로 만들어 바꿔 보세요.', none: '약한 비밀번호가 없습니다.' },
  { name: 'reused', label: '똑같이 씀', about: '한 곳이 새면 같은 비밀번호를 쓰는 다른 곳도 함께 뚫립니다. 서로 다르게 바꿔 주세요.', none: '두 곳에 똑같이 쓴 비밀번호가 없습니다.' },
  { name: 'old', label: '오래된 순서', about: '바꾼 지 오래된 것부터 보입니다. 오래되었다고 꼭 바꿔야 하는 것은 아닙니다.', none: '아직 맡긴 비밀번호가 없습니다.' },
];

const Found = ({ list, onOpen }: { list: FoundView[]; onOpen: (id: string) => void }) => (
  <ul className="found">
    {list.map((item) => (
      <li key={item.id} data-found={item.name}>
        <button type="button" data-act="open-item" onClick={() => onOpen(item.id)}>
          <b className="nm">{item.name}</b>
          <span className={item.account ? 'code' : 'muted'}>{item.account || '아이디 없음'}</span>
          <span className="muted">{item.team}</span>
          <span className="muted when">{formatDay(item.changedAt)}에 바꿈</span>
        </button>
      </li>
    ))}
  </ul>
);

/** 내가 볼 수 있는 비밀번호 가운데 손봐야 할 것을 모아 보여 준다. */
export function CheckPage({ onOpen }: { onOpen: (id: string) => void }) {
  const { error, ask } = useAsk();
  const [kind, setKind] = useState<Kind>('rotate');
  const [result, setResult] = useState<CheckView | null>(null);
  useEffect(() => void ask(async () => setResult(await call('check'))), [ask]);

  const count = (name: Kind): number => (name === 'old' || !result ? 0 : result[name].length);
  const current = KINDS.find(({ name }) => name === kind);
  const groups: FoundView[][] = !result ? [] : kind === 'reused' ? result.reused : [result[kind]].filter((list) => list.length > 0);

  const onKey = (event: KeyboardEvent): void => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = KINDS[(KINDS.findIndex(({ name }) => name === kind) + step + KINDS.length) % KINDS.length];
    if (!next) return;
    setKind(next.name);
    document.querySelector<HTMLElement>(`[data-check="${next.name}"]`)?.focus();
  };

  return (
    <main className="page">
      <header className="page-head">
        <h1>점검</h1>
      </header>
      <div className="tabs" role="tablist" aria-label="점검 종류" onKeyDown={onKey}>
        {KINDS.map(({ name, label }) => (
          <button key={name} type="button" role="tab" id={`tab-${name}`} data-check={name} aria-selected={kind === name} aria-controls="found" tabIndex={kind === name ? 0 : -1} onClick={() => setKind(name)}>
            {label}
            {count(name) > 0 && <span className="count">{count(name)}</span>}
          </button>
        ))}
      </div>
      <div className="page-body" role="tabpanel" id="found" aria-labelledby={`tab-${kind}`}>
        <Alert text={error} />
        {result &&
          (groups.length > 0 ? (
            <>
              <p className="about">{current?.about}</p>
              {groups.map((list, index) => (
                <section key={index}>
                  {kind === 'reused' && <h2 className="part">{list.length}곳이 같은 비밀번호</h2>}
                  <Found list={list} onOpen={onOpen} />
                </section>
              ))}
            </>
          ) : (
            <p className="note">
              <Icon name="check" />
              {current?.none}
            </p>
          ))}
      </div>
    </main>
  );
}
