import { expect, test } from 'vitest';
import { generatePassword } from '../../src/core/generator.ts';
import { GENERATOR_DEFAULTS } from '../../src/core/settings.ts';

test('고른 길이로, 고른 종류가 하나씩은 들어간다', () => {
  for (let i = 0; i < 200; i += 1) {
    const made = generatePassword(GENERATOR_DEFAULTS);
    expect(made).toHaveLength(20);
    for (const kind of [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/]) expect(made).toMatch(kind);
  }
  expect(generatePassword({ length: 8, lower: false, upper: false, digits: true, symbols: false })).toMatch(/^\d{8}$/);
});

test('길이가 벗어나거나 아무 종류도 고르지 않으면 만들지 않는다', () => {
  expect(() => generatePassword({ ...GENERATOR_DEFAULTS, length: 7 })).toThrow('8자에서 64자');
  expect(() => generatePassword({ ...GENERATOR_DEFAULTS, length: 65 })).toThrow('8자에서 64자');
  expect(() => generatePassword({ length: 20, lower: false, upper: false, digits: false, symbols: false })).toThrow('하나 이상');
});
