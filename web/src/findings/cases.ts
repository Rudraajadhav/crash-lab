// The published results, one set of scores for each assumption we changed.
// Every number comes from research/results.json. None are typed in here.

import published from '../../../research/results.json';

export const results = published;
export const main = published.fear.SAME;

export interface Row {
  name: string;
  words: string;
  score: number;
  interval?: [number, number];
}

export interface Case {
  id: string;
  group: string;
  name: string;
  /** What was changed, and how much testing is behind these numbers. */
  note: string;
  rows: Row[];
}

const NAMES = {
  'random search': 'Random search',
  'ban only': 'Ban only',
  'AI optimiser': 'AI optimiser',
  'never allow shorts': 'Never allow short selling',
  'halt and ban': 'Halt and ban',
  'halt only': 'Halt only',
} as const;
type Key = keyof typeof NAMES;
const KEYS = Object.keys(NAMES) as Key[];

type Rules = typeof main.rules;
const percent = (bps: number) => `${(bps / 100).toFixed(1).replace('.0', '')}%`;

/** One decimal place, with halves away from zero, as in docs/FINDINGS.md.
 *  toFixed alone turns 0.95 into 0.9, because computers store it slightly low. */
export function shown(n: number): string {
  const rounded = Math.round((Math.abs(n) + 1e-9) * 10) / 10;
  return `${n < 0 && rounded > 0 ? '−' : ''}${rounded.toFixed(1)}`;
}

const ticks = (n: unknown) => `${(n as number).toLocaleString('en-GB')} ticks`;

/** The rule in a few words, from the settings the experiment used. */
function words(key: Key, rules: Rules): string {
  const rule = rules[key].rule as Partial<Record<string, number | boolean>>;
  if (rule.ban_always) return 'All day, every day';
  const halt = rule.halt_fall_bps && `Halt ${ticks(rule.halt_length)} after a ${percent(rule.halt_fall_bps as number)} fall, up to ${rule.max_halts} times`;
  const ban = rule.ban_fall_bps && `ban ${ticks(rule.ban_length)} after a ${percent(rule.ban_fall_bps as number)} fall`;
  if (halt && ban) return `${halt}, and ${ban}`;
  return halt || `Ban short selling ${String(ban).slice(4)}`;
}

const pair = (interval: number[]) => [interval[0], interval[1]] as [number, number];

const fearCase = (fear: keyof typeof published.fear, id: string, group: string, name: string, note: string): Case => {
  const rules = published.fear[fear].rules as Rules;
  return {
    id,
    group,
    name,
    note,
    rows: KEYS.map((key) => ({ name: NAMES[key], words: words(key, rules), score: rules[key].score, interval: pair(rules[key].interval) })),
  };
};

const thousand = `Each rule faced the same ${published.test_sessions_per_rule.toLocaleString('en-GB')} test sessions.`;

const WORLDS: Record<string, [string, string]> = {
  'more trend followers': ['More trend followers', 'More traders who sell because the price is falling.'],
  'fewer trend followers': ['Fewer trend followers', 'Fewer traders who sell because the price is falling.'],
  'more value investors': ['More value investors', 'More traders who buy when the price looks too low.'],
  'fewer value investors': ['Fewer value investors', 'Fewer traders who buy when the price looks too low.'],
  'more short sellers': ['More short sellers', 'More traders who bet on falls.'],
  'more market makers': ['More market makers', 'More traders who offer to buy and sell all day.'],
  'panic sells more': ['Panic sells more', 'Panicking traders are more likely to sell.'],
  'panic sells less': ['Panic sells less', 'Panicking traders are less likely to sell.'],
  'halts wipe memory': ['Halts wipe memory', 'After a halt, traders forget the fall that came before it.'],
};

const WEIGHTS: Record<string, [string, string]> = {
  'equal crash weights': ['Fall, recovery and trading count equally', 'We changed the score, not the market.'],
  'only the fall matters more': ['The fall counts for more', 'We changed the score, not the market.'],
  'ignore trading difficulty': ['Trading difficulty is ignored', 'We changed the score, not the market.'],
  'interference costs half': ['Interference costs half', 'We changed the score, not the market.'],
  'interference costs double': ['Interference costs double', 'We changed the score, not the market.'],
};

const FEAR = 'Fear in a halt';

export const CASES: Case[] = [
  fearCase('SAME', 'main', 'Main result', 'Nothing changed', `Fear stays the same during a halt. ${thousand}`),
  fearCase('FADES', 'fades', FEAR, 'Fear fades', `Traders calm down during a halt. The AI and random search both searched again. ${thousand}`),
  fearCase('GROWS', 'grows', FEAR, 'Fear grows', `Traders get more afraid during a halt. The AI and random search both searched again. ${thousand}`),
  ...Object.entries(WORLDS).map(([key, [name, what]]): Case => {
    const world = published.other_worlds.worlds[key as keyof typeof published.other_worlds.worlds];
    return {
      id: key,
      group: 'A different crowd',
      name,
      note: `${what} ${published.other_worlds.sessions_per_rule} sessions per rule. Halt and ban together was not run here.`,
      rows: KEYS.filter((k) => k !== 'halt and ban').map((k) => {
        const { score, interval } = world[k as keyof typeof world];
        return { name: NAMES[k], words: words(k, main.rules), score, interval: pair(interval) };
      }),
    };
  }),
  ...Object.entries(WEIGHTS).map(([key, [name, what]]): Case => ({
    id: key,
    group: 'A different score',
    name,
    note: `${what} ${thousand} We did not work out intervals for these.`,
    rows: KEYS.map((k) => {
      const weights = main.rules[k].other_weights;
      return { name: NAMES[k], words: words(k, main.rules), score: weights[key as keyof typeof weights] };
    }),
  })),
];

const scoreIn = (c: Case, name: string) => c.rows.find((row) => row.name === name)!.score;
export const lowest = (name: string) => Math.min(...CASES.map((c) => scoreIn(c, name)));
export const highest = (name: string) => Math.max(...CASES.map((c) => scoreIn(c, name)));
