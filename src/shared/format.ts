/** 날짜와 시각을 화면에 보이는 글로 바꾼다. */

const day = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
const minute = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fullMinute = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const time = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });

/** 2026년 9월 14일 */
export const formatDay = (at: number): string => day.format(at);

/** 오전 10:05 */
export const formatTime = (at: number): string => time.format(at);

/** 올해면 12월 22일 오전 10:05, 아니면 연도까지 */
export const formatMoment = (at: number, now: number): string =>
  (new Date(at).getFullYear() === new Date(now).getFullYear() ? minute : fullMinute).format(at);

/** '마케팅팀을', '총무부를' — 끝 글자의 받침에 맞춰 조사를 붙인다. */
export function withObject(name: string): string {
  const last = name.charCodeAt(name.length - 1) - 0xac00;
  const closed = last >= 0 && last < 11_172 ? last % 28 > 0 : /[013678lmnr]$/i.test(name);
  return `${name}${closed ? '을' : '를'}`;
}
