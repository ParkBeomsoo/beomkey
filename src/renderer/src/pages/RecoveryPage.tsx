import { type FormEvent, useState } from 'react';
import type { PersonView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { namedChoices, PasswordFields, passwordsOk, SelectField, TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { PhoneWait } from '../components/PhoneWait.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 종이에 적은 복구 키로 관리자 한 명의 비밀번호와 핸드폰을 새로 등록한다. */
export function RecoveryPage({ onBack }: { onBack: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [key, setKey] = useState('');
  const [admins, setAdmins] = useState<PersonView[]>([]);
  const [member, setMember] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [checked, setChecked] = useState(false);
  const { choices, idOf } = namedChoices(admins);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (admins.length === 0) {
      void ask(async () => {
        const found = await act('checkRecovery', [key]);
        setAdmins(found);
        setMember(found[0]?.name ?? '');
      });
      return;
    }
    setChecked(true);
    if (passwordsOk(password, again)) void ask(() => act('recover', [{ member: idOf(member), password }]));
  };

  return (
    <main className="gate">
      <form className="sheet" onSubmit={submit} noValidate>
        <Button act="back" variant="ghost" icon="back" className="back" disabled={busy} onClick={onBack}>
          뒤로
        </Button>
        <h1>복구 키로 열기</h1>
        {view.waiting ? (
          <PhoneWait />
        ) : admins.length > 0 ? (
          <>
            <p>관리자의 비밀번호와 핸드폰을 새로 등록합니다. 쓴 복구 키는 버리고 새 복구 키를 드립니다.</p>
            <SelectField id="recovery-member" label="다시 등록할 관리자" choices={choices} value={member} onPick={setMember} />
            <PasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} checked={checked} />
            <Alert text={error} />
            <Button act="recover" type="submit" size="lg" icon="phone" busy={busy}>
              핸드폰 등록하고 열기
            </Button>
          </>
        ) : (
          <>
            <p>종이에 적어 둔 복구 키 32글자를 넣어 주세요. 관리자가 모두 들어오지 못할 때만 씁니다.</p>
            <TextField id="recovery-key" className="code" label="복구 키" value={key} onText={setKey} autoFocus />
            <Alert text={error} />
            <Button act="check-recovery" type="submit" size="lg" busy={busy}>
              다음
            </Button>
          </>
        )}
      </form>
    </main>
  );
}
