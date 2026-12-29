// The six controls (PRD section 5), and how to say a rule in plain words.

import type { Rule } from '../engine/crashlab.js';

export type { Rule };

export const NO_RULE: Rule = {
  haltFallBps: 0,
  window: 50,
  haltLength: 50,
  maxHalts: 1,
  banAlways: false,
  banFallBps: 0,
  banLength: 200,
};

/** The AI optimiser's rule from research/results.json. A test checks they match. */
export const AI_RULE: Rule = { ...NO_RULE, banFallBps: 201, window: 51, banLength: 274 };
/** Its score on the experiment's 1,000 test sessions, from the same file. */
export const AI_TEST_SCORE = 26.3;

/** How a ruler reads and changes one part of something, usually a rule. */
export interface Control<T = Rule> {
  steps: number; // positions run from 0 to this
  low: string; // printed at each end of the ruler
  high: string;
  /** Long marks on the ruler are this many positions apart. */
  major: number;
  read(rule: T): number;
  write(rule: T, position: number): T;
  /** The value as shown and as read out. */
  show(rule: T): string;
}

const percent = (bps: number) => `${+(bps / 100).toFixed(1)}%`;
const clamp = (value: number, high: number) => Math.min(high, Math.max(0, Math.round(value)));

/** A ruler of whole numbers. */
function numbers(field: 'window' | 'haltLength' | 'maxHalts' | 'banLength', low: number, high: number, step: number, major: number): Control {
  const steps = (high - low) / step;
  return {
    steps,
    major,
    low: String(low),
    high: String(high),
    read: (rule) => clamp((rule[field] - low) / step, steps),
    write: (rule, position) => ({ ...rule, [field]: low + position * step }),
    show: (rule) => (field === 'maxHalts' ? String(rule[field]) : `${rule[field]} ticks`),
  };
}

// Falls go from 2% to 25% in half percents. "Off" sits past 25%, because a rule
// that waits for a huge fall almost never acts anyway.
const FALL_STEPS = 46;
const toBps = (position: number) => 200 + position * 50;
const fromBps = (bps: number) => clamp((bps - 200) / 50, FALL_STEPS);

export const CONTROLS = {
  window: numbers('window', 5, 200, 5, 9),
  haltFall: {
    steps: FALL_STEPS + 1,
    major: 6,
    low: '2%',
    high: 'Off',
    read: (rule) => (rule.haltFallBps === 0 ? FALL_STEPS + 1 : fromBps(rule.haltFallBps)),
    write: (rule, position) => ({ ...rule, haltFallBps: position > FALL_STEPS ? 0 : toBps(position) }),
    show: (rule) => (rule.haltFallBps === 0 ? 'Off' : percent(rule.haltFallBps)),
  } as Control,
  haltLength: numbers('haltLength', 5, 300, 5, 10),
  maxHalts: numbers('maxHalts', 1, 5, 1, 1),
  // "Always" sits before 2%, like a ban that no longer waits for a fall.
  banFall: {
    steps: FALL_STEPS + 2,
    major: 6,
    low: 'Always',
    high: 'Off',
    read: (rule) => (rule.banAlways ? 0 : rule.banFallBps === 0 ? FALL_STEPS + 2 : fromBps(rule.banFallBps) + 1),
    write: (rule, position) => ({
      ...rule,
      banAlways: position === 0,
      banFallBps: position === 0 || position > FALL_STEPS + 1 ? 0 : toBps(position - 1),
    }),
    show: (rule) => (rule.banAlways ? 'Always' : rule.banFallBps === 0 ? 'Off' : percent(rule.banFallBps)),
  } as Control,
  banLength: numbers('banLength', 20, 1000, 20, 7),
};

export const canHalt = (rule: Rule) => rule.haltFallBps > 0;
export const canBan = (rule: Rule) => rule.banAlways || rule.banFallBps > 0;
export const doesNothing = (rule: Rule) => !canHalt(rule) && !canBan(rule);

/** "Stop trading for 50 ticks after a 7% fall, once." One sentence for each part. */
export function inWords(rule: Rule): string {
  if (doesNothing(rule)) return 'No rule.';
  const parts: string[] = [];
  const within = `within ${rule.window} ticks`;
  if (canHalt(rule)) {
    const times = rule.maxHalts === 1 ? 'once' : `up to ${rule.maxHalts} times`;
    parts.push(`Stop trading for ${rule.haltLength} ticks after a ${percent(rule.haltFallBps)} fall ${within}, ${times}.`);
  }
  if (rule.banAlways) parts.push('Never allow short selling.');
  else if (canBan(rule)) {
    parts.push(`Ban short selling for ${rule.banLength} ticks after a ${percent(rule.banFallBps)} fall ${within}.`);
  }
  return parts.join(' ');
}
