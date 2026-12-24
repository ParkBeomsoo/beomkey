/** 바깥에 기대는 것들의 모양: 시계·클립보드·핸드폰·파일 고르기 창·디스크. 시험할 때는 여기를 바꿔 끼운다. */

/** 핸드폰에 물어볼 것 */
export type PhoneAsk =
  /** 이미 등록한 핸드폰으로 연다. name 은 여러 계정 가운데 고르는 데 도움이 되는 파일 이름 */
  | { kind: 'login'; name: string }
  /** 핸드폰에 새 패스키를 만든다. handle 은 패스키 안에 넣을 64바이트, name 은 핸드폰에 보일 이름 */
  | { kind: 'register'; handle: Uint8Array; name: string };

export interface PhoneAnswer {
  handle: Uint8Array;
  prf: Uint8Array | null;
}

export interface PhonePort {
  /** 사용자가 핸드폰으로 승인하면 끝난다. 취소하면 signal 이 멈춘다. */
  ask(ask: PhoneAsk, signal: AbortSignal): Promise<PhoneAnswer>;
}

export interface ClipboardPort {
  write(text: string): Promise<void>;
  read(): Promise<string>;
  clear(): Promise<void>;
}

export interface DialogPort {
  openVault(): Promise<string | null>;
  newVault(name: string): Promise<string | null>;
  openCopy(): Promise<string | null>;
  openCsv(): Promise<string | null>;
  saveCsv(name: string): Promise<string | null>;
}

/** 디스크. 저장은 새 파일을 다 쓴 뒤 바꿔치기한다. */
export interface DiskPort {
  read(path: string): Promise<Uint8Array>;
  /** 파일이 바뀌었는지 알아보는 표시. 파일이 없으면 null */
  stamp(path: string): Promise<string | null>;
  write(path: string, bytes: Uint8Array): Promise<void>;
  replace(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** 다른 프로그램이 저장 중이면 false */
  lock(path: string): Promise<boolean>;
}

export interface RecentFile {
  path: string;
  name: string;
}

export interface RecentPort {
  list(): Promise<RecentFile[]>;
  remember(file: RecentFile): Promise<void>;
}

export interface Ports {
  now(): number;
  phone: PhonePort;
  clipboard: ClipboardPort;
  dialogs: DialogPort;
  disk: DiskPort;
  recent: RecentPort;
  /** 마지막으로 본 파일의 사본(암호문)을 두는 이 컴퓨터의 폴더 */
  copies: string;
}
