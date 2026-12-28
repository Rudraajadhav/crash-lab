import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CASES, highest, lowest, main, results, shown } from './cases';

const BANS = ['Random search', 'Ban only', 'AI optimiser', 'Never allow short selling'];

it('includes every assumption we tested', () => {
  // The main result, two other fears, nine other crowds and five other scores.
  expect(CASES).toHaveLength(17);
  const worlds = Object.keys(results.other_worlds.worlds).filter((w) => w !== 'as assumed');
  expect(CASES.map((c) => c.id)).toEqual(expect.arrayContaining(worlds));
  const weights = Object.keys(main.rules['halt only'].other_weights).filter((w) => w !== 'as frozen');
  expect(CASES.map((c) => c.id)).toEqual(expect.arrayContaining(weights));
  for (const c of CASES) for (const row of c.rows) expect(row.score, `${c.name}, ${row.name}`).toEqual(expect.any(Number));
});

// The page says these things in words, so check them against the numbers.
it('halts scored below 0 and bans above 0 in every case', () => {
  expect(highest('Halt only')).toBeLessThan(0);
  for (const ban of BANS) expect(lowest(ban)).toBeGreaterThan(0);
});

it('the AI lost to random search and to the simple ban, and the intervals leave out 0', () => {
  for (const rival of ['random search', 'ban only'] as const) {
    expect(main.ai_versus[rival].ai_ahead_by).toBeLessThan(0);
    expect(main.ai_versus[rival].interval[1]).toBeLessThan(0);
  }
});

it('the order of the bans does change', () => {
  const winners = new Set(CASES.map((c) => [...c.rows].sort((a, b) => b.score - a.score)[0].name));
  expect(winners.size).toBeGreaterThan(1);
});

it('says the rules correctly', () => {
  const words = Object.fromEntries(CASES[0].rows.map((row) => [row.name, row.words]));
  expect(words['AI optimiser']).toBe('Ban short selling 274 ticks after a 2% fall');
  expect(words['Halt and ban']).toBe('Halt 77 ticks after a 7% fall, up to 2 times, and ban 1,000 ticks after a 10% fall');
});

it('rounds the same way as the published findings', () => {
  const text = readFileSync(new URL('../../../docs/FINDINGS.md', import.meta.url), 'utf8').replaceAll(' -', ' −');
  for (const row of CASES[0].rows) {
    expect(text).toContain(`${row.interval!.map(shown).join(' to ')} |`);
  }
  expect(shown(0.95)).toBe('1.0');
  expect(shown(-0.01)).toBe('0.0');
});
