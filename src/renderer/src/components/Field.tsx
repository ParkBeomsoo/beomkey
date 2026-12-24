import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { PASSWORD_MIN } from '../../../core/settings.ts';

interface FrameProps {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
}

const describedBy = ({ id, hint, error }: FrameProps): string | undefined => (error ? `${id}-wrong` : hint ? `${id}-hint` : undefined);

const Frame = ({ id, label, hint, error, children }: FrameProps & { children: ReactNode }) => (
  <div className="field" data-invalid={error ? '' : undefined}>
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && !error && (
      <p className="hint" id={`${id}-hint`}>
        {hint}
      </p>
    )}
    {error && (
      <p className="wrong" id={`${id}-wrong`} role="alert">
        {error}
      </p>
    )}
  </div>
);

type TextProps = FrameProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'id'> & { onText: (text: string) => void; side?: ReactNode };

export function TextField({ id, label, hint, error, onText, side, className = '', ...rest }: TextProps) {
  const frame = { id, label, hint, error };
  const input = (
    <input
      autoComplete="off"
      spellCheck={false}
      {...rest}
      id={id}
      className={`input ${className}`.trim()}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(frame)}
      onChange={(event) => onText(event.target.value)}
    />
  );
  return (
    <Frame {...frame}>
      {side ? (
        <div className="with-button">
          {input}
          {side}
        </div>
      ) : (
        input
      )}
    </Frame>
  );
}

export interface Choice {
  value: string;
  label: string;
}

type SelectProps = FrameProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'id'> & { choices: readonly Choice[]; empty?: string; onPick: (value: string) => void };

export function SelectField({ id, label, hint, error, choices, empty, onPick, ...rest }: SelectProps) {
  const frame = { id, label, hint, error };
  return (
    <Frame {...frame}>
      <Select {...rest} id={id} choices={choices} empty={empty} onPick={onPick} aria-describedby={describedBy(frame)} />
    </Frame>
  );
}

export const Select = ({ choices, empty, onPick, ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & Pick<SelectProps, 'choices' | 'empty' | 'onPick'>) => (
  <select {...rest} className="select" onChange={(event) => onPick(event.target.value)}>
    {empty !== undefined && <option value="">{empty}</option>}
    {choices.map(({ value, label }) => (
      <option key={value} value={value}>
        {label}
      </option>
    ))}
  </select>
);

/** 이름표를 화면에 따로 두지 않는 고르는 칸. 이름은 화면 읽기 프로그램만 읽는다. */
export const NamedSelect = ({ label, ...rest }: Parameters<typeof Select>[0] & { label: string }) => (
  <label className="pick">
    <span className="sr">{label}</span>
    <Select {...rest} />
  </label>
);

/**
 * 이름으로 고르는 칸. 이름이 같은 것이 둘이면 뒤의 것에 번호를 붙여 구분한다.
 * 고른 값에서 번호표(id)를 찾는 함수를 함께 돌려준다.
 */
export function namedChoices<T extends { id: string; name: string }>(list: readonly T[], label: (entry: T, name: string) => string = (_, name) => name): { choices: Choice[]; idOf: (value: string) => string } {
  const seen = new Map<string, number>();
  const ids = new Map<string, string>();
  const choices = list.map((entry) => {
    const count = (seen.get(entry.name) ?? 0) + 1;
    seen.set(entry.name, count);
    const value = count === 1 ? entry.name : `${entry.name} (${count})`;
    ids.set(value, entry.id);
    return { value, label: label(entry, value) };
  });
  return { choices, idOf: (value) => ids.get(value) ?? '' };
}

interface PasswordFieldsProps {
  password: string;
  again: string;
  onPassword: (text: string) => void;
  onAgain: (text: string) => void;
  /** 눌러 본 뒤에만 잘못된 곳을 알린다 */
  checked: boolean;
}

export const passwordsOk = (password: string, again: string): boolean => [...password].length >= PASSWORD_MIN && password === again;

/** 새 비밀번호를 두 번 넣는 칸 */
export const PasswordFields = ({ password, again, onPassword, onAgain, checked }: PasswordFieldsProps) => (
  <>
    <TextField
      id="new-password"
      type="password"
      autoComplete="new-password"
      label="새 비밀번호"
      hint={`${PASSWORD_MIN}자 이상(길수록 좋음). 흔한 단어·연속 숫자·회사명·이름은 피하고, 다른 곳에서 쓰지 않는 것으로 정해 주세요.`}
      error={checked && [...password].length < PASSWORD_MIN ? `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.` : ''}
      value={password}
      onText={onPassword}
    />
    <TextField
      id="new-password2"
      type="password"
      autoComplete="new-password"
      label="새 비밀번호 한 번 더"
      error={checked && password !== again ? '비밀번호가 서로 다릅니다.' : ''}
      value={again}
      onText={onAgain}
    />
  </>
);
