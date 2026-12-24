import type { ItemView } from '../../../shared/api.ts';
import { formatDay, formatMoment } from '../../../shared/format.ts';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { Button } from './Button.tsx';
import { Alert } from './Notice.tsx';

/** 두 사람이 다르게 고친 내용 가운데 하나를 고른다. */
export function VersionPicker({ item }: { item: ItemView }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const canPick = item.level !== '보기';
  if (item.rivals.length === 0) return null;
  return (
    <section className="versions" aria-label="서로 다르게 고친 내용">
      <h2>두 사람이 다르게 고쳤습니다</h2>
      <p className="muted">
        {canPick ? '맞는 쪽을 골라 주세요. 고르지 않은 비밀번호는 지난 비밀번호에 남습니다.' : '고칠 수 있는 사람이 하나를 고를 때까지 나중에 고친 것을 보여 줍니다.'}
      </p>
      <ul>
        {item.rivals.map((rival, index) => (
          <li key={rival.id} data-version={index + 1}>
            <header>
              <b>{rival.by}</b>
              <span className="muted">{formatMoment(rival.at, view.now)}</span>
            </header>
            <dl>
              <dt>이름</dt>
              <dd>{rival.name}</dd>
              <dt>아이디</dt>
              <dd className="code">{rival.account || '없음'}</dd>
              <dt>주소</dt>
              <dd>{rival.url || '없음'}</dd>
              <dt>메모</dt>
              <dd>{rival.memo || '없음'}</dd>
              <dt>비밀번호 바꾼 날</dt>
              <dd>{formatDay(rival.changedAt)}</dd>
            </dl>
            {canPick && (
              <Button act="pick-version" variant="outline" busy={busy} onClick={() => void ask(() => act('pickVersion', [item.id, rival.id], '고른 것으로 저장했습니다.'))}>
                이것으로 하기
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Alert text={error} />
    </section>
  );
}
