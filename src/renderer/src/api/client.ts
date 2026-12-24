/** 프로그램 안쪽(main)에 부탁하는 길. preload 가 열어 준 것 말고는 쓰지 않는다. */
import type { Api, Bridge, Method } from '../../../shared/api.ts';

declare global {
  interface Window {
    beomkey: Bridge;
  }
}

export type Result<M extends Method> = ReturnType<Api[M]>;

/** 실패하면 사용자에게 그대로 보여 줄 문구가 담긴 오류를 낸다. */
export async function call<M extends Method>(method: M, ...args: Parameters<Api[M]>): Promise<Result<M>> {
  const reply = await window.beomkey.call(method, args);
  if (!reply.ok) throw new Error(reply.message);
  return reply.value as Result<M>;
}

export const onChange = (listener: () => void): (() => void) => window.beomkey.onChange(listener);
