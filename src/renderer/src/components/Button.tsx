import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon.tsx';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 비워 두면 채운 단추 — 한 화면에서 지금 할 일 하나에만 쓴다 */
  variant?: 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'lg';
  icon?: IconName;
  /** 이 단추가 하는 일의 이름 */
  act: string;
  busy?: boolean;
}

export const Button = ({ variant, size, icon, act, busy = false, disabled = false, type = 'button', children, className = '', ...rest }: Props) => (
  <button {...rest} type={type} className={`btn ${className}`.trim()} data-variant={variant} data-size={size} data-act={act} disabled={disabled || busy} aria-busy={busy || undefined}>
    {icon && <Icon name={icon} />}
    {children}
  </button>
);
