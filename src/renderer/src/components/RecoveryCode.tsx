import { useState } from 'react';
import { useVault } from '../hooks/useVault.ts';
import { Button } from './Button.tsx';

/** 복구 키를 한 번만 보여 준다. 적어 두었다고 표시해야 넘어간다. */
export function RecoveryCode({ code }: { code: string }) {
  const { act } = useVault();
  const [saved, setSaved] = useState(false);
  return (
    <main className="gate">
      <section className="sheet">
        <h1>복구 키를 종이에 적어 주세요</h1>
        <p>
          관리자가 모두 핸드폰을 잃거나 비밀번호를 잊었을 때 파일을 다시 여는 유일한 방법입니다. 이 창을 닫으면 <strong>다시 볼 수 없습니다</strong>.
        </p>
        <div className="paper-code" id="recovery-code" aria-label={`복구 키 ${code}`}>
          {code.split('-').map((part, index) => (
            <span key={index}>{part}</span>
          ))}
        </div>
        <ul className="points">
          <li>종이에 적어 금고처럼 잠기는 곳에 둡니다. 사진으로 찍거나 파일로 저장하지 않습니다.</li>
          <li>이 키와 파일이 함께 있으면 누구든 모든 비밀번호를 열 수 있습니다.</li>
        </ul>
        <label className="tick">
          <input type="checkbox" id="recovery-saved" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
          종이에 적어 두었습니다
        </label>
        <Button act="recovery-done" size="lg" disabled={!saved} onClick={() => void act('finishRecovery', [])}>
          시작하기
        </Button>
      </section>
    </main>
  );
}
