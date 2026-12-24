import { useState } from 'react';
import { RecoveryCode } from './components/RecoveryCode.tsx';
import { Toast } from './components/Notice.tsx';
import { type PageName, SideNav } from './components/SideNav.tsx';
import { useVault, useVaultState, VaultContext } from './hooks/useVault.ts';
import { CheckPage } from './pages/CheckPage.tsx';
import { CreatePage } from './pages/CreatePage.tsx';
import { JoinPage } from './pages/JoinPage.tsx';
import { LogPage } from './pages/LogPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { MembersPage } from './pages/MembersPage.tsx';
import { PasswordsPage } from './pages/PasswordsPage.tsx';
import { RecoveryPage } from './pages/RecoveryPage.tsx';
import { RequestPage } from './pages/RequestPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StartPage } from './pages/StartPage.tsx';
import { TeamsPage } from './pages/TeamsPage.tsx';

/** 로그인한 뒤의 화면. 잠기면 통째로 사라진다. */
function Desk() {
  const [page, setPage] = useState<PageName>('passwords');
  const [picked, setPicked] = useState('');
  const open = (id: string): void => {
    setPicked(id);
    setPage('passwords');
  };
  return (
    <div className="app">
      <SideNav page={page} onPage={setPage} />
      {page === 'passwords' && <PasswordsPage picked={picked} onPick={setPicked} />}
      {page === 'check' && <CheckPage onOpen={open} />}
      {page === 'members' && <MembersPage onCheck={() => setPage('check')} />}
      {page === 'teams' && <TeamsPage />}
      {page === 'log' && <LogPage />}
      {page === 'settings' && <SettingsPage />}
    </div>
  );
}

type Way = 'login' | 'join' | 'request' | 'recovery';

/** 파일은 골랐지만 아직 열지 않은 상태 */
function Locked() {
  const [way, setWay] = useState<Way>('login');
  const back = (): void => setWay('login');
  if (way === 'join') return <JoinPage onBack={back} />;
  if (way === 'request') return <RequestPage onBack={back} />;
  if (way === 'recovery') return <RecoveryPage onBack={back} />;
  return <LoginPage onWay={setWay} />;
}

function Entry() {
  const [creating, setCreating] = useState(false);
  return creating ? <CreatePage onBack={() => setCreating(false)} /> : <StartPage onCreate={() => setCreating(true)} />;
}

function Screen() {
  const { view } = useVault();
  if (view.recovery) return <RecoveryCode code={view.recovery} />;
  if (view.phase === 'open') return <Desk />;
  return view.phase === 'locked' ? <Locked key={view.file?.path} /> : <Entry />;
}

export function App() {
  const { value, toast } = useVaultState();
  if (!value) return null;
  return (
    <VaultContext value={value}>
      <Screen />
      <Toast text={toast} />
    </VaultContext>
  );
}
