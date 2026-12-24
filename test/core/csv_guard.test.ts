/** CSV 내보내기가 수식으로 시작하는 칸을 글자로 막고, 다시 가져오면 값이 그대로 돌아오는지. */
import { expect, test } from 'vitest';
import { readImport, writeCsv } from '../../src/core/csv.ts';
import type { ItemFields } from '../../src/core/items.ts';

const row = (over: Partial<ItemFields>): ItemFields => ({ name: '서비스', url: '', account: 'id', password: 'pw', memo: '', ...over });

test('수식으로 시작하는 칸은 앞에 따옴표를 붙여 내보낸다', () => {
  const csv = writeCsv([row({ name: '=HYPERLINK("http://x")', memo: '@cmd', password: '-500+1' })]);
  // 엑셀이 수식으로 읽지 않도록 작은따옴표로 막혀 있어야 한다.
  expect(csv).toContain(`"'=HYPERLINK`);
  expect(csv).toContain(`"'@cmd"`);
  expect(csv).toContain(`"'-500+1"`);
});

test('내보낸 뒤 다시 가져오면 막음 표시가 사라지고 값이 그대로다', () => {
  const original = row({ name: '=1+1', account: '+82-10', password: '=secret', memo: '보통메모' });
  const csv = writeCsv([original]);
  const { added, skipped } = readImport(csv);
  expect(skipped).toEqual([]);
  expect(added[0]).toEqual(original);
});

test('보통 값은 손대지 않는다', () => {
  const csv = writeCsv([row({ name: '깃랩', password: 'Abc-123' })]);
  expect(csv).toContain('"깃랩"');
  expect(csv).toContain('"Abc-123"'); // 가운데 - 는 수식이 아니므로 그대로
});
