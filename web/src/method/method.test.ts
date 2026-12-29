import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import createEngine from '../engine/crashlab.js';
import { NO_RULE } from '../rules/rule';
import {
  CRASHES,
  CROWD,
  headcounts,
  measureFall,
  middle,
  NORMAL_TREND,
  PANICKING,
  SHOWN,
  SOLD,
  TREND,
  WARMUP,
} from './crowd';

const engine = readFileSync(new URL('../../../engine/include/crashlab/config.hpp', import.meta.url), 'utf8');
const setting = (name: string) => Number(engine.match(new RegExp(`int ${name} = ([\\d']+);`))![1]);

it('describes the same crowd as the engine', () => {
  const names = ['noise_pct', 'trend_pct', 'value_pct', 'maker_pct', 'short_pct'];
  expect(CROWD.map((t) => t.share)).toEqual(names.map(setting));
  expect(setting('traders')).toBe(1000);
});

it('shows the same market as the experiments', async () => {
  const { CrowdMarket, Trial } = await createEngine();
  const shown = new CrowdMarket(7, NORMAL_TREND);
  for (let i = 0; i < 500; i++) shown.step();
  shown.crash();
  for (let i = 500; i < 2000; i++) shown.step();
  expect(shown.tradeHash()).toBe(new Trial(7, 1, 1, NO_RULE).tradeHash()); // crash 1 is the giant seller
});

it('puts every trader in the right group at every setting', async () => {
  const { CrowdMarket } = await createEngine();
  for (let position = 0; position <= TREND.steps; position++) {
    const trend = TREND.write(0, position);
    const types = [...new CrowdMarket(1, trend).types()];
    expect(types).toEqual(headcounts(trend).flatMap((count, type) => Array<number>(count).fill(type)));
  }
});

it('only traders who can panic do, and trend followers sell in a crash', async () => {
  const { CrowdMarket } = await createEngine();
  const market = new CrowdMarket(SHOWN, NORMAL_TREND);
  const [noise, trend, value] = headcounts(NORMAL_TREND);
  for (let i = 0; i < WARMUP; i++) market.step();
  expect([...market.doing()].every((what) => what < PANICKING)).toBe(true);
  market.crash();
  let panicked = 0;
  let trendSold = 0;
  for (let i = 0; i < 60; i++) {
    market.step();
    const doing = [...market.doing()];
    expect(doing.slice(noise + trend + value).every((what) => what < PANICKING)).toBe(true);
    panicked = Math.max(panicked, doing.filter((what) => what >= PANICKING).length);
    trendSold = Math.max(trendSold, doing.slice(noise, noise + trend).filter((what) => what % PANICKING === SOLD).length);
  }
  expect(panicked).toBeGreaterThan(20);
  expect(trendSold).toBeGreaterThan(50);
});

it('more trend followers make deeper crashes, and the crash we show is a typical one', async () => {
  const engine = await createEngine();
  const usual = [0, 25, 50].map((trend) => {
    const falls = Array.from({ length: CRASHES }, (_, i) => measureFall(engine, i + 1, trend).percent);
    expect(Math.abs(falls[SHOWN - 1] - middle(falls))).toBeLessThan(2);
    return middle(falls);
  });
  expect(usual[1]).toBeGreaterThan(usual[0] + 5);
  expect(usual[2]).toBeGreaterThan(usual[1] + 5);
});

it('finds the middle value', () => {
  expect(middle([3, 1, 2])).toBe(2);
  expect(middle([4, 1, 2, 3])).toBe(2.5);
});
