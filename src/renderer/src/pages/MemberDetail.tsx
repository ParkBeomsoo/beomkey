import { useState } from 'react';
import { type IssuedKeyView, type MemberView, ROLE_NAMES, type RoleName } from '../../../shared/api.ts';
import { formatDay } from '../../../shared/format.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Select } from '../components/Field.tsx';
import { IssuedKey } from '../components/IssuedKey.tsx';
import { Level } from '../components/KeyAccess.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { HandoverDialog } from './HandoverDialog.tsx';

/** 구성원 한 사람: 역할, 볼 수 있는 비밀번호, 정지·퇴사 */
export function MemberDetail({ member, onBack, onOffboard }: { member: MemberView; onBack: () => void; onOffboard: () => void }) {
  const { act } = useVault();
  const { busy, error, ask } = useAsk();
  const [role, setRole] = useState<RoleName>(member.role);
  const [dialog, setDialog] = useState<'' | 'suspend' | 'reissue'>('');
  const [issued, setIssued] = useState<IssuedKeyView | null>(null);
  const [opening, setOpening] = useState<{ id: string; name: string } | null>(null);
  const gone = member.status === '퇴사';
  const locked = member.lastAdmin || member.me;
  const why = member.lastAdmin
    ? '관리자가 한 명뿐이라 역할을 바꾸거나 정지·퇴사 처리할 수 없습니다. 다른 사람을 먼저 관리자로 바꿔 주세요.'
    : member.me
      ? '내 계정은 다른 관리자가 정지하거나 퇴사 처리해야 합니다.'
      : '';

  return (
    <>
      <header className="leaf-head">
        <Button act="back-to-list" variant="ghost" icon="back" className="to-list" onClick={onBack}>
          목록으로
        </Button>
        <div className="ttl">
          <h1>{member.name}</h1>
          <p className="muted">
            {member.team || '팀 없음'} · {formatDay(member.since)}부터{gone && member.leftAt ? ` ${formatDay(member.leftAt)}까지` : ''}
          </p>
        </div>
        {!gone && (
          <div className="acts">
            <Button act="offboard" variant="danger" disabled={locked} onClick={onOffboard}>
              퇴사 처리
            </Button>
          </div>
        )}
      </header>
      <div className="leaf-body">
        <Alert text={error} />
        <div className="form-row">
          <div className="form-name">상태</div>
          <div className="form-value">
            <span className="grow">{member.status}</span>
            {member.status === '사용 중' && (
              <Button act="suspend" variant="outline" size="sm" disabled={locked} onClick={() => setDialog('suspend')}>
                일시 정지
              </Button>
            )}
            {member.status === '정지' && (
              <Button act="resume" variant="outline" size="sm" busy={busy} onClick={() => void ask(() => act('resume', [member.id], `${member.name} 님의 정지를 풀었습니다.`))}>
                정지 풀기
              </Button>
            )}
          </div>
        </div>
        {!gone && (
          <div className="form-row">
            <div className="form-name">
              <label htmlFor="member-role">역할</label>
            </div>
            <div className="form-value">
              <span className="grow">
                <Select
                  id="member-role"
                  choices={ROLE_NAMES.map((value) => ({ value, label: value }))}
                  value={role}
                  disabled={member.lastAdmin || member.status !== '사용 중'}
                  onPick={(value) => setRole(value === '관리자' ? '관리자' : '구성원')}
                />
              </span>
              <Button act="save-role" variant="outline" size="sm" disabled={role === member.role} busy={busy} onClick={() => void ask(() => act('setRole', [member.id, role], '역할을 바꿨습니다.'))}>
                바꾸기
              </Button>
            </div>
          </div>
        )}
        {!gone && (
          <div className="form-row">
            <div className="form-name">핸드폰</div>
            <div className="form-value">
              <span className="grow">잃어버렸거나 비밀번호를 잊었으면 새로 등록하게 합니다.</span>
              <Button act="reissue-phone" variant="outline" size="sm" disabled={locked || member.status === '정지'} onClick={() => setDialog('reissue')}>
                다시 등록 키
              </Button>
            </div>
          </div>
        )}
        {why && !gone && <p className="why muted">{why}</p>}

        {!gone && (
          <>
            <h2 className="part">볼 수 있는 비밀번호 {member.held.length}</h2>
            {member.held.length === 0 ? (
              <p className="muted">권한을 받은 비밀번호가 없습니다.</p>
            ) : (
              <ul className="held">
                {member.held.map((item) => (
                  <li key={item.id} data-held={item.name}>
                    <b className="grow">{item.name}</b>
                    <Level level={item.level} />
                    {!item.mine && (
                      <Button act="open-for-handover" variant="outline" size="sm" onClick={() => setOpening(item)}>
                        인수인계용으로 열기
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {gone && <p className="muted">로그인 정보와 열쇠는 퇴사 처리할 때 지웠습니다. 이름은 기록을 알아보기 위해 3년 동안만 남습니다.</p>}
      </div>

      {dialog === 'suspend' && (
        <Dialog
          title={`${member.name} 님을 일시 정지할까요?`}
          text="정지를 풀 때까지 파일을 열 수 없습니다. 지금 열어 둔 화면도 잠깁니다. 권한은 그대로 남습니다."
          onClose={() => setDialog('')}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={() => setDialog('')}>
                취소
              </Button>
              <Button
                act="confirm-suspend"
                variant="danger"
                busy={busy}
                onClick={() =>
                  void ask(async () => {
                    await act('suspend', [member.id], `${member.name} 님을 일시 정지했습니다.`);
                    setDialog('');
                  })
                }
              >
                일시 정지
              </Button>
            </>
          }
        />
      )}
      {dialog === 'reissue' && (
        <Dialog
          title={`${member.name} 님의 다시 등록 키를 만들까요?`}
          text="만드는 순간부터 예전 핸드폰과 비밀번호로는 열 수 없습니다."
          onClose={() => setDialog('')}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={() => setDialog('')}>
                취소
              </Button>
              <Button
                act="confirm-reissue"
                busy={busy}
                onClick={() =>
                  void ask(async () => {
                    setIssued(await act('reissue', [member.id]));
                    setDialog('');
                  })
                }
              >
                키 만들기
              </Button>
            </>
          }
        />
      )}
      {issued && <IssuedKey issued={issued} kind="reissue" onClose={() => setIssued(null)} />}
      {opening && <HandoverDialog item={opening} onClose={() => setOpening(null)} />}
    </>
  );
}
