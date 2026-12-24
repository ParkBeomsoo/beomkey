import { type FormEvent, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { PasswordFields, passwordsOk, TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { PhoneWait } from '../components/PhoneWait.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 새 보관 파일. 만드는 사람이 첫 관리자가 된다. */
export function CreatePage({ onBack }: { onBack: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [name, setName] = useState('');
  const [myName, setMyName] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [checked, setChecked] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setChecked(true);
    if (!name.trim() || !myName.trim() || !passwordsOk(password, again)) return;
    void ask(() => act('createVault', [{ name, myName, password }]));
  };

  return (
    <main className="gate">
      <form className="sheet" onSubmit={submit} noValidate>
        <Button act="back" variant="ghost" icon="back" className="back" disabled={busy} onClick={onBack}>
          뒤로
        </Button>
        <h1>새 보관 파일 만들기</h1>
        {view.waiting ? (
          <PhoneWait />
        ) : (
          <>
            <p>만드는 사람이 첫 관리자가 되어 다른 사람을 초대합니다.</p>
            <TextField id="vault-name" label="파일 이름" hint="회사나 팀 이름처럼 알아보기 쉬운 것으로" error={checked && !name.trim() ? '파일 이름을 넣어 주세요.' : ''} value={name} onText={setName} autoFocus />
            <TextField id="my-name" label="내 이름" error={checked && !myName.trim() ? '이름을 넣어 주세요.' : ''} value={myName} onText={setMyName} />
            <PasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} checked={checked} />
            <Alert text={error} />
            <Button act="create-vault" type="submit" size="lg" icon="phone" busy={busy}>
              핸드폰 등록하고 만들기
            </Button>
          </>
        )}
      </form>
    </main>
  );
}
