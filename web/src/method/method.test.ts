import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CROWD } from './crowd';

const engine = readFileSync(new URL('../../../engine/include/crashlab/config.hpp', import.meta.url), 'utf8');
const setting = (name: string) => Number(engine.match(new RegExp(`int ${name} = ([\\d']+);`))![1]);

it('describes the same crowd as the engine', () => {
  const names = ['noise_pct', 'trend_pct', 'value_pct', 'maker_pct', 'short_pct'];
  expect(CROWD.map((t) => t.share)).toEqual(names.map(setting));
  expect(setting('traders')).toBe(1000);
});
