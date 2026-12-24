import { Button } from '../components/Button.tsx';
import { Icon, Logo } from '../components/Icon.tsx';
import { Alert } from '../components/Notice.tsx';
import { useAsk, useVault } from '../hooks/useVault.ts';

/** 처음 화면: 파일을 열거나 새로 만든다. */
export function StartPage({ onCreate }: { onCreate: () => void }) {
  const { view, act } = useVault();
  const { busy, error, ask } = useAsk();
  return (
    <main className="gate">
      <section className="sheet">
        <Logo />
        <h1>비밀번호를 맡기고, 사람이 바뀌면 넘겨줍니다</h1>
        <p>보관 파일 하나에 회사가 함께 쓰는 비밀번호가 모두 암호화되어 들어 있습니다. 파일을 열려면 비밀번호와 핸드폰이 둘 다 필요합니다.</p>
        <Alert text={error} />
        {view.recent.length > 0 && (
          <div className="recent">
            <h2>최근에 연 파일</h2>
            <ul>
              {view.recent.map((file) => (
                <li key={file.path}>
                  <button type="button" data-act="open-recent" disabled={busy} onClick={() => void ask(() => act('openRecent', [file.path]))}>
                    <Icon name="file" />
                    <span className="grow">
                      <b className="truncate">{file.name}</b>
                      <small className="truncate" title={file.path}>
                        {file.path}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="choices">
          <Button act="open-file" size="lg" busy={busy} onClick={() => void ask(() => act('openFile', []))}>
            파일 열기
          </Button>
          <Button act="new-vault" size="lg" variant="outline" onClick={onCreate}>
            새 보관 파일 만들기
          </Button>
        </div>
      </section>
    </main>
  );
}
