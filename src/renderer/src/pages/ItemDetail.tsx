import { type ReactNode, useEffect, useState } from 'react';
import type { ItemView } from '../../../shared/api.ts';
import { formatDay } from '../../../shared/format.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { KeyAccess, managersOf } from '../components/KeyAccess.tsx';
import { Alert } from '../components/Notice.tsx';
import { Cover, Plain } from '../components/Secret.tsx';
import { VersionPicker } from '../components/VersionPicker.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';
import { AccessDialog } from './AccessDialog.tsx';

const Line = ({ name, tone, children }: { name: string; tone?: 'danger'; children: ReactNode }) => (
  <div className="form-row">
    <div className="form-name" data-tone={tone}>
      {name}
    </div>
    <div className="form-value">{children}</div>
  </div>
);

/** 지난 비밀번호 한 줄. 누를 때만 내용을 받아 온다. */
function Past({ item, index }: { item: ItemView; index: number }) {
  const { act } = useVault();
  const { busy, ask } = useAsk();
  const [text, setText] = useState('');
  const until = `${formatDay(item.past[index]?.until ?? 0)}까지`;
  const toggle = (): void => (text ? setText('') : void ask(async () => setText(await act('showPast', [item.id, index]))));
  return (
    <li data-old={index + 1}>
      <span>{until}</span>
      <Button act="show-old" variant="outline" size="sm" busy={busy} aria-label={`${until} 쓰던 비밀번호 ${text ? '가리기' : '보기'}`} onClick={toggle}>
        {text ? '가리기' : '보기'}
      </Button>
      {text && <Plain text={text} />}
    </li>
  );
}

/** 고른 비밀번호 한 장 */
export function ItemDetail({ item, onBack, onEdit }: { item: ItemView; onBack: () => void; onEdit: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  const [password, setPassword] = useState('');
  const [copied, setCopied] = useState<'' | 'password' | 'account'>('');
  const [dialog, setDialog] = useState<'' | 'access' | 'delete'>('');
  const seconds = view.times.clearSeconds;

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(''), seconds * 1000);
    return () => clearTimeout(timer);
  }, [copied, seconds]);

  const copy = (what: 'password' | 'account'): void =>
    void ask(async () => {
      await act(what === 'password' ? 'copyPassword' : 'copyAccount', [item.id]);
      setCopied(what);
    });
  const toggle = (): void => (password ? setPassword('') : void ask(async () => setPassword(await act('showPassword', [item.id]))));
  const long = item.name.length > 24 ? 2 : item.name.length > 14 ? 1 : 0;

  return (
    <>
      <header className="leaf-head">
        <Button act="back-to-list" variant="ghost" icon="back" className="to-list" onClick={onBack}>
          목록으로
        </Button>
        <div className="ttl">
          <h1 data-long={long || undefined}>{item.name}</h1>
          <p className="muted">{item.team || '팀 없이 사람에게만 준 비밀번호'}</p>
        </div>
        {item.level !== '보기' && (
          <div className="acts">
            <Button act="edit-item" variant="outline" icon="pencil" onClick={onEdit}>
              고치기
            </Button>
            {item.level === '관리' && (
              <Button act="delete-item" variant="danger" icon="trash" onClick={() => setDialog('delete')}>
                지우기
              </Button>
            )}
          </div>
        )}
      </header>
      <VersionPicker item={item} />
      <div className="halves">
        <div className="use">
          <div className="form-row pw-row">
            <div className="form-name">비밀번호</div>
            <div className="form-value">
              <div className="grow">{password ? <Plain text={password} id="password-value" /> : <Cover />}</div>
            </div>
          </div>
          <div className="take">
            <Button act="copy-password" size="lg" icon="copy" onClick={() => copy('password')}>
              비밀번호 복사
            </Button>
            <Button act="show-password" size="lg" variant="outline" icon={password ? 'eyeOff' : 'eye'} aria-pressed={password !== ''} busy={busy} onClick={toggle}>
              {password ? '가리기' : '보기'}
            </Button>
          </div>
          <p className="note" role="status">
            {copied === 'password' && (
              <>
                <Icon name="check" />
                비밀번호를 복사했습니다. 복사한 내용은 {seconds}초 뒤 지워집니다.
              </>
            )}
          </p>
          <Alert text={error} />
          {item.rotate && (
            <Line name="교체 필요" tone="danger">
              <span className="grow">
                {item.rotate} {item.level === '보기' ? `${managersOf(item)} 님에게 바꿔 달라고 하세요.` : '사이트에서 새 비밀번호로 바꾼 뒤 여기에도 넣어 주세요.'}
              </span>
            </Line>
          )}
          <Line name="아이디">
            <span className={item.account ? 'code grow' : 'grow muted'}>{item.account || '없음'}</span>
            {item.account && (
              <Button act="copy-id" variant="outline" size="sm" icon="copy" aria-label="아이디 복사" onClick={() => copy('account')}>
                복사
              </Button>
            )}
            {copied === 'account' && (
              <p className="note wide" role="status">
                <Icon name="check" />
                아이디를 복사했습니다. 복사한 내용은 {seconds}초 뒤 지워집니다.
              </p>
            )}
          </Line>
          <Line name="주소">
            <span className={item.url ? 'grow' : 'grow muted'}>{item.url || '없음'}</span>
          </Line>
          {item.folder && (
            <Line name="폴더">
              <span className="grow">{item.folder}</span>
            </Line>
          )}
          {item.memo && (
            <Line name="메모">
              <span className="grow memo">{item.memo}</span>
            </Line>
          )}
          <Line name="바꾼 날">
            <span>{formatDay(item.changedAt)}</span>
          </Line>
          <Line name="지난 비밀번호">
            {item.past.length === 0 ? (
              <span className="muted">없음</span>
            ) : (
              <ul className="past">
                {item.past.map((_, index) => (
                  <Past key={index} item={item} index={index} />
                ))}
              </ul>
            )}
          </Line>
        </div>
        <KeyAccess item={item} onEdit={() => setDialog('access')} />
      </div>
      {dialog === 'access' && <AccessDialog item={item} onClose={() => setDialog('')} />}
      {dialog === 'delete' && (
        <Dialog
          title={`'${item.name}' 비밀번호를 지울까요?`}
          text="가진 사람과 팀 모두 더는 볼 수 없습니다. 설정의 휴지통에서 되살릴 수 있습니다."
          onClose={() => setDialog('')}
          footer={
            <>
              <Button act="cancel" variant="outline" onClick={() => setDialog('')}>
                취소
              </Button>
              <Button act="confirm-delete" variant="danger" busy={busy} onClick={() => void ask(() => act('trashItem', [item.id], '지웠습니다. 설정의 휴지통에서 되살릴 수 있습니다.'))}>
                지우기
              </Button>
            </>
          }
        />
      )}
    </>
  );
}
