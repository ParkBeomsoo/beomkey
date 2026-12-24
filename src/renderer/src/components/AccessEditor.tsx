import { useState } from 'react';
import { LEVEL_NAMES, type LevelName, type PersonView, type TeamView } from '../../../shared/api.ts';
import { Button } from './Button.tsx';
import { namedChoices, NamedSelect } from './Field.tsx';

export interface Holder {
  /** 'm:사람' 또는 't:팀' */
  who: string;
  name: string;
  about: string;
  kind: 'team' | 'person';
  /** 빈칸이면 비밀번호마다 달라서, 고르기 전에는 그대로 둔다 */
  level: LevelName | '';
}

export interface AccessChange {
  who: string;
  level: LevelName | '';
}

const LEVELS = LEVEL_NAMES.map((level) => ({ value: level, label: level }));
const asLevel = (text: string): LevelName => LEVEL_NAMES.find((name) => name === text) ?? '보기';

interface Candidate {
  id: string;
  name: string;
  about: string;
  kind: Holder['kind'];
}

/** 처음과 달라진 것만: 바뀐 권한과, 빠진 사람·팀(빈칸) */
export function accessChanges(before: readonly Holder[], after: readonly Holder[]): AccessChange[] {
  const was = new Map(before.map((holder) => [holder.who, holder.level]));
  const kept = new Set(after.map((holder) => holder.who));
  return [
    ...after.filter(({ who, level }) => level !== '' && was.get(who) !== level).map(({ who, level }) => ({ who, level })),
    ...before.filter(({ who }) => !kept.has(who)).map(({ who }) => ({ who, level: '' as const })),
  ];
}

interface PartProps {
  kind: Holder['kind'];
  title: string;
  none: string;
  holders: Holder[];
  everyone: Candidate[];
  onChange: (holders: Holder[]) => void;
}

/** 팀이나 개인 한쪽의 권한 목록과, 더 주는 줄 */
function Part({ kind, title, none, holders, everyone, onChange }: PartProps) {
  const [adding, setAdding] = useState('');
  const [level, setLevel] = useState<LevelName>('보기');
  const shown = holders.filter((holder) => holder.kind === kind);
  const { choices, idOf } = namedChoices(
    everyone.filter((entry) => entry.kind === kind && !holders.some((holder) => holder.who === entry.id)),
    (entry, name) => (entry.about ? `${name} (${entry.about})` : name),
  );
  const add = (): void => {
    const found = everyone.find(({ id }) => id === idOf(adding));
    if (found) onChange([...holders, { who: found.id, name: adding, about: found.about, kind, level }]);
    setAdding('');
  };
  return (
    <section className="access-part" data-part={kind} aria-label={`${title} 권한`}>
      <h3>{title}</h3>
      {shown.length === 0 ? (
        <p className="access-none muted">{none}</p>
      ) : (
        <ul className="holders">
          {shown.map((holder) => (
            <li key={holder.who} data-holder={holder.name}>
              <span className="grow">
                <b>{holder.name}</b> <small className="muted">{holder.about}</small>
              </span>
              <NamedSelect
                label={`${holder.name} 권한`}
                choices={LEVELS}
                empty={holder.level === '' ? '서로 다름' : undefined}
                value={holder.level}
                onPick={(picked) => onChange(holders.map((other) => (other === holder ? { ...other, level: picked === '' ? '' : asLevel(picked) } : other)))}
              />
              <Button act="remove-holder" variant="ghost" icon="close" aria-label={`${holder.name} 빼기`} onClick={() => onChange(holders.filter((other) => other !== holder))} />
            </li>
          ))}
        </ul>
      )}
      {choices.length > 0 && (
        <div className="add-holder">
          <NamedSelect id={`add-${kind}`} label={`권한을 줄 ${title}`} empty={`${title} 고르기`} choices={choices} value={adding} onPick={setAdding} />
          <NamedSelect id={`add-${kind}-level`} label="줄 권한" choices={LEVELS} value={level} onPick={(picked) => setLevel(asLevel(picked))} />
          <Button act={`add-${kind}`} variant="outline" disabled={!adding} onClick={add}>
            더하기
          </Button>
        </div>
      )}
    </section>
  );
}

interface Props {
  holders: Holder[];
  onChange: (holders: Holder[]) => void;
  people: readonly PersonView[];
  teams: readonly TeamView[];
}

/** 권한을 팀과 개인으로 나눠 바꾼다. 둘 가운데 높은 쪽이 적용된다. */
export function AccessEditor({ holders, onChange, people, teams }: Props) {
  const everyone: Candidate[] = [
    ...teams.map((team) => ({ id: `t:${team.id}`, name: team.name, about: '', kind: 'team' as const })),
    ...people.map((person) => ({ id: `m:${person.id}`, name: person.name, about: person.team, kind: 'person' as const })),
  ];
  return (
    <>
      <Part kind="team" title="팀" none="권한을 준 팀이 없습니다." holders={holders} everyone={everyone} onChange={onChange} />
      <Part kind="person" title="개인" none="따로 권한을 준 사람이 없습니다." holders={holders} everyone={everyone} onChange={onChange} />
    </>
  );
}
