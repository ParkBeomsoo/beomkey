import { useState } from 'react';
import type { IssuedKeyView } from '../../../shared/api.ts';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { Alert } from './Notice.tsx';

interface Props {
  issued: IssuedKeyView;
  kind: 'invite' | 'reissue';
  onClose: () => void;
}

/** 방금 만든 초대 키나 다시 등록 키. 이 창에서만 볼 수 있다. */
export function IssuedKey({ issued, kind, onClose }: Props) {
  const { act, view } = useVault();
  const [copied, setCopied] = useState(false);
  const { busy, error, ask } = useAsk();
  const again = kind === 'reissue';
  const copy = (): Promise<void> =>
    ask(async () => {
      await act('copyKey', [issued.code]);
      setCopied(true);
    });
  return (
    <Dialog
      title={again ? `${issued.name} 님의 다시 등록 키` : `${issued.name} 님의 초대 키`}
      text={again ? '예전 핸드폰으로는 열 수 없습니다. 이 키로 새 핸드폰을 등록하면 전에 보던 비밀번호가 그대로 보입니다.' : '파일과 이 키를 함께 전해 주세요. 받은 사람이 자기 비밀번호와 핸드폰을 등록합니다.'}
      onClose={onClose}
      footer={
        <Button act="close" variant="outline" onClick={onClose}>
          닫기
        </Button>
      }
    >
      <div className="issued">
        <output className="code" id="issued-key">
          {issued.code}
        </output>
        <Button act="copy-key" icon="copy" busy={busy} onClick={() => void copy()}>
          복사
        </Button>
      </div>
      <p className="note" role="status">
        {copied && `키를 복사했습니다. 복사한 내용은 ${view.times.clearSeconds}초 뒤 지워집니다.`}
      </p>
      <Alert text={error} />
      <ul className="points">
        <li>{issued.days}일 안에 한 번만 쓸 수 있습니다.</li>
        <li>파일과 키를 같은 곳으로 보내지 마세요. 예를 들어 파일은 공유 폴더로, 키는 전화로 전합니다.</li>
        <li>이 창을 닫으면 키를 다시 볼 수 없습니다. 잃어버리면 새로 만들면 됩니다.</li>
      </ul>
    </Dialog>
  );
}
