import { type ReactNode, useState } from 'react';
import { TIME_CHOICES, type Times } from '../../../core/settings.ts';
import type { ImportView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { SelectField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { ImportDialog } from './ImportDialog.tsx';
import { MyLoginDialog } from './MyLoginDialog.tsx';
import { TrashList } from './TrashList.tsx';

const TIMES: { name: keyof Times; id: string; label: string; unit: string }[] = [
  { name: 'lockMinutes', id: 'lock-minutes', label: '쓰지 않으면 잠그기', unit: '분' },
  { name: 'clearSeconds', id: 'clear-seconds', label: '복사한 내용 지우기', unit: '초 뒤' },
  { name: 'inviteDays', id: 'invite-days', label: '초대 키 유효 기간', unit: '일' },
];

const Line = ({ name, text, children }: { name: string; text: ReactNode; children: ReactNode }) => (
  <div className="form-row">
    <div className="form-name">{name}</div>
    <div className="form-value">
      <span className="grow">{text}</span>
      {children}
    </div>
  </div>
);

/** 모두에게 똑같이 적용되는 시간. 관리자만 바꾼다. */
function SafetyTimes() {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [times, setTimes] = useState(view.times);
  const same = TIMES.every(({ name }) => times[name] === view.times[name]);
  return (
    <>
      <div className="times">
        {TIMES.map(({ name, id, label, unit }) => (
          <SelectField
            key={name}
            id={id}
            label={label}
            choices={TIME_CHOICES[name].map((value) => ({ value: String(value), label: `${value}${unit}` }))}
            value={String(times[name])}
            onPick={(value) => setTimes({ ...times, [name]: Number(value) })}
          />
        ))}
        <Button act="save-times" variant="outline" disabled={same} busy={busy} onClick={() => void ask(() => act('setTimes', [times], '보안 시간을 바꿨습니다.'))}>
          저장
        </Button>
      </div>
      <Alert text={error} />
    </>
  );
}

export function SettingsPage() {
  const { view, act, say } = useVault();
  const { busy, error, ask } = useAsk();
  const [dialog, setDialog] = useState<'' | 'password' | 'phone' | 'export' | 'recovery'>('');
  const [found, setFound] = useState<ImportView | null>(null);
  const isAdmin = view.me?.role === '관리자';
  const close = (): void => setDialog('');

  const merge = (): void =>
    void ask(async () => {
      const added = await act('mergeCopy', []);
      if (added !== null) say(added > 0 ? `사본을 합쳤습니다. 이 파일에 없던 변경 ${added}개를 가져왔습니다.` : '사본을 합쳤습니다. 새로 가져온 변경은 없습니다.');
    });
  const exportAll = (): void =>
    void ask(async () => {
      const rows = await act('exportCsv', []);
      if (rows !== null) say(`${rows}개를 표 파일로 내보냈습니다. 다 쓴 뒤에는 꼭 지워 주세요.`);
      close();
    });

  return (
    <main className="page">
      <header className="page-head">
        <div className="ttl">
          <h1>설정</h1>
          <p className="muted">
            {view.me?.name} · {view.me?.role}
            {view.me?.team && ` · ${view.me.team}`}
          </p>
        </div>
      </header>
      <div className="page-body">
        <Alert text={dialog ? '' : error} />
        <section>
          <h2 className="part">내 로그인</h2>
          <Line name="비밀번호" text="파일을 열 때 핸드폰과 함께 쓰는 비밀번호입니다.">
            <Button act="change-password" variant="outline" size="sm" onClick={() => setDialog('password')}>
              바꾸기
            </Button>
          </Line>
          <Line name="핸드폰" text="새 핸드폰으로 옮기기 전에 여기서 먼저 바꿉니다.">
            <Button act="change-phone" variant="outline" size="sm" onClick={() => setDialog('phone')}>
              바꾸기
            </Button>
          </Line>
        </section>

        {isAdmin && (
          <section>
            <h2 className="part">보안 시간</h2>
            <SafetyTimes />
          </section>
        )}

        <section>
          <h2 className="part">파일</h2>
          <Line name="위치" text={<span className="path">{view.file?.path}</span>}>
            {null}
          </Line>
          <Line name="사본 합치기" text="공유 폴더가 만든 사본이나 메일로 받은 사본에 있는 변경을 이 파일로 가져옵니다.">
            <Button act="merge-copy" variant="outline" size="sm" busy={busy && !dialog} onClick={merge}>
              사본 고르기
            </Button>
          </Line>
          <Line name="표 파일 가져오기" text="다른 비밀번호 프로그램이나 엑셀에서 저장한 CSV 파일을 읽습니다.">
            <Button act="import-csv" variant="outline" size="sm" busy={busy && !dialog} onClick={() => void ask(async () => setFound(await act('pickImport', [])))}>
              파일 고르기
            </Button>
          </Line>
          {isAdmin && (
            <Line name="표 파일 내보내기" text="내가 볼 수 있는 비밀번호를 암호화하지 않은 CSV로 저장합니다.">
              <Button act="export-csv" variant="danger" size="sm" onClick={() => setDialog('export')}>
                내보내기
              </Button>
            </Line>
          )}
          {isAdmin && (
            <Line name="복구 키" text="종이를 잃어버렸거나 다른 사람이 봤으면 새로 만듭니다.">
              <Button act="new-recovery" variant="outline" size="sm" onClick={() => setDialog('recovery')}>
                새로 만들기
              </Button>
            </Line>
          )}
        </section>

        <section>
          <h2 className="part">휴지통</h2>
          <TrashList />
        </section>
      </div>

      {(dialog === 'password' || dialog === 'phone') && <MyLoginDialog what={dialog} onClose={close} />}
      {found && <ImportDialog found={found} onClose={() => setFound(null)} />}
      {dialog === 'export' && (
        <Dialog
          title="암호를 풀어서 내보낼까요?"
          text="내보낸 표 파일은 암호화되지 않습니다. 그 파일을 얻은 사람은 누구나 읽을 수 있습니다. 누가 내보냈는지 기록에 남습니다."
          onClose={close}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={close}>
                취소
              </Button>
              <Button act="confirm-export" variant="danger" busy={busy} onClick={exportAll}>
                내보내기
              </Button>
            </>
          }
        >
          <Alert text={error} />
        </Dialog>
      )}
      {dialog === 'recovery' && (
        <Dialog
          title="복구 키를 새로 만들까요?"
          text="만드는 순간부터 예전 복구 키로는 열 수 없습니다. 새 키는 한 번만 보여 주니 적을 종이를 먼저 준비해 주세요."
          onClose={close}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={close}>
                취소
              </Button>
              <Button act="confirm-new-recovery" busy={busy} onClick={() => void ask(() => act('renewRecovery', []))}>
                새로 만들기
              </Button>
            </>
          }
        >
          <Alert text={error} />
        </Dialog>
      )}
    </main>
  );
}
