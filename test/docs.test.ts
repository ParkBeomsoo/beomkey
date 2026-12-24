/** 공개 문서에 적은 암호 설정이 프로그램이 실제로 쓰는 값과 같은지 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { CRYPTO_LIBRARY, newKey } from '../src/core/crypto.ts';
import {
  CONFIRM_NUMBER_LENGTH,
  DEFAULT_TIMES,
  DEPARTED_NAME_YEARS,
  INVITE_CODE_LENGTH,
  KDF,
  PASSWORD_MIN,
  PHONE_SECRET_BYTES,
  PHONE_WAIT_MS,
  RECOVERY_CODE_LENGTH,
  TIME_CHOICES,
} from '../src/core/settings.ts';

const read = (path: string): string => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

/** 표의 줄을 { 첫 칸: 둘째 칸 } 으로 읽는다. */
const rows = (text: string): Record<string, string> =>
  Object.fromEntries([...text.matchAll(/^\| ([^|]+) \| ([^|]+) \|$/gm)].map(([, name, value]) => [name, value]));

const choices = (list: readonly number[], unit: string): string => `${list.join('·')}${unit} 중에서 바꿀 수 있음`;

test('보안 문서의 표가 코드의 값과 같다', () => {
  const table = rows(read('docs/security.md').split('## 파일을 여는 열쇠')[0] ?? '');
  expect(table).toMatchObject({
    '암호 라이브러리': CRYPTO_LIBRARY,
    '비밀번호를 열쇠로 바꾸는 계산': `Argon2id, 메모리 ${KDF.memoryBytes / 1024 / 1024}MiB, ${KDF.passes}회`,
    '내용 암호화': `XChaCha20-Poly1305, 열쇠 ${newKey().length * 8}비트`,
    '핸드폰 안의 비밀': `${PHONE_SECRET_BYTES}바이트 무작위 값`,
    '로그인 비밀번호': `${PASSWORD_MIN}자 이상`,
    '초대 키': `${INVITE_CODE_LENGTH}글자 (${INVITE_CODE_LENGTH * 5}비트)`,
    '복구 키': `${RECOVERY_CODE_LENGTH}글자 (${RECOVERY_CODE_LENGTH * 5}비트)`,
    '가입 신청 확인 번호': `${CONFIRM_NUMBER_LENGTH}자리 숫자`,
    '자동 잠금': `${DEFAULT_TIMES.lockMinutes}분 (${choices(TIME_CHOICES.lockMinutes, '분')})`,
    '복사한 것 지우기': `${DEFAULT_TIMES.clearSeconds}초 (${choices(TIME_CHOICES.clearSeconds, '초')})`,
    '초대 키 쓸 수 있는 기간': `${DEFAULT_TIMES.inviteDays}일 (${choices(TIME_CHOICES.inviteDays, '일')})`,
    '핸드폰 승인 기다리는 시간': `${PHONE_WAIT_MS / 60_000}분`,
    '퇴사한 사람의 이름을 남기는 기간': `${DEPARTED_NAME_YEARS}년`,
  });
});

test('함께 넣는 부품이 모두 라이선스 목록에 있다', () => {
  const listed = read('THIRD-PARTY-LICENSES.md');
  const { dependencies } = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
  for (const [name, version] of Object.entries(dependencies)) expect(listed).toContain(`| ${name} | ${version} |`);
});
