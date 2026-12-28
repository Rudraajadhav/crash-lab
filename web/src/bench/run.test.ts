import { expect, it } from 'vitest';
import createEngine from '../engine/crashlab.js';
import { isOver, tellStory, type TickSummary } from '../market/crash';
import { NO_RULE } from '../rules/rule';
import { GIANT_SELL_TICKS, GIANT_SHARES_PCT, readFrame, rehearse } from './run';

it('the desk replays the same fall the landing page showed', async () => {
  const engine = await createEngine();
  const crashTick = 300;
  for (let seed = 1; seed <= 40; seed++) {
    // The landing page: step until the story is over.
    const market = new engine.BrowserMarket(seed, 1500, GIANT_SHARES_PCT, GIANT_SELL_TICKS, crashTick, NO_RULE);
    const ticks: TickSummary[] = [];
    let story = null;
    while (!story || !isOver(story, ticks[ticks.length - 1].tick)) {
      market.step();
      const { tick, price, panicking, buyersNear } = readFrame(market);
      ticks.push({ tick, price, panicking, buyersNear });
      if (tick >= crashTick) story = tellStory(ticks, crashTick, 1500);
    }
    market.delete();

    const desk = rehearse(engine, { seed, traders: 1500, crashTick }, NO_RULE);
    expect([desk.low.tick, desk.low.price]).toEqual([story.lowTick, story.lowPrice]);
    expect(desk.fallPct).toBeCloseTo(story.fallPct, 10);
  }
}, 60_000);
