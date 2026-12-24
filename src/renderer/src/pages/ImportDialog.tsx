import { useState } from 'react';
import type { ImportView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { namedChoices, SelectField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 표 파일에서 무엇을 가져오고 무엇을 못 가져오는지 보여 준 뒤에 가져온다. */
export function ImportDialog({ found, onClose }: { found: ImportView; onClose: () => void }) {
  const { view, act, say } = useVault();
  const { busy, error, ask } = useAsk();
  const [team, setTeam] = useState('');
  const teams = namedChoices(view.teams);
  const count = found.names.length;
  const finish = (): void =>
    void ask(async () => {
      say(`${await act('confirmImport', [teams.idOf(team)])}개를 가져왔습니다. 표 파일은 암호화되어 있지 않으니 지워 주세요.`);
      onClose();
    });
  return (
    <Dialog
      title={count > 0 ? `비밀번호 ${count}개를 가져올까요?` : '가져올 비밀번호가 없습니다'}
      onClose={onClose}
      onSubmit={count > 0 ? finish : onClose}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="confirm-import" type="submit" disabled={count === 0} busy={busy}>
            {count}개 가져오기
          </Button>
        </>
      }
    >
      {count > 0 && (
        <>
          <p className="names">{found.names.join(', ')}</p>
          <SelectField id="import-team" label="같이 쓸 팀" hint="고른 팀은 보기 권한을 받습니다." choices={teams.choices} empty="나만 보기" value={team} onPick={setTeam} />
        </>
      )}
      {found.skipped.length > 0 && (
        <div>
          <h3 className="part">가져오지 못하는 줄 {found.skipped.length}</h3>
          <ul className="points">
            {found.skipped.map(({ line, why }) => (
              <li key={line}>
                {line}번째 줄: {why}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Alert text={error} />
    </Dialog>
  );
}
