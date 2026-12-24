/** 열린 파일의 상태를 화면 전체가 함께 쓴다. */
import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import type { Api, Method, View } from '../../../shared/api.ts';
import { call, onChange, type Result } from '../api/client.ts';

/** 알림이 떠 있는 시간 */
const TOAST_MS = 5_000;
/** 쓰고 있다고 알리는 간격 */
const TOUCH_MS = 10_000;

export interface VaultValue {
  view: View;
  /** 부탁하고 바뀐 상태를 다시 읽는다. done 은 저장까지 되었을 때만 띄우는 알림 */
  act: <M extends Method>(method: M, args: Parameters<Api[M]>, done?: string) => Promise<Result<M>>;
  say: (text: string) => void;
}

export const VaultContext = createContext<VaultValue | null>(null);

export function useVault(): VaultValue {
  const value = use(VaultContext);
  if (!value) throw new Error('VaultContext 밖에서 불렀습니다');
  return value;
}

/** App 이 한 번만 부른다. */
export function useVaultState(): { value: VaultValue | null; toast: string } {
  const [view, setView] = useState<View | null>(null);
  const [toast, setToast] = useState('');
  const asked = useRef(0);

  const refresh = useCallback(async (): Promise<View> => {
    asked.current += 1;
    const mine = asked.current;
    const next = await call('view');
    if (mine === asked.current) setView(next);
    return next;
  }, []);

  useEffect(() => {
    void refresh();
    return onChange(() => void refresh());
  }, [refresh]);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((text: string): void => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(''), TOAST_MS);
  }, []);

  const act = useCallback<VaultValue['act']>(
    async (method, args, done) => {
      const result = await call(method, ...args);
      const next = await refresh();
      if (done && !next.saveError) say(done);
      return result;
    },
    [refresh, say],
  );

  const open = view?.phase === 'open';
  useEffect(() => {
    if (!open) return;
    let last = 0;
    const touch = (): void => {
      if (Date.now() - last < TOUCH_MS) return;
      last = Date.now();
      void call('touch');
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;
    for (const event of events) addEventListener(event, touch, { passive: true });
    return () => {
      for (const event of events) removeEventListener(event, touch);
    };
  }, [open]);

  return { value: view && { view, act, say }, toast };
}

/** 단추 하나가 하는 일: 하는 동안 다시 누르지 못하게 하고, 실패하면 까닭을 보여 준다. */
export function useAsk(): { busy: boolean; error: string; ask: (work: () => Promise<unknown>) => Promise<void> } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ask = useCallback(async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, ask };
}
