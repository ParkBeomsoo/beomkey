import { useState } from 'react';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { TextField } from '../components/Field.tsx';
import { Plain } from '../components/Secret.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import type { Result } from '../api/client.ts';

/** 관리자가 권한 없는 비밀번호를 까닭을 남기고 연다. */
export function HandoverDialog({ item, onClose }: { item: { id: string; name: string }; onClose: () => void }) {
  const { act } = useVault();
  const { busy, error, ask } = useAsk();
  const [reason, setReason] = useState('');
  const [content, setContent] = useState<Result<'openForHandover'> | null>(null);

  if (content)
    return (
      <Dialog
        title={content.name}
        text="인수인계용으로 연 것이 기록에 남았습니다."
        onClose={onClose}
        footer={
          <Button act="close" onClick={onClose}>
            닫기
          </Button>
        }
      >
        <div>
          <div className="form-row">
            <div className="form-name">비밀번호</div>
            <div className="form-value">
              <Plain text={content.password} id="handover-password" />
            </div>
          </div>
          <div className="form-row">
            <div className="form-name">아이디</div>
            <div className="form-value code">{content.account || '없음'}</div>
          </div>
          <div className="form-row">
            <div className="form-name">주소</div>
            <div className="form-value">{content.url || '없음'}</div>
          </div>
          <div className="form-row">
            <div className="form-name">메모</div>
            <div className="form-value">{content.memo || '없음'}</div>
          </div>
        </div>
      </Dialog>
    );

  return (
    <Dialog
      title={`${item.name} 열기`}
      text="권한을 받지 않은 비밀번호입니다. 여는 까닭을 적으면 다른 관리자도 볼 수 있게 기록에 남깁니다."
      onClose={onClose}
      onSubmit={() => void ask(async () => setContent(await act('openForHandover', [item.id, reason])))}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="confirm-handover" type="submit" busy={busy}>
            기록을 남기고 열기
          </Button>
        </>
      }
    >
      <TextField id="handover-reason" label="까닭" placeholder="예: 담당자 휴가 중 거래처 문의" error={error} value={reason} onText={setReason} autoFocus />
    </Dialog>
  );
}
