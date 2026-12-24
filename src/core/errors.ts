/** 실패한 까닭과 사용자에게 보일 문구를 한 곳에 모은다. */

export const MESSAGES = {
  // 파일
  broken: '파일이 깨져서 열 수 없습니다. 원래 파일은 그대로 두었습니다. 공유 폴더나 백업에 있는 다른 사본을 열어 주세요.',
  notVault: 'beomkey 보관 파일이 아닙니다. 끝이 .beomkey 인 파일을 골라 주세요.',
  newerFormat: '더 새로운 beomkey로 만든 파일입니다. 프로그램을 새로 받아 주세요.',
  fileMissing: '파일을 찾을 수 없습니다. 공유 폴더 연결을 확인하거나 파일을 다시 골라 주세요.',
  saveFailed: '저장하지 못했습니다. 공유 폴더 연결을 확인하세요.',
  otherVault: '다른 보관 파일입니다. 같은 파일의 사본만 합칠 수 있습니다.',
  copyLocked: '이 사본을 열 열쇠가 없습니다. 더 오래 쓴 구성원이나 관리자에게 합쳐 달라고 부탁하세요.',

  // 로그인
  wrongPassword: '비밀번호가 맞지 않습니다.',
  wrongCurrentPassword: '지금 비밀번호가 맞지 않습니다.',
  unknownPhone: '이 파일에 등록되지 않은 핸드폰입니다.',
  notMyPhone: '내가 등록한 핸드폰이 아닙니다.',
  phoneIncomplete: '핸드폰이 열쇠를 모두 돌려주지 않았습니다. 관리자에게 다시 등록 키를 받아 등록해 주세요.',
  phoneCancelled: '핸드폰 승인을 취소했습니다.',
  phoneTimeout: '3분 동안 승인하지 않아 멈췄습니다. 다시 눌러 주세요.',
  phoneFailed: '핸드폰에서 승인하지 못했습니다. 다시 눌러 주세요.',
  suspended: '일시 정지된 계정입니다. 관리자에게 물어보세요.',
  notApproved: '아직 승인되지 않았습니다. 관리자에게 확인 번호를 알려 주고 승인을 부탁하세요.',
  noAccess: '이 파일을 열 권한이 없습니다. 관리자에게 물어보세요.',
  locked: '잠겨 있습니다. 다시 로그인해 주세요.',

  // 받은 키
  wrongKey: '키가 맞지 않습니다. 받은 키를 다시 확인해 주세요.',
  keyExpired: '유효 기간이 지났습니다. 관리자에게 새 키를 받으세요.',
  keyUsed: '이미 쓴 키입니다. 관리자에게 새 키를 받으세요.',
  keyCancelled: '취소된 키입니다. 관리자에게 새 키를 받으세요.',
  wrongRecovery: '복구 키가 맞지 않습니다. 종이에 적은 32글자를 다시 확인해 주세요.',

  // 입력
  needName: '이름을 넣어 주세요.',
  needVaultName: '파일 이름을 넣어 주세요.',
  needPassword: '비밀번호를 넣어 주세요.',
  shortPassword: '비밀번호는 8자 이상이어야 합니다.',
  weakPassword: '비밀번호가 너무 쉽습니다. 다른 곳에서 쓰지 않는, 추측하기 어려운 것으로 정해 주세요.',
  passwordsDiffer: '비밀번호가 서로 다릅니다.',
  needReason: '까닭을 적어 주세요.',
  sameMemberName: '같은 이름의 구성원이 있습니다. 구분할 수 있게 적어 주세요.',
  sameTeamName: '같은 이름의 팀이 있습니다.',
  sameRequestName: '같은 이름의 구성원이나 팀이 있습니다. 거절한 뒤, 구분되는 이름으로 다시 신청해 달라고 하세요.',
  needTeamName: '팀 이름을 넣어 주세요.',
  needCharacters: '글자 종류를 하나 이상 골라 주세요.',
  badLength: '길이는 8자에서 64자 사이로 정해 주세요.',
  csvColumns: '첫 줄에 이름과 비밀번호 칸이 있어야 합니다.',
  csvEncoding: '표 파일을 읽을 수 없습니다. UTF-8 CSV로 저장한 파일인지 확인해 주세요.',

  // 규칙
  adminOnly: '관리자만 할 수 있습니다.',
  notAllowed: '이 비밀번호를 바꿀 권한이 없습니다.',
  cannotView: '이 비밀번호를 볼 권한이 없습니다.',
  managerOnly: '관리 권한이 있는 사람만 할 수 있습니다.',
  needManager: '관리하는 사람이 한 명은 있어야 합니다.',
  lastAdmin: '관리자가 한 명뿐이라 할 수 없습니다. 다른 사람을 먼저 관리자로 바꿔 주세요.',
  selfAction: '내 계정은 다른 관리자가 처리해야 합니다.',
  notActive: '지금 사용 중인 구성원이 아닙니다.',
  needSuccessor: '넘겨받을 사람을 모두 정해 주세요.',
  notFound: '찾을 수 없습니다. 다른 사람이 지웠을 수 있습니다.',
  badChange: '받아들일 수 없는 변경입니다.',
} as const;

export type ErrorCode = keyof typeof MESSAGES;

export class BeomkeyError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(MESSAGES[code]);
    this.name = 'BeomkeyError';
    this.code = code;
  }
}

/** 값이 있어야 하는 자리에 없으면 '찾을 수 없음'으로 멈춘다. */
export function must<T>(value: T | null | undefined, code: ErrorCode = 'notFound'): T {
  if (value === null || value === undefined) throw new BeomkeyError(code);
  return value;
}
