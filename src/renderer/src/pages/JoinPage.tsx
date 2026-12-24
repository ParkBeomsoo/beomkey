import { type FormEvent, useState } from 'react';
import type { GivenKeyView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { PasswordFields, passwordsOk, TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { PhoneWait } from '../components/PhoneWait.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

const AS_ROLE = { 관리자: '관리자로', 구성원: '구성원으로' };

/** 받은 초대 키나 다시 등록 키로 내 비밀번호와 핸드폰을 등록한다. */
export function JoinPage({ onBack }: { onBack: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [key, setKey] = useState('');
  const [given, setGiven] = useState<GivenKeyView | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [checked, setChecked] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!given) {
      void ask(async () => setGiven(await act('checkKey', [key])));
      return;
    }
    setChecked(true);
    if (passwordsOk(password, again)) void ask(() => act('join', [password]));
  };

  return (
    <main className="gate">
      <form className="sheet" onSubmit={submit} noValidate>
        <Button act="back" variant="ghost" icon="back" className="back" disabled={busy} onClick={onBack}>
          뒤로
        </Button>
        {view.waiting ? (
          <>
            <h1>핸드폰 등록</h1>
            <PhoneWait />
          </>
        ) : given ? (
          <>
            <h1>{given.name} 님, 반갑습니다</h1>
            <p>
              {given.kind === 'reissue'
                ? '새 비밀번호와 새 핸드폰을 등록하면 전에 보던 비밀번호가 그대로 보입니다.'
                : `${given.team ? `${given.team}의 ` : ''}${AS_ROLE[given.role]} 들어옵니다. 앞으로 쓸 비밀번호와 핸드폰을 등록해 주세요.`}
            </p>
            <PasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} checked={checked} />
            <Alert text={error} />
            <Button act="join" type="submit" size="lg" icon="phone" busy={busy}>
              핸드폰 등록하고 들어가기
            </Button>
          </>
        ) : (
          <>
            <h1>받은 키 넣기</h1>
            <p>관리자에게 받은 초대 키나 다시 등록 키 16글자를 넣어 주세요. 띄어쓰기와 줄표는 없어도 됩니다.</p>
            <TextField id="given-key" className="code" label="받은 키" placeholder="0000-0000-0000-0000" value={key} onText={setKey} autoFocus />
            <Alert text={error} />
            <Button act="check-key" type="submit" size="lg" busy={busy}>
              다음
            </Button>
          </>
        )}
      </form>
    </main>
  );
}
