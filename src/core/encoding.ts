/** 내용을 바이트로, 바이트를 글자로 바꾼다. 같은 내용은 늘 같은 바이트가 된다. */

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export const utf8 = (text: string): Uint8Array => encoder.encode(text);
export const fromUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes);

export const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
export const fromB64 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'base64url'));

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** 이름표마다 길이를 앞에 붙여 이어 붙인다. ("ab","c") 와 ("a","bc") 가 같은 바이트가 되지 않게 한다. */
export function framed(...parts: (Uint8Array | string)[]): Uint8Array {
  return concat(
    ...parts.flatMap((part) => {
      const bytes = typeof part === 'string' ? utf8(part) : part;
      const size = new Uint8Array(4);
      new DataView(size.buffer).setUint32(0, bytes.length);
      return [size, bytes];
    }),
  );
}

/** 칸 이름 순서를 맞춘 JSON. 두 사람이 따로 저장해도 같은 내용이면 같은 글이 된다. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => {
    if (inner === null || typeof inner !== 'object' || Array.isArray(inner)) return inner;
    const record = inner as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
}

/** 헷갈리는 I·L·O·U 를 뺀 글자 32개 (Crockford base32) */
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 무작위 바이트를 사람이 옮겨 적는 키로 바꾼다: ABCD-EFGH-… */
export function toCode(bytes: Uint8Array, length: number): string {
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < length) {
      out += CODE_ALPHABET[(value >>> (bits - 5)) & 31] ?? '';
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return (out.match(/.{4}/g) ?? []).join('-');
}

/** 옮겨 적으며 생긴 띄어쓰기·소문자와 I·L·O 를 바로잡는다. 길이가 다르면 null */
export function readCode(text: string, length: number): string | null {
  const clean = text
    .toUpperCase()
    .replace(/[\s\-–—]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
  if (clean.length !== length) return null;
  return [...clean].every((letter) => CODE_ALPHABET.includes(letter)) ? clean : null;
}
