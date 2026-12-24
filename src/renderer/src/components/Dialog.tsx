import { type FormEvent, type ReactNode, useEffect, useId, useRef } from 'react';

interface Props {
  title: string;
  text?: ReactNode;
  children?: ReactNode;
  footer: ReactNode;
  onClose: () => void;
  onSubmit?: () => void;
}

/** 뒤의 화면을 막고 뜨는 창. Esc 로 닫힌다. */
export function Dialog({ title, text, children, footer, onClose, onSubmit }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    onSubmit?.();
  };
  return (
    <dialog
      ref={box}
      className="dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={text ? `${id}-text` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <header>
          <h2 id={`${id}-title`}>{title}</h2>
          {text && <p id={`${id}-text`}>{text}</p>}
        </header>
        {children && <div className="body">{children}</div>}
        <footer>{footer}</footer>
      </form>
    </dialog>
  );
}
