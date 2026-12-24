import { useState } from 'react';
import type { ItemView } from '../../../shared/api.ts';
import { accessChanges, AccessEditor, type Holder } from '../components/AccessEditor.tsx';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

export const ACCESS_ABOUT = '보기는 꺼내 쓰기만, 수정은 내용까지, 관리는 권한과 지우기까지 할 수 있습니다. 팀으로 받은 권한과 개인으로 받은 권한 가운데 높은 쪽이 적용되므로, 한쪽만 있어도 됩니다.';
export const REMOVE_NOTE = "사람이나 팀을 빼면 새 열쇠로 다시 암호화하고 '교체 필요'로 표시합니다. 이미 본 비밀번호는 되돌릴 수 없으니 사이트에서도 바꿔 주세요.";

/** 비밀번호 하나의 권한을 팀과 개인으로 나눠 바꾼다. 저장을 눌러야 한꺼번에 바뀐다. */
export function AccessDialog({ item, onClose }: { item: ItemView; onClose: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [before] = useState<Holder[]>(() => item.holders.map(({ who, name, kind, team, level }) => ({ who, name, about: kind === 'team' ? '' : team, kind, level })));
  const [holders, setHolders] = useState(before);

  const save = (): void =>
    void ask(async () => {
      const changes = accessChanges(before, holders);
      if (changes.length > 0) await act('setAccess', [item.id, changes], '권한을 저장했습니다.');
      onClose();
    });

  return (
    <Dialog
      title={`${item.name} 권한`}
      text={ACCESS_ABOUT}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="save-access" type="submit" busy={busy}>
            저장
          </Button>
        </>
      }
    >
      <AccessEditor holders={holders} onChange={setHolders} people={view.people} teams={view.teams} />
      <p className="hint muted">{REMOVE_NOTE}</p>
      <Alert text={error} />
    </Dialog>
  );
}
