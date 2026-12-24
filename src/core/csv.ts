/** 표 파일(CSV)을 읽고 쓴다. 다른 비밀번호 프로그램이 내보내는 흔한 칸 이름을 알아본다. */
import { BeomkeyError } from './errors.ts';
import type { ItemFields } from './items.ts';

const COLUMNS: Record<keyof Required<ItemFields>, string[]> = {
  name: ['name', 'title', '이름', '제목', '서비스'],
  url: ['url', 'website', 'web site', 'login_uri', 'uri', '주소', '사이트'],
  account: ['username', 'login_username', 'user name', 'user', 'login', 'id', 'email', '아이디', '계정'],
  password: ['password', 'login_password', '비밀번호', '암호'],
  memo: ['note', 'notes', 'memo', 'comment', '메모', '비고'],
  folder: ['folder', 'group', 'grouping', 'category', '폴더', '분류', '그룹'],
};

interface Row {
  line: number;
  cells: string[];
}

/** 따옴표 안의 쉼표·줄바꿈·따옴표 두 개를 글자로 읽는다. */
export function parseCsv(text: string): Row[] {
  const rows: Row[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = (): void => {
    cells.push(cell);
    if (cells.some((value) => value !== '')) rows.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < source.length; i += 1) {
    const letter = source[i] ?? '';
    if (letter === '\n') line += 1;
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (letter === '"' && cell === '') quoted = true;
    else if (letter === ',') {
      cells.push(cell);
      cell = '';
    } else if (letter === '\n') {
      endRow();
      start = line;
    } else cell += letter;
  }
  if (cell !== '' || cells.length > 0) endRow();
  return rows;
}

export interface ImportPlan {
  added: ItemFields[];
  skipped: { line: number; why: string }[];
}

export function readImport(text: string): ImportPlan {
  const [head, ...rows] = parseCsv(text);
  const titles = (head?.cells ?? []).map((title) => title.trim().toLowerCase());
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([field, names]) => [field, names.map((name) => titles.indexOf(name)).find((index) => index >= 0) ?? -1]),
  ) as Record<keyof Required<ItemFields>, number>;
  if (at.name < 0 || at.password < 0) throw new BeomkeyError('csvColumns');
  const plan: ImportPlan = { added: [], skipped: [] };
  for (const { line, cells } of rows) {
    const value = (field: keyof Required<ItemFields>): string => unguard(cells[at[field]] ?? '');
    const folder = value('folder').trim();
    const fields: ItemFields = { name: value('name').trim(), url: value('url').trim(), account: value('account').trim(), password: value('password'), memo: value('memo').trim(), ...(folder ? { folder } : {}) };
    if (!fields.name) plan.skipped.push({ line, why: '이름이 비어 있습니다' });
    else if (!fields.password) plan.skipped.push({ line, why: '비밀번호가 비어 있습니다' });
    else plan.added.push(fields);
  }
  return plan;
}

/**
 * 엑셀 같은 표 프로그램은 `=`·`+`·`-`·`@`·탭으로 시작하는 칸을 수식으로 실행한다.
 * 그래서 그런 칸은 앞에 작은따옴표를 붙여 글자로만 읽히게 한다(수식 주입 막기).
 * beomkey 로 다시 가져올 때 이 따옴표를 떼므로(unguard) 값은 그대로 돌아온다.
 */
const RISKY = new Set(['=', '+', '-', '@', '\t', '\r']);
const guard = (value: string): string => (RISKY.has(value[0] ?? '') ? `'${value}` : value);
const unguard = (value: string): string => (value[0] === "'" && RISKY.has(value[1] ?? '') ? value.slice(1) : value);

/** 어떤 글자가 들어가도 늘 따옴표로 감싸고, 수식으로 시작하는 칸은 글자로 막는다. */
const quote = (value: string): string => `"${guard(value).replaceAll('"', '""')}"`;

export function writeCsv(rows: ItemFields[]): string {
  const head = ['name', 'url', 'username', 'password', 'note', 'folder'];
  const lines = [head.map((cell) => `"${cell}"`), ...rows.map((row) => [row.name, row.url, row.account, row.password, row.memo, row.folder ?? ''].map(quote))];
  // 앞의 표시(BOM)가 있어야 엑셀이 한글을 바르게 읽는다.
  return `\uFEFF${lines.map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}
