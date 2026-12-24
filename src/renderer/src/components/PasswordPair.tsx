import type { Choice } from './Field.tsx';
import { NamedSelect } from './Field.tsx';

interface Props {
  item: string;
  from: string;
  to: string;
  people: readonly Choice[];
  onPick: (name: string) => void;
}

/** 비밀번호 하나를 넘기는 사람 | 받는 사람. 받는 사람이 정해지면 두 칸 사이에 열쇠 이가 생긴다. */
export const PasswordPair = ({ item, from, to, people, onPick }: Props) => (
  <li className="pair" data-give={item} data-done={to ? '' : undefined}>
    <div>
      <strong>{item}</strong>
      <small className="muted">{from}</small>
    </div>
    <div>
      <NamedSelect label={`${item} 넘겨받을 사람`} choices={people} empty="넘겨받을 사람" value={to} onPick={onPick} />
    </div>
  </li>
);
