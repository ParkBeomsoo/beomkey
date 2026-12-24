/** 빌드한 화면 파일을 정해진 폴더 안에서만 내준다. 프로그램 창과 핸드폰 승인 화면이 함께 쓴다. */
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

/** 화면은 함께 온 파일만 쓰고, 바깥 주소나 끼워 넣은 스크립트는 돌리지 않는다. */
export const PAGE_HEADERS = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export interface Page {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** root 아래의 folder 나 assets 에 있는 파일. 그 밖을 가리키거나 없으면 null */
export async function readPage(root: string, folder: string, path: string): Promise<Page | null> {
  const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
  const type = TYPES[extname(file)];
  if (!type || ![folder, 'assets'].some((allowed) => file.startsWith(join(root, allowed) + sep))) return null;
  try {
    return { type, bytes: new Uint8Array(await readFile(file)) };
  } catch {
    return null;
  }
}
