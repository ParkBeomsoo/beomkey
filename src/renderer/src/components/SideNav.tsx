import { useVault, useAsk } from '../hooks/useVault.ts';
import { Button } from './Button.tsx';
import { FileMark, Icon, type IconName, Logo } from './Icon.tsx';

export type PageName = 'passwords' | 'check' | 'members' | 'teams' | 'log' | 'settings';

const PAGES: { name: PageName; label: string; icon: IconName; admin?: boolean }[] = [
  { name: 'passwords', label: '비밀번호', icon: 'key' },
  { name: 'check', label: '점검', icon: 'board' },
  { name: 'members', label: '구성원', icon: 'people', admin: true },
  { name: 'teams', label: '팀', icon: 'team', admin: true },
  { name: 'log', label: '기록', icon: 'log', admin: true },
  { name: 'settings', label: '설정', icon: 'settings' },
];

/** 왼쪽 메뉴와 열린 파일의 저장 상태 */
export function SideNav({ page, onPage }: { page: PageName; onPage: (page: PageName) => void }) {
  const { view, act } = useVault();
  const retry = useAsk();
  const isAdmin = view.me?.role === '관리자';
  const waiting = view.requests.length;
  return (
    <div className="side on-ink">
      <Logo />
      <nav aria-label="이동 메뉴">
        <ul className="menu">
          {PAGES.filter(({ admin }) => !admin || isAdmin).map(({ name, label, icon }) => (
            <li key={name}>
              <button type="button" data-nav={name} aria-current={page === name ? 'page' : undefined} onClick={() => onPage(name)}>
                <Icon name={icon} />
                {label}
                {name === 'members' && waiting > 0 && (
                  <span className="count">
                    <span className="sr">가입 신청 </span>
                    {waiting}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className="file" aria-label="열린 파일">
        <FileMark />
        <strong className="truncate" title={view.file?.path}>
          {view.file?.name}
        </strong>
        {view.saveError ? (
          <>
            <span className="saved" data-fail="" role="alert">
              {view.saveError}
            </span>
            <Button act="retry-save" variant="danger" size="sm" busy={retry.busy} onClick={() => void retry.ask(() => act('retrySave', []))}>
              다시 저장
            </Button>
          </>
        ) : (
          <span className="saved">
            <Icon name="check" />
            저장됨
          </span>
        )}
        <Button act="lock" variant="outline" icon="lock" onClick={() => void act('lock', [])}>
          잠그기
        </Button>
      </section>
    </div>
  );
}
