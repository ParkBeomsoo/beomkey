import { useState } from 'react';
import type { TeamView } from '../../../shared/api.ts';
import { withObject } from '../../../shared/format.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { TextField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 팀을 만들거나 이름을 바꾸는 창 */
function NameDialog({ team, onDone, onClose }: { team: TeamView | null; onDone: (name: string) => void; onClose: () => void }) {
  const { act } = useVault();
  const { busy, error, ask } = useAsk();
  const [name, setName] = useState(team?.name ?? '');
  const save = (): void =>
    void ask(async () => {
      if (team) await act('renameTeam', [team.id, name], '팀 이름을 바꿨습니다.');
      else await act('createTeam', [name], '팀을 만들었습니다.');
      onDone(name.trim());
      onClose();
    });
  return (
    <Dialog
      title={team ? '팀 이름 바꾸기' : '새 팀'}
      text={team ? undefined : '팀에 권한을 주면 팀에 든 사람이 모두 그 비밀번호를 봅니다.'}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="save-team" type="submit" busy={busy}>
            {team ? '바꾸기' : '만들기'}
          </Button>
        </>
      }
    >
      <TextField id="team-name" label="팀 이름" error={error} value={name} onText={setName} autoFocus />
    </Dialog>
  );
}

function DeleteDialog({ team, onClose }: { team: TeamView; onClose: () => void }) {
  const { act } = useVault();
  const { busy, error, ask } = useAsk();
  return (
    <Dialog
      title={`${withObject(team.name)} 지울까요?`}
      text={
        team.items > 0
          ? `이 팀으로 받은 비밀번호 ${team.items}개의 권한이 함께 빠지고, 그 비밀번호는 '교체 필요'로 표시됩니다. 사람에게 따로 준 권한과 구성원은 그대로입니다.`
          : '구성원은 그대로이고 팀만 사라집니다.'
      }
      onClose={onClose}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button
            act="confirm-delete-team"
            variant="danger"
            busy={busy}
            onClick={() =>
              void ask(async () => {
                await act('deleteTeam', [team.id], `${withObject(team.name)} 지웠습니다.`);
                onClose();
              })
            }
          >
            팀 지우기
          </Button>
        </>
      }
    >
      <Alert text={error} />
    </Dialog>
  );
}

/** 팀에 든 사람을 표시로 넣고 뺀다. 누르면 바로 저장된다. */
function TeamDetail({ team, onBack, onRename, onDelete }: { team: TeamView; onBack: () => void; onRename: () => void; onDelete: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const inside = new Set(team.members);
  return (
    <>
      <header className="leaf-head">
        <Button act="back-to-list" variant="ghost" icon="back" className="to-list" onClick={onBack}>
          목록으로
        </Button>
        <div className="ttl">
          <h1>{team.name}</h1>
          <p className="muted">
            {team.items > 0 ? `비밀번호 ${team.items}개를 함께 봅니다.` : '아직 함께 보는 비밀번호가 없습니다. 비밀번호의 권한 바꾸기에서 팀을 더해 주세요.'}
          </p>
        </div>
        <div className="acts">
          <Button act="rename-team" variant="outline" icon="pencil" onClick={onRename}>
            이름 바꾸기
          </Button>
          <Button act="delete-team" variant="danger" icon="trash" onClick={onDelete}>
            지우기
          </Button>
        </div>
      </header>
      <div className="leaf-body">
        <Alert text={error} />
        <h2 className="part">팀에 든 사람 {inside.size}</h2>
        <ul className="ticks">
          {view.people.map((person) => {
            const has = inside.has(person.id);
            return (
              <li key={person.id}>
                <label className="tick">
                  <input
                    type="checkbox"
                    data-team-member={person.name}
                    checked={has}
                    disabled={busy}
                    onChange={() => void ask(() => act('setTeamMember', [team.id, person.id, !has], `${person.name} 님을 팀${has ? '에서 뺐습니다.' : '에 넣었습니다.'}`))}
                  />
                  <span className="grow">{person.name}</span>
                  <small className="muted">{person.team || '팀 없음'}</small>
                </label>
              </li>
            );
          })}
        </ul>
        <p className="why muted">사람을 빼면 이 팀으로 보던 비밀번호를 새 열쇠로 다시 암호화하고 '교체 필요'로 표시합니다.</p>
      </div>
    </>
  );
}

/** 팀: 권한을 묶어서 주는 단위. 관리자만 본다. */
export function TeamsPage() {
  const { view } = useVault();
  const [picked, setPicked] = useState('');
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'' | 'new' | 'rename' | 'delete'>('');
  const teams = view.teams.filter((team) => team.id !== 'all');
  const current = teams.find((team) => team.name === picked) ?? teams[0];
  return (
    <div className="split" data-open={open && current ? '' : undefined}>
      <section className="list" aria-label="팀 목록">
        <header className="list-head">
          <h1>팀</h1>
          <Button act="new-team" icon="plus" variant="outline" onClick={() => setDialog('new')}>
            새 팀
          </Button>
        </header>
        <div className="roll">
          {teams.length === 0 && (
            <div className="none">
              <h2>아직 만든 팀이 없습니다</h2>
              <p>팀을 만들어 권한을 주면, 새로 들어온 사람은 팀에 넣기만 해도 필요한 비밀번호를 봅니다.</p>
            </div>
          )}
          <ul className="rows">
            {teams.map((team) => (
              <li key={team.id}>
                <button
                  type="button"
                  className="row person"
                  data-team={team.name}
                  aria-current={team === current ? 'true' : undefined}
                  onClick={() => {
                    setPicked(team.name);
                    setOpen(true);
                  }}
                >
                  <span className="nm truncate">{team.name}</span>
                  <span className="id muted">{team.members.length}명</span>
                  <span className="state">비밀번호 {team.items}</span>
                </button>
              </li>
            ))}
          </ul>
          {teams.length > 0 && <p className="list-note muted">모두에게 주는 권한은 팀을 만들지 않고 '전 직원'으로 주면 됩니다.</p>}
        </div>
      </section>
      <main className="leaf">{current && <TeamDetail key={current.id} team={current} onBack={() => setOpen(false)} onRename={() => setDialog('rename')} onDelete={() => setDialog('delete')} />}</main>
      {dialog === 'new' && <NameDialog team={null} onDone={setPicked} onClose={() => setDialog('')} />}
      {dialog === 'rename' && current && <NameDialog team={current} onDone={setPicked} onClose={() => setDialog('')} />}
      {dialog === 'delete' && current && <DeleteDialog team={current} onClose={() => setDialog('')} />}
    </div>
  );
}
