import { useState } from 'react';
import { FOLDER_MAX } from '../../../core/settings.ts';
import type { FolderResultView, ItemView } from '../../../shared/api.ts';
import { accessChanges, AccessEditor } from '../components/AccessEditor.tsx';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { ACCESS_ABOUT, REMOVE_NOTE } from './AccessDialog.tsx';
import { sharedHolders } from './folders.ts';

const report = (did: string, { changed, skipped }: FolderResultView): string => `비밀번호 ${changed}개${did}${skipped > 0 ? ` 권한이 모자란 ${skipped}개는 그대로 두었습니다.` : ''}`;

/** 폴더 하나의 이름과, 안에 든 비밀번호 모두의 권한을 한꺼번에 바꾼다. */
export function FolderDialog({ folder, items, onClose }: { folder: string; items: readonly ItemView[]; onClose: () => void }) {
  const { view, act, say } = useVault();
  const { busy, error, ask } = useAsk();
  const managed = items.filter((item) => item.level === '관리');
  const [name, setName] = useState(folder);
  const [before] = useState(() => sharedHolders(managed));
  const [holders, setHolders] = useState(before);
  const left = items.length - managed.length;

  const save = (): void =>
    void ask(async () => {
      const notes: string[] = [];
      const changes = accessChanges(before, holders);
      if (changes.length > 0) notes.push(report('의 권한을 바꿨습니다.', await act('setFolderAccess', [folder, changes])));
      const next = name.trim();
      if (next !== folder) notes.push(report(next ? `를 '${next}' 폴더로 옮겼습니다.` : '를 폴더에서 꺼냈습니다.', await act('renameFolder', [folder, next])));
      if (notes.length > 0) say(notes.join(' '));
      onClose();
    });

  return (
    <Dialog
      title={`'${folder}' 폴더`}
      text={`비밀번호 ${items.length}개가 들어 있습니다.`}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="save-folder" type="submit" busy={busy}>
            저장
          </Button>
        </>
      }
    >
      <TextField id="folder-name" label="폴더 이름" maxLength={FOLDER_MAX} hint="비우고 저장하면 폴더를 없애고, 안의 비밀번호는 폴더 없이 둡니다. 비밀번호는 지워지지 않습니다." value={name} onText={setName} />
      {managed.length > 0 ? (
        <>
          <div className="access-about">
            <h3>폴더 전체 권한</h3>
            <p className="hint muted">
              이 폴더에서 내가 관리하는 비밀번호 {managed.length}개에 한꺼번에 적용합니다.{left > 0 && ` 관리 권한이 없는 ${left}개는 그대로 둡니다.`} '서로 다름'은 비밀번호마다 권한이 다르다는 뜻이고, 고르지 않으면 건드리지 않습니다.
            </p>
            <p className="hint muted">{ACCESS_ABOUT}</p>
          </div>
          <AccessEditor holders={holders} onChange={setHolders} people={view.people} teams={view.teams} />
          <p className="hint muted">{REMOVE_NOTE}</p>
        </>
      ) : (
        <p className="hint muted">이 폴더에는 내가 관리하는 비밀번호가 없어 권한은 바꿀 수 없습니다.</p>
      )}
      <Alert text={error} />
    </Dialog>
  );
}
