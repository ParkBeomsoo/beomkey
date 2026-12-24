import { Icon } from './Icon.tsx';

/** 하던 일이 되지 않은 까닭. 없으면 아무것도 그리지 않는다. */
export const Alert = ({ text }: { text: string }) =>
  text && (
    <p className="alert" role="alert">
      {text}
    </p>
  );

/** 화면 아래에 잠깐 뜨는 알림 */
export const Toast = ({ text }: { text: string }) => (
  <div role="status">
    {text && (
      <p className="toast" key={text}>
        <Icon name="check" />
        {text}
      </p>
    )}
  </div>
);
