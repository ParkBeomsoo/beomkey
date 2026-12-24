/** 암호 세기와 보안 시간의 기준값. 여기 적은 값이 공개 문서(docs/security.md)의 표와 같아야 한다. */

export const FORMAT_VERSION = 1;

/** 로그인 비밀번호를 열쇠로 바꾸는 계산 (Argon2id) */
export const KDF = { passes: 3, memoryBytes: 64 * 1024 * 1024 } as const;

export const PASSWORD_MIN = 8;

/** 모두가 들어 있는, 지울 수 없는 팀 */
export const ALL_TEAM_NAME = '전 직원';

/** 폴더 이름의 최대 글자 수 */
export const FOLDER_MAX = 40;

/** 핸드폰의 패스키 안에 들어가는 64바이트 = 자리 표시 16 + 비밀 48 */
export const PHONE_SLOT_BYTES = 16;
export const PHONE_SECRET_BYTES = 48;
export const PHONE_WAIT_MS = 3 * 60 * 1000;

/** 사람이 옮겨 적는 키의 글자 수 (한 글자에 5비트) */
export const INVITE_CODE_LENGTH = 16;
export const RECOVERY_CODE_LENGTH = 32;
export const CONFIRM_NUMBER_LENGTH = 12;

/** 퇴사한 사람의 이름을 남겨 두는 햇수 */
export const DEPARTED_NAME_YEARS = 3;

export interface Times {
  lockMinutes: number;
  clearSeconds: number;
  inviteDays: number;
}

export const DEFAULT_TIMES: Times = { lockMinutes: 5, clearSeconds: 30, inviteDays: 3 };

export const TIME_CHOICES = {
  lockMinutes: [2, 5, 15],
  clearSeconds: [15, 30, 60],
  inviteDays: [1, 3, 7],
} as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** 자동으로 만드는 비밀번호 */
export interface GeneratorOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
}

export const GENERATED_LENGTH = { min: 8, max: 64 } as const;
export const GENERATOR_DEFAULTS: GeneratorOptions = { length: 20, lower: true, upper: true, digits: true, symbols: true };
