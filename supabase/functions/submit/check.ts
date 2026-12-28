// Decides whether something sent to the leaderboard is allowed. Anyone can send
// anything here, so nothing is trusted until it has been checked.

import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from 'obscenity';

/** Goes up when a change to the engine or the score would change results. */
export const ENGINE_VERSION = '1';

export interface Entry {
  nickname: string;
  rule: Record<string, number | boolean>;
  score: number;
}

// PRD section 5. Falls are in hundredths of a percent, and 0 means off.
const RANGES = {
  haltFallBps: [200, 2500],
  window: [5, 200],
  haltLength: [5, 300],
  maxHalts: [1, 5],
  banFallBps: [200, 2500],
  banLength: [20, 1000],
} as const;

const RESERVED = ['aioptimiser', 'randomsearch', 'crashlab', 'admin'];
const rude = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

export function checkNickname(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Enter a nickname.');
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ');
  if (name.length < 2 || name.length > 20) throw new Error('Use a nickname of 2 to 20 characters.');
  // No dots, slashes or @ signs, so no links and no email addresses.
  if (!/^[\p{Script=Latin}0-9 _'-]+$/u.test(name) || !/[\p{L}0-9]/u.test(name)) {
    throw new Error('Use only letters from the Latin alphabet, numbers, spaces, hyphens and underscores.');
  }
  if (RESERVED.includes(name.toLowerCase().replace(/[^a-z0-9]/g, '')) || rude.hasMatch(name)) {
    throw new Error('Choose a different nickname.');
  }
  return name;
}

/** Returns the rule with unused settings reset, so the same rule always looks the same. */
export function checkRule(value: unknown): Entry['rule'] {
  const bad = new Error('That rule is not valid.');
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw bad;
  const rule = value as Record<string, unknown>;
  if (Object.keys(rule).length !== 7 || typeof rule.banAlways !== 'boolean') throw bad;
  for (const [name, [low, high]] of Object.entries(RANGES)) {
    const n = rule[name];
    const off = n === 0 && name.endsWith('FallBps');
    if (!Number.isInteger(n) || (!off && ((n as number) < low || (n as number) > high))) throw bad;
  }
  const r = rule as { [K in keyof typeof RANGES]: number } & { banAlways: boolean };
  const halts = r.haltFallBps > 0;
  const bansAfterFall = !r.banAlways && r.banFallBps > 0;
  if (!halts && !bansAfterFall && !r.banAlways) throw new Error('Set a rule first.');
  return {
    haltFallBps: r.haltFallBps,
    window: halts || bansAfterFall ? r.window : 5,
    haltLength: halts ? r.haltLength : 5,
    maxHalts: halts ? r.maxHalts : 1,
    banAlways: r.banAlways,
    banFallBps: bansAfterFall ? r.banFallBps : 0,
    banLength: bansAfterFall ? r.banLength : 20,
  };
}

export function checkEntry(body: unknown): Entry {
  if (typeof body !== 'object' || body === null) throw new Error('Nothing was sent.');
  const { nickname, rule, score, engineVersion } = body as Record<string, unknown>;
  if (engineVersion !== ENGINE_VERSION) throw new Error('This page is out of date. Reload it and test your rule again.');
  if (typeof score !== 'number' || !Number.isFinite(score) || score > 100 || score < -5000) {
    throw new Error('That score is not valid.');
  }
  return { nickname: checkNickname(nickname), rule: checkRule(rule), score: Math.round(score * 10) / 10 };
}
