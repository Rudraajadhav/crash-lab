// The website must run exactly the same market as the tested C++ engine.

import { expect, it } from 'vitest';
import createEngine from '../engine/crashlab.js';
import { NO_RULE } from '../rules/rule';

it('replays a crash exactly: a pressed button and a planned crash match', async () => {
  const { BrowserMarket } = await createEngine();
  const pressed = new BrowserMarket(9, 1000, 60, 100, -1, NO_RULE);
  for (let i = 0; i < 300; i++) pressed.step();
  pressed.crash();
  for (let i = 0; i < 300; i++) pressed.step();

  const planned = new BrowserMarket(9, 1000, 60, 100, 300, NO_RULE);
  for (let i = 0; i < 600; i++) planned.step();

  expect(planned.tradeHash()).toBe(pressed.tradeHash());
});

it('puts every waiting figure on one side only, sellers above buyers', async () => {
  const { BrowserMarket } = await createEngine();
  const market = new BrowserMarket(3, 1000, 60, 100, -1, NO_RULE);
  for (let i = 0; i < 200; i++) market.step();
  market.look();
  const waiting = [...market.waiting()];
  const prices = [...market.prices()];
  const sellers = market.sellers();
  expect(new Set(waiting).size).toBe(waiting.length);
  expect(Math.max(...waiting)).toBeLessThan(market.figures());
  expect(Math.min(...prices.slice(0, sellers))).toBeGreaterThan(Math.max(...prices.slice(sellers)));
});
