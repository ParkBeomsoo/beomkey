/** 고른 길이와 글자 종류로 비밀번호를 만든다. */
import { randomBelow } from './crypto.ts';
import { BeomkeyError } from './errors.ts';
import { GENERATED_LENGTH, type GeneratorOptions } from './settings.ts';

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!#$%&*+-=?@^_~',
} as const;

const pick = (letters: string): string => letters[randomBelow(letters.length)] ?? '';

export function generatePassword(options: GeneratorOptions): string {
  const sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((kind) => options[kind]).map((kind) => SETS[kind]);
  if (sets.length === 0) throw new BeomkeyError('needCharacters');
  if (!Number.isInteger(options.length) || options.length < GENERATED_LENGTH.min || options.length > GENERATED_LENGTH.max) throw new BeomkeyError('badLength');
  const all = sets.join('');
  // 고른 종류가 하나씩은 들어가게 하고, 나머지를 채운 뒤 자리를 섞는다.
  const letters = [...sets.map(pick), ...Array.from({ length: options.length - sets.length }, () => pick(all))];
  for (let i = letters.length - 1; i > 0; i -= 1) {
    const j = randomBelow(i + 1);
    [letters[i], letters[j]] = [letters[j] ?? '', letters[i] ?? ''];
  }
  return letters.join('');
}
