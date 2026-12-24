import { type FormEvent, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { PasswordFields, passwordsOk, TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { PhoneWait } from '../components/PhoneWait.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 키 없이 가입을 신청한다. 관리자가 확인 번호를 맞춰 보고 승인해야 열린다. */
export function RequestPage({ onBack }: { onBack: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [checked, setChecked] = useState(false);
  const [number, setNumber] = useState('');

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setChecked(true);
    if (name.trim() && passwordsOk(password, again)) void ask(async () => setNumber(await act('requestJoin', [{ name, password }])));
  };

  if (number)
    return (
      <main className="gate">
        <section className="sheet">
          <h1>가입을 신청했습니다</h1>
          <p>관리자에게 직접 만나거나 전화로 아래 확인 번호를 알려 주세요. 관리자 화면에 같은 번호가 보이면 승인해 줍니다.</p>
          <div>
            <p className="muted">확인 번호</p>
            <output className="big-number" id="confirm-number">
              {number}
            </output>
          </div>
          <p className="muted">메신저로 보내면 중간에서 바꿔치기할 수 있어 말로 전하는 편이 안전합니다.</p>
          <Button act="back-to-login" variant="outline" size="lg" onClick={onBack}>
            로그인 화면으로
          </Button>
        </section>
      </main>
    );

  return (
    <main className="gate">
      <form className="sheet" onSubmit={submit} noValidate>
        <Button act="back" variant="ghost" icon="back" className="back" disabled={busy} onClick={onBack}>
          뒤로
        </Button>
        <h1>가입 신청</h1>
        {view.waiting ? (
          <PhoneWait />
        ) : (
          <>
            <p>이름과 앞으로 쓸 비밀번호, 핸드폰을 등록하면 관리자에게 신청이 갑니다.</p>
            <TextField id="join-name" label="이름" error={checked && !name.trim() ? '이름을 넣어 주세요.' : ''} value={name} onText={setName} autoFocus />
            <PasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} checked={checked} />
            <Alert text={error} />
            <Button act="send-request" type="submit" size="lg" icon="phone" busy={busy}>
              핸드폰 등록하고 신청
            </Button>
          </>
        )}
      </form>
    </main>
  );
}
