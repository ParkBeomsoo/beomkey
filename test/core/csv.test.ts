import { expect, test } from 'vitest';
import { parseCsv, readImport, writeCsv } from '../../src/core/csv.ts';
import { fields } from '../kit.ts';

test('따옴표 안의 쉼표·줄바꿈·따옴표를 글자로 읽는다', () => {
  expect(parseCsv('name,password\r\n"a, b","p""q\nr"\r\n').map((row) => row.cells)).toEqual([
    ['name', 'password'],
    ['a, b', 'p"q\nr'],
  ]);
});

test('여러 프로그램의 칸 이름을 알아보고, 비밀번호가 빈 줄은 줄 번호와 함께 건너뛴다', () => {
  const plan = readImport('Title,Website,Username,Password,Notes\n메일,mail.example.com,me,pw1,메모\n빈 것,,me,,\n');
  expect(plan.added).toEqual([{ name: '메일', url: 'mail.example.com', account: 'me', password: 'pw1', memo: '메모' }]);
  expect(plan.skipped).toEqual([{ line: 3, why: '비밀번호가 비어 있습니다' }]);
  expect(() => readImport('이름,주소\n메일,x')).toThrow('비밀번호 칸');
});

test('내보낸 것을 다시 읽으면 같고, 엑셀이 한글을 읽게 표시를 넣는다', () => {
  const rows = [fields('회사 대표 메일', '=1+1,"x"'), { ...fields('은행'), memo: '두\n줄' }];
  const text = writeCsv(rows);
  expect(text.startsWith('\uFEFF')).toBe(true);
  expect(readImport(text).added).toEqual(rows);
});
