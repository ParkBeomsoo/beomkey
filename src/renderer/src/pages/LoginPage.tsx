import { type FormEvent, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { TextField } from '../components/Field.tsx';
import { Icon, Logo } from '../components/Icon.tsx';
import { Alert } from '../components/Notice.tsx';
import { PhoneWait } from '../components/PhoneWait.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

const WHY_LOCKED = {
  '': '',
  button: '잠겼습니다. 다시 열려면 비밀번호와 핸드폰이 필요합니다.',
  idle: '한동안 쓰지 않아 잠겼습니다. 다시 열려면 비밀번호와 핸드폰이 필요합니다.',
  access: '접근 권한이 바뀌어 잠겼습니다. 열리지 않으면 관리자에게 물어보세요.',
};

/** 비밀번호를 넣고 핸드폰으로 승인해 파일을 연다. */
export function LoginPage({ onWay }: { onWay: (way: 'join' | 'request' | 'recovery') => void }) {
  const { view, act, say } = useVault();
  const { busy, error, ask } = useAsk();
  const [password, setPassword] = useState('');

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void ask(async () => {
      const restored = await act('login', [password]);
      if (restored) say(restored);
    });
  };

  return (
    <main className="gate">
      <form className="sheet" onSubmit={submit} noValidate>
        <Logo />
        <h1>{view.file?.name}</h1>
        {view.waiting ? (
          <PhoneWait />
        ) : (
          <>
            {view.lockedBy && !error && (
              <p className="note">
                <Icon name="lock" />
                {WHY_LOCKED[view.lockedBy]}
              </p>
            )}
            <TextField id="login-password" type="password" autoComplete="current-password" label="비밀번호" value={password} onText={setPassword} autoFocus />
            <Alert text={error} />
            <Button act="open-with-phone" type="submit" size="lg" icon="phone" busy={busy}>
              {busy ? '여는 중' : '핸드폰으로 승인하고 열기'}
            </Button>
            <ul className="ways">
              <li>
                <span>처음 쓰거나 핸드폰을 바꿨나요?</span>
                <Button act="use-key" variant="ghost" size="sm" onClick={() => onWay('join')}>
                  받은 키로 등록
                </Button>
              </li>
              <li>
                <span>아직 키를 받지 않았나요?</span>
                <Button act="request-join" variant="ghost" size="sm" onClick={() => onWay('request')}>
                  가입 신청
                </Button>
              </li>
              <li>
                <span>관리자인데 핸드폰을 잃었나요?</span>
                <Button act="use-recovery" variant="ghost" size="sm" onClick={() => onWay('recovery')}>
                  복구 키로 열기
                </Button>
              </li>
              <li>
                <span>이 파일이 아닌가요?</span>
                <Button act="other-file" variant="ghost" size="sm" onClick={() => void act('closeFile', [])}>
                  다른 파일
                </Button>
              </li>
            </ul>
          </>
        )}
      </form>
    </main>
  );
}
