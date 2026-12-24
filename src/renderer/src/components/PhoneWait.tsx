import { call } from '../api/client.ts';
import { useVault } from '../hooks/useVault.ts';
import { Button } from './Button.tsx';

/** 핸드폰 승인을 기다리는 동안. 승인 화면은 브라우저에 따로 뜬다. */
export function PhoneWait() {
  const { view } = useVault();
  return (
    <section className="phone-wait" role="status">
      <h2>핸드폰을 기다리는 중</h2>
      <ol>
        <li>브라우저에 뜬 창에서 {view.waiting === 'register' ? '핸드폰 등록' : '핸드폰으로 승인'}을 누릅니다.</li>
        <li>화면에 나오는 QR을 핸드폰 카메라로 찍습니다.</li>
        <li>핸드폰에서 지문이나 얼굴로 {view.waiting === 'register' ? '저장합니다' : '승인합니다'}.</li>
      </ol>
      <p className="muted">핸드폰의 블루투스가 켜져 있어야 합니다. 여기에 완료가 뜨면 핸드폰 화면은 닫아도 됩니다.</p>
      <Button act="cancel-phone" variant="outline" onClick={() => void call('cancelPhone')}>
        취소
      </Button>
    </section>
  );
}
