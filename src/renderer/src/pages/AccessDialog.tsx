import { useState } from 'react';
import { LEVEL_NAMES, type ItemView, type LevelName } from '../../../shared/api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { namedChoices, NamedSelect, SelectField } from '../components/Field.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

const LEVELS = [
  { value: '보기', label: '보기' },
  { value: '수정', label: '수정' },
  { value: '관리', label: '관리' },
];

interface Holder {
  who: string;
  name: string;
  about: string;
  level: LevelName;
}

/** 사람과 팀의 권한을 바꾼다. 저장을 눌러야 한꺼번에 바뀐다. */
export function AccessDialog({ item, onClose }: { item: ItemView; onClose: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [holders, setHolders] = useState<Holder[]>(() => item.holders.map(({ who, name, kind, team, level }) => ({ who, name, about: kind === 'team' ? '팀' : team, level })));
  const [adding, setAdding] = useState('');
  const [addLevel, setAddLevel] = useState<LevelName>('보기');

  const everyone = [
    ...view.people.map((person) => ({ id: `m:${person.id}`, name: person.name, about: person.team })),
    ...view.teams.map((team) => ({ id: `t:${team.id}`, name: team.name, about: '팀' })),
  ];
  const { choices, idOf } = namedChoices(
    everyone.filter(({ id }) => !holders.some((holder) => holder.who === id)),
    (entry, name) => (entry.about ? `${name} (${entry.about})` : name),
  );

  const add = (): void => {
    const found = everyone.find(({ id }) => id === idOf(adding));
    if (found) setHolders([...holders, { who: found.id, name: adding, about: found.about, level: addLevel }]);
    setAdding('');
  };
  const save = (): void =>
    void ask(async () => {
      const before = new Map(item.holders.map((holder) => [holder.who, holder.level]));
      const kept = new Set(holders.map((holder) => holder.who));
      const changes = [
        ...holders.filter(({ who, level }) => before.get(who) !== level).map(({ who, level }) => ({ who, level })),
        ...item.holders.filter(({ who }) => !kept.has(who)).map(({ who }) => ({ who, level: '' as const })),
      ];
      if (changes.length > 0) await act('setAccess', [item.id, changes], '권한을 저장했습니다.');
      onClose();
    });

  return (
    <Dialog
      title={`${item.name} 권한`}
      text="보기는 꺼내 쓰기만, 수정은 내용까지, 관리는 권한과 지우기까지 할 수 있습니다. 팀에 준 권한과 사람에게 준 권한 가운데 높은 쪽이 적용됩니다."
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <Button act="cancel" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button act="save-access" type="submit" busy={busy}>
            저장
          </Button>
        </>
      }
    >
      <ul className="holders">
        {holders.map((holder) => (
          <li key={holder.who} data-holder={holder.name}>
            <span className="grow">
              <b>{holder.name}</b> <small className="muted">{holder.about}</small>
            </span>
            <NamedSelect
              label={`${holder.name} 권한`}
              choices={LEVELS}
              value={holder.level}
              onPick={(level) => setHolders(holders.map((other) => (other === holder ? { ...other, level: LEVEL_NAMES.find((name) => name === level) ?? '보기' } : other)))}
            />
            <Button act="remove-holder" variant="ghost" icon="close" aria-label={`${holder.name} 빼기`} onClick={() => setHolders(holders.filter((other) => other !== holder))} />
          </li>
        ))}
      </ul>
      <div className="add-holder">
        <SelectField id="add-holder" label="더 줄 사람이나 팀" empty="고르기" choices={choices} value={adding} onPick={setAdding} />
        <SelectField id="add-level" label="권한" choices={LEVELS} value={addLevel} onPick={(level) => setAddLevel(LEVEL_NAMES.find((name) => name === level) ?? '보기')} />
        <Button act="add-holder" variant="outline" disabled={!adding} onClick={add}>
          더하기
        </Button>
      </div>
      <p className="hint muted">사람이나 팀을 빼면 새 열쇠로 다시 암호화하고 '교체 필요'로 표시합니다. 이미 본 비밀번호는 되돌릴 수 없으니 사이트에서도 바꿔 주세요.</p>
      <Alert text={error} />
    </Dialog>
  );
}
