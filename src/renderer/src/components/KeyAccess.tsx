import type { HolderView, ItemView, LevelName } from '../../../shared/api.ts';
import { Button } from './Button.tsx';

/** 열쇠 이의 길이와 글로 권한을 보인다. */
export const Level = ({ level }: { level: LevelName }) => (
  <span className="perm" data-level={level}>
    <i aria-hidden="true" />
    {level}
  </span>
);

const About = ({ holder }: { holder: HolderView }) => {
  const isMe = holder.kind === 'person' && holder.mine;
  const about = holder.kind === 'person' ? holder.team : '';
  return (
    <small>
      {about}
      {isMe && <span className="me">나</span>}
      {holder.kind === 'team' && holder.mine && <span className="me">나 포함</span>}
    </small>
  );
};

const Group = ({ title, holders }: { title: string; holders: HolderView[] }) =>
  holders.length > 0 && (
    <>
      <h3>{title}</h3>
      <ul>
        {holders.map((holder) => (
          <li key={holder.who} className="holder" data-has={holder.name} data-kind={holder.kind}>
            <span className="grow">
              <b>{holder.name}</b>
              <About holder={holder} />
            </span>
            <Level level={holder.level} />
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

/** 누가 어떤 권한을 가졌는지: 관리하는 쪽, 같이 쓰는 팀, 같이 쓰는 사람 */
export function KeyAccess({ item, onEdit }: { item: ItemView; onEdit: () => void }) {
  const bosses = item.holders.filter((holder) => holder.level === '관리');
  const rest = item.holders.filter((holder) => holder.level !== '관리');
  const canEdit = item.level === '관리';
  return (
    <section className="who" aria-label="가진 사람과 팀" key={item.id}>
      <div className="who-head">
        <h2>권한</h2>
        {canEdit && (
          <Button act="edit-access" variant="outline" size="sm" onClick={onEdit}>
            권한 바꾸기
          </Button>
        )}
      </div>
      <Group title="관리" holders={bosses} />
      <Group title="같이 쓰는 팀" holders={rest.filter((holder) => holder.kind === 'team')} />
      <Group title="같이 쓰는 사람" holders={rest.filter((holder) => holder.kind === 'person')} />
      {!canEdit && (
        <p className="ask">
          {item.level === '보기' ? '고치거나 권한을 바꾸려면' : '권한을 바꾸려면'} {managersOf(item)} 님에게 부탁하세요.
        </p>
      )}
    </section>
  );
}
