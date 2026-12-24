import type { CSSProperties } from 'react';
import type { HolderView, ItemView, LevelName } from '../../../shared/api.ts';
import { Button } from './Button.tsx';

/** 열쇠 이의 길이와 글로 권한을 보인다. */
export const Level = ({ level }: { level: LevelName }) => (
  <span className="perm" data-level={level}>
    <i aria-hidden="true" />
    {level}
  </span>
);

const order = (index: number): CSSProperties => ({ '--i': index }) as CSSProperties;

const About = ({ holder }: { holder: HolderView }) => {
  const isMe = holder.kind === 'person' && holder.mine;
  const about = holder.kind === 'person' ? holder.team : holder.level === '관리' ? '팀 전체' : '';
  return (
    <small>
      {about}
      {isMe && <span className="me">나</span>}
      {holder.kind === 'team' && holder.mine && <span className="me">나 포함</span>}
    </small>
  );
};

const Group = ({ title, holders, from }: { title: string; holders: HolderView[]; from: number }) =>
  holders.length > 0 && (
    <>
      <h3>{title}</h3>
      <ul>
        {holders.map((holder, index) => (
          <li key={holder.who} className="holder" data-has={holder.name} data-level={holder.level} style={order(from + index)}>
            <b>{holder.name}</b>
            <About holder={holder} />
            <span>{holder.level}</span>
          </li>
        ))}
      </ul>
    </>
  );

export const managersOf = (item: ItemView): string =>
  item.holders
    .filter((holder) => holder.kind === 'person' && holder.level === '관리')
    .map((holder) => holder.name)
    .join(', ');

/** 누가 어떤 권한을 가졌는지. 비밀번호 칸과의 사이 선이 열쇠이고, 이의 길이가 권한이다. */
export function KeyAccess({ item, onEdit }: { item: ItemView; onEdit: () => void }) {
  const bosses = item.holders.filter((holder) => holder.level === '관리');
  const rest = item.holders.filter((holder) => holder.level !== '관리');
  const people = rest.filter((holder) => holder.kind === 'person');
  const canEdit = item.level === '관리';
  return (
    <section className="who" aria-label="가진 사람과 팀">
      <div className="holdkey" key={item.id}>
        <span className="shaft" aria-hidden="true" />
        <svg className="bow" viewBox="0 0 36 36" aria-hidden="true">
          <path fillRule="evenodd" d="M0 0H36V36H0ZM12 12H24V24H12Z" />
        </svg>
        <div className="who-head">
          <h2>관리하는 사람</h2>
          {canEdit && (
            <Button act="edit-access" variant="outline" size="sm" onClick={onEdit}>
              권한 바꾸기
            </Button>
          )}
        </div>
        <ul>
          {bosses.map((holder, index) => (
            <li key={holder.who} className="boss" data-has={holder.name} data-level={holder.level} style={order(index)}>
              <b>{holder.name}</b>
              <About holder={holder} />
              <span>관리</span>
            </li>
          ))}
        </ul>
        {!canEdit && (
          <p className="ask">
            {item.level === '보기' ? '고치거나 권한을 바꾸려면' : '권한을 바꾸려면'} {managersOf(item)} 님에게 부탁하세요.
          </p>
        )}
        <Group title="같이 쓰는 사람" holders={people} from={bosses.length} />
        <Group title="같이 쓰는 팀" holders={rest.filter((holder) => holder.kind === 'team')} from={bosses.length + people.length} />
      </div>
    </section>
  );
}
