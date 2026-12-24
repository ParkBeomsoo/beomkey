import { useState } from 'react';
import { type IssuedKeyView, ROLE_NAMES, type RoleName } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { namedChoices, SelectField, TextField } from '../components/Field.tsx';
import { IssuedKey } from '../components/IssuedKey.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 이름·팀·역할을 정해 초대 키를 만든다. */
export function InviteDialog({ onClose }: { onClose: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [name, setName] = useState('');
  const [team, setTeam] = useState('');
  const [role, setRole] = useState<RoleName>('구성원');
  const [checked, setChecked] = useState(false);
  const [issued, setIssued] = useState<IssuedKeyView | null>(null);
  const teams = namedChoices(view.teams.filter(({ id }) => id !== 'all'));

  if (issued) return <IssuedKey issued={issued} kind="invite" onClose={onClose} />;

  const make = (): void => {
    setChecked(true);
    if (name.trim()) void ask(async () => setIssued(await act('invite', [{ name, team: teams.idOf(team), role }])));
  };
  return (
    <Dialog
      title="구성원 초대"
      text={`초대 키를 만들어 전해 주면, 받은 사람이 자기 비밀번호와 핸드폰을 등록하고 바로 들어옵니다.`}
      onClose={onClose}
      onSubmit={make}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="make-invite" type="submit" busy={busy}>
            초대 키 만들기
          </Button>
        </>
      }
    >
      <TextField id="invite-name" label="이름" error={checked && !name.trim() ? '이름을 넣어 주세요.' : ''} value={name} onText={setName} autoFocus />
      <SelectField id="invite-team" label="팀" hint="팀이 볼 수 있는 비밀번호를 바로 보게 됩니다." empty="팀 없이" choices={teams.choices} value={team} onPick={setTeam} />
      <SelectField
        id="invite-role"
        label="역할"
        hint="관리자는 구성원과 팀을 관리하고, 까닭을 남기면 모든 비밀번호를 열 수 있습니다."
        choices={ROLE_NAMES.map((value) => ({ value, label: value }))}
        value={role}
        onPick={(value) => setRole(value === '관리자' ? '관리자' : '구성원')}
      />
      <Alert text={error} />
    </Dialog>
  );
}
