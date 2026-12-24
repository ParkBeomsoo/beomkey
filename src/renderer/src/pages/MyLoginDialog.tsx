import { useState } from 'react';
import { call } from '../api/client.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { PasswordFields, passwordsOk, TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { PhoneWait } from '../components/PhoneWait.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 내 비밀번호나 핸드폰을 바꾼다. 지금 비밀번호와 지금 핸드폰이 맞아야 한다. */
export function MyLoginDialog({ what, onClose }: { what: 'password' | 'phone'; onClose: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [checked, setChecked] = useState(false);
  const forPassword = what === 'password';

  const close = (): void => {
    if (view.waiting) void call('cancelPhone');
    onClose();
  };
  const save = (): void => {
    setChecked(true);
    if (!current || (forPassword && !passwordsOk(password, again))) return;
    void ask(async () => {
      if (forPassword) await act('changePassword', [{ current, next: password }], '비밀번호를 바꿨습니다.');
      else await act('changePhone', [current], '핸드폰을 바꿨습니다.');
      onClose();
    });
  };

  return (
    <Dialog
      title={forPassword ? '내 비밀번호 바꾸기' : '내 핸드폰 바꾸기'}
      text={view.waiting ? undefined : forPassword ? '비밀번호를 넣은 뒤 핸드폰으로 한 번 승인합니다.' : '지금 핸드폰으로 먼저 승인하고, 이어서 새 핸드폰을 등록합니다.'}
      onClose={close}
      onSubmit={save}
      footer={
        !view.waiting && (
          <>
            <Button act="cancel" variant="outline" onClick={close}>
              취소
            </Button>
            <Button act={forPassword ? 'save-password' : 'save-phone'} type="submit" icon="phone" busy={busy}>
              {forPassword ? '승인하고 바꾸기' : '승인하고 새 핸드폰 등록'}
            </Button>
          </>
        )
      }
    >
      {view.waiting ? (
        <PhoneWait />
      ) : (
        <>
          <TextField
            id="current-password"
            type="password"
            autoComplete="current-password"
            label="지금 비밀번호"
            error={checked && !current ? '지금 비밀번호를 넣어 주세요.' : ''}
            value={current}
            onText={setCurrent}
            autoFocus
          />
          {forPassword && <PasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} checked={checked} />}
          <Alert text={error} />
        </>
      )}
    </Dialog>
  );
}
