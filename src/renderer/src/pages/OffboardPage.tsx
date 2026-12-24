import { useState } from 'react';
import type { MemberView } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { namedChoices, SelectField } from '../components/Field.tsx';
import { Icon } from '../components/Icon.tsx';
import { Alert } from '../components/Notice.tsx';
import { PasswordPair } from '../components/PasswordPair.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 퇴사 처리: 관리하던 비밀번호를 하나씩 넘기고, 끝나면 바꿔야 할 것을 알려 준다. */
export function OffboardPage({ member, onClose, onCheck }: { member: MemberView; onClose: () => void; onCheck: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  // 처리하는 동안 목록이 바뀌어도 시작할 때 본 것을 넘긴다.
  const [managed] = useState(() => member.held.filter((item) => item.level === '관리'));
  const [give, setGive] = useState<Record<string, string>>({});
  const [everyone, setEveryone] = useState('');
  const [asking, setAsking] = useState(false);
  const [seen, setSeen] = useState<string[] | null>(null);
  const active = new Set(view.members.filter((other) => other.status === '사용 중' && other.id !== member.id).map((other) => other.id));
  const people = namedChoices(
    view.people.filter((person) => active.has(person.id)),
    (person, name) => (person.team ? `${name} (${person.team})` : name),
  );
  const left = managed.filter((item) => !give[item.id]).length;

  if (seen)
    return (
      <main className="page">
        <header className="page-head">
          <h1>{member.name} 님의 퇴사 처리를 마쳤습니다</h1>
        </header>
        <div className="page-body">
          <p className="note">
            <Icon name="check" />
            로그인 정보와 열쇠를 지우고, 볼 수 있던 비밀번호를 모두 새 열쇠로 다시 암호화했습니다.
          </p>
          {seen.length > 0 && (
            <>
              <h2 className="part">교체해야 할 비밀번호 {seen.length}</h2>
              <p>퇴사하기 전에 본 비밀번호는 기억하고 있을 수 있습니다. 각 사이트에서 새 비밀번호로 바꾼 뒤 여기에도 넣어 주세요.</p>
              <ul className="held">
                {seen.map((name, index) => (
                  <li key={index}>
                    <b className="grow">{name}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="buttons">
            {seen.length > 0 && (
              <Button act="go-check" onClick={onCheck}>
                교체할 비밀번호 보기
              </Button>
            )}
            <Button act="close" variant="outline" onClick={onClose}>
              구성원으로
            </Button>
          </div>
        </div>
      </main>
    );

  return (
    <main className="page">
      <header className="page-head">
        <div className="ttl">
          <h1>{member.name} 님 퇴사 처리</h1>
          <p className="muted">
            {managed.length > 0 ? `관리하던 비밀번호 ${managed.length}개를 넘겨받을 사람을 정해 주세요.` : '관리하던 비밀번호가 없어 바로 끝낼 수 있습니다.'}
          </p>
        </div>
        <Button act="cancel-offboard" variant="outline" onClick={onClose}>
          취소
        </Button>
      </header>
      <div className="page-body">
        {managed.length > 0 && (
          <>
            <div className="give-all">
              <SelectField id="successor-all" label="한꺼번에 넘기기" empty="넘겨받을 사람" choices={people.choices} value={everyone} onPick={setEveryone} />
              <Button act="apply-all" variant="outline" disabled={!everyone} onClick={() => setGive(Object.fromEntries(managed.map((item) => [item.id, everyone])))}>
                모두 이 사람에게
              </Button>
            </div>
            <div className="deed">
              <div className="pair pair-head" aria-hidden="true">
                <div>넘기는 사람</div>
                <div>넘겨받을 사람</div>
              </div>
              <ul>
                {managed.map((item) => (
                  <PasswordPair key={item.id} item={item.name} from={member.name} to={give[item.id] ?? ''} people={people.choices} onPick={(name) => setGive({ ...give, [item.id]: name })} />
                ))}
              </ul>
            </div>
          </>
        )}
        <Alert text={error} />
        <div className="buttons">
          <Button act="finish-offboard" size="lg" disabled={left > 0} onClick={() => setAsking(true)}>
            퇴사 처리 끝내기
          </Button>
          {left > 0 && <span className="muted">아직 {left}개를 정하지 않았습니다.</span>}
        </div>
      </div>
      {asking && (
        <Dialog
          title={`${member.name} 님을 내보낼까요?`}
          text="로그인 정보와 열쇠를 바로 지워 더는 파일을 열 수 없습니다. 되돌릴 수 없고, 다시 들어오려면 새로 초대해야 합니다."
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={() => setAsking(false)}>
                취소
              </Button>
              <Button
                act="confirm-offboard"
                variant="danger"
                busy={busy}
                onClick={() =>
                  void ask(async () => {
                    setSeen(await act('offboard', [member.id, Object.fromEntries(Object.entries(give).map(([id, name]) => [id, people.idOf(name)]))]));
                    setAsking(false);
                  })
                }
              >
                퇴사 처리
              </Button>
            </>
          }
        />
      )}
    </main>
  );
}
