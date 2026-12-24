/** 점검: 교체가 필요한 것, 약한 것, 여러 곳에 똑같이 쓴 것, 바꾼 지 오래된 순서 */
import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as common from '@zxcvbn-ts/language-common';
import { type Content, contentOf, visibleItems } from './items.ts';
import type { Item } from './state.ts';
import type { Vault } from './vault.ts';

const estimator = new ZxcvbnFactory({ dictionary: { ...common.dictionary }, graphs: common.adjacencyGraphs });

/** 0~4 가운데 2 이하면 약하다고 본다: 공개된 도구로 하루 안에 맞힐 수 있는 정도 */
const WEAK_SCORE = 2;

/** 힌트로 받은 회사·이름을 단어로 쪼갠다(이 단어로 만든 비밀번호는 더 약하게 본다). */
const hintWords = (hints: string[]): string[] => hints.flatMap((hint) => hint.split(/[^\p{L}\p{N}]+/u)).filter((word) => word.length > 2);

/** 점검에서 '약함'으로 보는 기준(2 이하). */
export const isWeak = (password: string, hints: string[] = []): boolean => estimator.check(password, hintWords(hints)).score <= WEAK_SCORE;

/**
 * 로그인(마스터) 비밀번호로 받기에 너무 쉬운지 — 점수 2 미만(흔한 단어·연속 숫자 등).
 * 핸드폰 비밀이 새면 마지막으로 남는 것이 이 비밀번호라, 만들 때 가장 쉬운 것만 막는다.
 */
export const isTooWeak = (password: string, hints: string[] = []): boolean => estimator.check(password, hintWords(hints)).score < 2;

export interface Finding {
  item: Item;
  content: Content;
}

export interface CheckResult {
  rotate: Finding[];
  weak: Finding[];
  reused: Finding[][];
  old: Finding[];
}

export function runCheck(vault: Vault): CheckResult {
  const all = visibleItems(vault)
    .flatMap((item): Finding[] => {
      const content = contentOf(vault, item);
      return content ? [{ item, content }] : [];
    })
    .sort((a, b) => a.content.changedAt - b.content.changedAt);
  const same = new Map<string, Finding[]>();
  for (const found of all) same.set(found.content.password, [...(same.get(found.content.password) ?? []), found]);
  return {
    rotate: all.filter(({ item }) => item.marks.size > 0),
    weak: all.filter(({ content }) => isWeak(content.password, [content.name, content.account, content.url])),
    reused: [...same.values()].filter((group) => group.length > 1),
    old: all,
  };
}
