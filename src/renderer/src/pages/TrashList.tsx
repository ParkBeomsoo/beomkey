import { useState } from 'react';
import type { TrashView } from '../../../shared/api.ts';
import { formatDay } from '../../../shared/format.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 지운 비밀번호를 되살리거나 완전히 지운다. */
export function TrashList() {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [erasing, setErasing] = useState<TrashView | null>(null);
  if (view.trash.length === 0) return <p className="muted">지운 비밀번호가 없습니다.</p>;
  return (
    <>
      <Alert text={erasing ? '' : error} />
      <ul className="held">
        {view.trash.map((item) => (
          <li key={item.id} data-trash={item.name}>
            <span className="grow">
              <b>{item.name}</b>{' '}
              <small className="muted">
                {formatDay(item.at)}에 {item.by} 님이 지움
              </small>
            </span>
            <Button act="restore-item" variant="outline" size="sm" busy={busy} onClick={() => void ask(() => act('restoreItem', [item.id], '되살렸습니다.'))}>
              되살리기
            </Button>
            <Button act="erase-item" variant="danger" size="sm" onClick={() => setErasing(item)}>
              완전히 지우기
            </Button>
          </li>
        ))}
      </ul>
      {erasing && (
        <Dialog
          title={`'${erasing.name}' 비밀번호를 완전히 지울까요?`}
          text="되돌릴 수 없습니다. 지난 비밀번호도 함께 사라집니다."
          onClose={() => setErasing(null)}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={() => setErasing(null)}>
                취소
              </Button>
              <Button
                act="confirm-erase"
                variant="danger"
                busy={busy}
                onClick={() =>
                  void ask(async () => {
                    await act('eraseItem', [erasing.id], '완전히 지웠습니다.');
                    setErasing(null);
                  })
                }
              >
                완전히 지우기
              </Button>
            </>
          }
        >
          <Alert text={error} />
        </Dialog>
      )}
    </>
  );
}
