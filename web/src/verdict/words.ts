import type { TrialResult } from '../bench/protocol';

export const shown = (score: number) => (Math.abs(score) < 0.05 ? '0.0' : score.toFixed(1).replace('-', '−'));

/** The headline. Compares the scores as shown, so it never contradicts them. */
export function judge(you: number, ai: number): string {
  const [a, b] = [Number(you.toFixed(1)), Number(ai.toFixed(1))];
  if (a > b) return 'You beat the AI.';
  if (a === b) return 'You tied with the AI.';
  if (a < 0) return 'Your rule did more harm than good.';
  return 'The AI beat you.';
}

/** The same headline for the share image, where the visitor is speaking. */
export function judgeAloud(you: number, ai: number): string {
  return judge(you, ai).replace(/^You /, 'I ').replace(/^Your /, 'My ').replace(' you.', ' me.');
}

/** One sentence for screen readers and under the picture. */
export function whatHappened(withRule: TrialResult, without: TrialResult): string {
  const far = (r: TrialResult) => `${(r.overshootBps / 100).toFixed(1)}%`;
  return `With your rule the price fell ${far(withRule)} too far and took ${withRule.recoveryTicks} ticks to come right. Without it, ${far(without)} and ${without.recoveryTicks} ticks.`;
}
