/**
 * 보관 파일의 겉모양.
 *
 *   'beomkey1' │ 머리 길이(4) │ 머리(JSON) │ 몸(암호문) │ 확인값(32)
 *
 * 머리에는 로그인하기 전에 필요한 것만 있다. 이름·아이디·구성원처럼 읽을 수 있는 것은 모두 몸 안에 잠겨 있다.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { Change } from './changes.ts';
import { checksum, equal, hash, seal, unseal } from './crypto.ts';
import { b64, canonical, concat, framed, fromB64, fromUtf8, utf8 } from './encoding.ts';
import { BeomkeyError } from './errors.ts';
import { FORMAT_VERSION } from './settings.ts';

const MAGIC = utf8('beomkey1');
const CHECK_BYTES = 32;
/** 압축을 풀어 메모리를 가득 채우는 파일을 막는다. */
const BODY_LIMIT = 256 * 1024 * 1024;

/** 비밀번호와 핸드폰의 비밀을 합쳐야 풀리는 로그인 정보 한 개 */
export interface LoginSlot {
  slot: string;
  salt: string;
  passes: number;
  memoryBytes: number;
  /** 핸드폰이 새로 계산해 준 값까지 섞었는지 */
  prf: boolean;
  box: string;
  /** 일시 정지 중이라는 안내 표시 */
  held?: boolean;
}

/** 아직 승인되지 않은 가입 신청. 내용은 관리자만 읽는다. */
export interface JoinRequest {
  id: string;
  org: string;
  box: string;
  login: LoginSlot;
}

export type SpentWhy = 'used' | 'cancelled' | 'expired';

export interface Header {
  format: number;
  vault: string;
  /** 가입 신청을 잠글 관리자들의 공개 열쇠 */
  org: { id: string; pk: string };
  /** 몸을 잠근 열쇠의 이름표와, 사람마다 감싼 그 열쇠 */
  key: string;
  wraps: Record<string, string>;
  logins: LoginSlot[];
  requests: JoinRequest[];
  /** 다 쓴 초대 키의 이름표 — 왜 안 되는지 알려 주는 데만 쓴다 */
  spent: Record<string, SpentWhy>;
}

export interface UsageChunk {
  id: string;
  /** 서명한 글 그대로 */
  b: string;
  s: string;
}

export interface Body {
  changes: Change[];
  blobs: Record<string, string>;
  /** 열쇠 이름표 → 받는 쪽 이름표 → 감싼 열쇠 */
  wraps: Record<string, Record<string, string>>;
  usage: UsageChunk[];
  /** 지난 몸 열쇠 — 예전에 갈라진 사본을 합칠 때 쓴다 */
  vaultKeys: Record<string, string>;
}

export interface VaultFile {
  header: Header;
  body: Uint8Array;
}

const bodyBinding = (header: Pick<Header, 'vault' | 'key'>): Uint8Array => framed('beomkey/body', header.vault, header.key);

export const sealBody = (header: Pick<Header, 'vault' | 'key'>, key: Uint8Array, body: Body): Uint8Array =>
  seal(key, deflateRawSync(utf8(canonical(body))), bodyBinding(header));

/** 조각의 이름표는 내용에서 나온다. 서명된 기록이 이 이름표를 가리키므로, 조각만 바꿔치기할 수 없다. */
export const blobId = (bytes: Uint8Array): string => b64(hash(16, 'beomkey/blob', bytes));

export function openBody(file: VaultFile, key: Uint8Array): Body | null {
  const packed = unseal(key, file.body, bodyBinding(file.header));
  if (!packed) return null;
  const body = JSON.parse(fromUtf8(inflateRawSync(packed, { maxOutputLength: BODY_LIMIT }))) as Body;
  body.blobs = Object.fromEntries(Object.entries(body.blobs).filter(([id, blob]) => blobId(fromB64(blob)) === id));
  return body;
}

export function encodeFile(file: VaultFile): Uint8Array {
  const header = utf8(canonical(file.header));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, header.length);
  const content = concat(MAGIC, size, header, file.body);
  return concat(content, checksum(content));
}

/** 잘리거나 바뀐 파일은 열지 않는다. */
export function decodeFile(bytes: Uint8Array): VaultFile {
  const mark = fromBytes(bytes.subarray(0, MAGIC.length));
  if (mark !== 'beomkey1') throw new BeomkeyError(mark.startsWith('beomkey') ? 'newerFormat' : bytes.length === 0 ? 'broken' : 'notVault');
  const end = bytes.length - CHECK_BYTES;
  if (end < MAGIC.length + 4 || !equal(checksum(bytes.subarray(0, end)), bytes.subarray(end))) throw new BeomkeyError('broken');
  const size = new DataView(bytes.buffer, bytes.byteOffset + MAGIC.length, 4).getUint32(0);
  const start = MAGIC.length + 4 + size;
  if (start > end) throw new BeomkeyError('broken');
  let header: Header;
  try {
    header = JSON.parse(fromUtf8(bytes.subarray(MAGIC.length + 4, start))) as Header;
  } catch {
    throw new BeomkeyError('broken');
  }
  if (header.format > FORMAT_VERSION) throw new BeomkeyError('newerFormat');
  // 파일 번호는 이 컴퓨터에 두는 사본의 이름으로도 쓰이므로 글자를 제한한다.
  const sound = /^[\w-]{20,64}$/.test(header.vault) && Array.isArray(header.logins) && Array.isArray(header.requests);
  if (!sound || typeof header.wraps !== 'object' || typeof header.org?.pk !== 'string') throw new BeomkeyError('broken');
  return { header, body: bytes.slice(start, end) };
}

const fromBytes = (bytes: Uint8Array): string => String.fromCharCode(...bytes);
