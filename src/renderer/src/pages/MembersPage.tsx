import { useEffect, useState } from 'react';
import type { InviteView, RequestView } from '../../../shared/api.ts';
import { formatMoment } from '../../../shared/format.ts';
import { call } from '../api/client.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { namedChoices, SelectField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { InviteDialog } from './InviteDialog.tsx';
import { MemberDetail } from './MemberDetail.tsx';
import { OffboardPage } from './OffboardPage.tsx';

/** 가입 신청을 승인하거나 거절하는 창 */
function RequestDialog({ request, reject, onClose }: { request: RequestView; reject: boolean; onClose: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [team, setTeam] = useState('');
  const [number, setNumber] = useState('');
  const teams = namedChoices(view.teams.filter(({ id }) => id !== 'all'));
  useEffect(() => {
    if (!reject) void ask(async () => setNumber(await call('requestNumber', request.id)));
  }, [ask, reject, request.id]);
  const finish = (): void =>
    void ask(async () => {
      if (reject) await act('reject', [request.id], '가입 신청을 거절했습니다.');
      else await act('approve', [request.id, teams.idOf(team)], `${request.name} 님의 가입을 승인했습니다.`);
      onClose();
    });
  return (
    <Dialog
      title={reject ? `${request.name} 님의 신청을 거절할까요?` : `${request.name} 님의 가입 승인`}
      text={reject ? '신청이 사라집니다. 필요하면 다시 신청할 수 있습니다.' : '신청한 사람에게 직접 물어 화면에 뜬 번호와 같은지 확인해 주세요. 다르면 다른 사람이 보낸 신청입니다.'}
      onClose={onClose}
      onSubmit={finish}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          {reject ? (
            <Button act="confirm-reject" type="submit" variant="danger" busy={busy}>
              거절
            </Button>
          ) : (
            <Button act="confirm-approve" type="submit" busy={busy} disabled={!number}>
              번호가 같습니다, 승인
            </Button>
          )}
        </>
      }
    >
      {!reject && (
        <>
          <div>
            <p className="muted">확인 번호</p>
            <output className="big-number" id="confirm-number">
              {number || '확인하는 중'}
            </output>
          </div>
          <SelectField id="approve-team" label="넣을 팀" empty="팀 없이" choices={teams.choices} value={team} onPick={setTeam} />
        </>
      )}
      <Alert text={error} />
    </Dialog>
  );
}

const Requests = ({ list, now, onAnswer }: { list: RequestView[]; now: number; onAnswer: (request: RequestView, reject: boolean) => void }) =>
  list.length > 0 && (
    <section aria-label="가입 신청">
      <h2 className="group">가입 신청 {list.length}</h2>
      <ul className="rows">
        {list.map((request) => (
          <li key={request.id} className="waiting-row" data-request={request.name}>
            <b>{request.name}</b>
            <small className="muted">{formatMoment(request.at, now)} 신청</small>
            <div className="buttons">
              <Button act="approve" size="sm" onClick={() => onAnswer(request, false)}>
                승인
              </Button>
              <Button act="reject" size="sm" variant="outline" onClick={() => onAnswer(request, true)}>
                거절
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );

const Invites = ({ list }: { list: InviteView[] }) => {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  if (list.length === 0) return null;
  return (
    <section aria-label="초대한 사람">
      <h2 className="group">초대함 {list.length}</h2>
      <Alert text={error} />
      <ul className="rows">
        {list.map((invite) => (
          <li key={invite.id} className="waiting-row" data-invite={invite.name}>
            <b>{invite.name}</b>
            <small className="muted">
              {invite.team && `${invite.team} · `}
              {invite.until > view.now ? `${formatMoment(invite.until, view.now)}까지` : '기간이 지났습니다'}
            </small>
            <div className="buttons">
              <Button act="cancel-invite" size="sm" variant="outline" busy={busy} onClick={() => void ask(() => act('cancelInvite', [invite.id], '초대를 취소했습니다.'))}>
                초대 취소
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** 구성원: 초대·승인·정지·퇴사. 관리자만 본다. */
export function MembersPage({ onCheck }: { onCheck: () => void }) {
  const { view } = useVault();
  const [picked, setPicked] = useState('');
  const [open, setOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [answer, setAnswer] = useState<{ request: RequestView; reject: boolean } | null>(null);
  const [leaving, setLeaving] = useState('');
  const current = view.members.find((member) => member.id === picked) ?? view.members[0];
  const here = view.members.filter((member) => member.status !== '퇴사');
  const gone = view.members.filter((member) => member.status === '퇴사');

  const leaver = view.members.find((member) => member.id === leaving);
  if (leaver) return <OffboardPage member={leaver} onClose={() => setLeaving('')} onCheck={onCheck} />;

  const list = (title: string, members: typeof here) =>
    members.length > 0 && (
      <section aria-label={title}>
        <h2 className="group">
          {title} {members.length}
        </h2>
        <ul className="rows">
          {members.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                className="row person"
                data-member={member.name}
                data-role={member.role}
                aria-current={member === current ? 'true' : undefined}
                onClick={() => {
                  setPicked(member.id);
                  setOpen(true);
                }}
              >
                <span className="nm truncate">{member.name}</span>
                <span className="id muted truncate">{member.team || '팀 없음'}</span>
                <span className="state">{member.status === '사용 중' ? (member.role === '관리자' ? '관리자' : '') : member.status}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="split" data-open={open ? '' : undefined}>
      <section className="list" aria-label="구성원 목록">
        <header className="list-head">
          <h1>구성원</h1>
          <Button act="new-invite" icon="plus" variant="outline" onClick={() => setInviting(true)}>
            초대하기
          </Button>
        </header>
        <div className="roll">
          <Requests list={view.requests} now={view.now} onAnswer={(request, reject) => setAnswer({ request, reject })} />
          <Invites list={view.invites} />
          {list('구성원', here)}
          {list('퇴사', gone)}
        </div>
      </section>
      <main className="leaf">{current && <MemberDetail key={current.id} member={current} onBack={() => setOpen(false)} onOffboard={() => setLeaving(current.id)} />}</main>
      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
      {answer && <RequestDialog {...answer} onClose={() => setAnswer(null)} />}
    </div>
  );
}
