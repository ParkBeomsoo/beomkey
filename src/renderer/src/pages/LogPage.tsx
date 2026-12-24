import { useEffect, useState } from 'react';
import { LOG_KINDS, type LogView } from '../../../shared/api.ts';
import { formatDay, formatTime } from '../../../shared/format.ts';
import { call } from '../api/client.ts';
import { Button } from '../components/Button.tsx';
import { NamedSelect } from '../components/Field.tsx';
import { Icon } from '../components/Icon.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk } from '../hooks/useVault.ts';

/** 한 번에 그리는 줄 수. 몇 년 치가 쌓여도 화면이 느려지지 않게 한다. */
const PAGE = 200;

const CHOICES = LOG_KINDS.map((kind) => ({ value: kind, label: kind === '열람' ? '본 기록' : kind }));

const matches = (entry: LogView, words: string[]): boolean => {
  const text = [entry.who, entry.target, entry.text, entry.note].join(' ').toLowerCase();
  return words.every((word) => text.includes(word));
};

/** 누가 언제 무엇을 했는지. 관리자만 보고, 아무도 지울 수 없다. */
export function LogPage() {
  const { error, ask } = useAsk();
  const [entries, setEntries] = useState<LogView[] | null>(null);
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => void ask(async () => setEntries(await call('log'))), [ask]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (entries ?? []).filter((entry) => (!kind || entry.kind === kind) && matches(entry, words));
  const days = Map.groupBy(found.slice(0, limit), (entry) => formatDay(entry.at));

  return (
    <main className="page">
      <header className="page-head">
        <div className="ttl">
          <h1>기록</h1>
          <p className="muted">변경은 한 사람 한 사람의 서명으로 남아 관리자도 고치거나 지울 수 없습니다.</p>
        </div>
      </header>
      <div className="filters">
        <div className="search">
          <Icon name="search" />
          <input
            id="log-search"
            className="input"
            type="text"
            placeholder="사람·비밀번호·한 일로 찾기"
            aria-label="기록 찾기"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        <NamedSelect
          id="log-kind"
          label="기록 종류"
          empty="모든 기록"
          choices={CHOICES}
          value={kind}
          onPick={(value) => {
            setKind(value);
            setLimit(PAGE);
          }}
        />
      </div>
      <div className="page-body">
        <Alert text={error} />
        {[...days].map(([day, list]) => (
          <section key={day} className="form-row log-day" aria-label={day}>
            <h2 className="form-name">{day}</h2>
            <ul>
              {list.map((entry) => (
                <li key={entry.id} data-log-kind={entry.kind}>
                  <time className="muted">{formatTime(entry.at)}</time>
                  <b>{entry.who}</b>
                  <span className="did">
                    {entry.target && <span className="target">{entry.target}</span>} {entry.text}
                    {entry.note && <small className="muted">{entry.note}</small>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {entries && found.length === 0 && (
          <div className="none">
            <h2>찾는 기록이 없습니다</h2>
            <p>이름의 일부만 넣거나 기록 종류를 '모든 기록'으로 바꿔 보세요.</p>
          </div>
        )}
        {found.length > limit && (
          <div className="buttons">
            <Button act="more-log" variant="outline" onClick={() => setLimit(limit + PAGE)}>
              지난 기록 {found.length - limit}개 더 보기
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
