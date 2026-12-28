// Runs the C++ engine away from the page, so the page never freezes.

import createEngine, { type BrowserMarket } from '../engine/crashlab.js';
import { GIANT_SELL_TICKS, GIANT_SHARES_PCT, readFrame } from '../bench/run';
import { NO_RULE } from '../rules/rule';
import type { FromWorker, ToWorker } from './protocol';

const engine = createEngine();
let market: BrowserMarket | null = null;

function send(message: FromWorker, transfer: Transferable[] = []) {
  postMessage(message, { transfer });
}

async function handle(message: ToWorker) {
  const { BrowserMarket } = await engine;

  if (message.type === 'open') {
    const { seed, traders, warmup, crashTick } = message.setup;
    market?.delete();
    market = new BrowserMarket(seed, traders, GIANT_SHARES_PCT, GIANT_SELL_TICKS, crashTick ?? -1, NO_RULE);
    const pastPrices: number[] = [];
    for (let i = 0; i < warmup; i++) {
      market.step();
      pastPrices.push(market.price());
    }
    send({ type: 'ready', run: message.run, figures: market.figures(), pastPrices });
    return;
  }

  if (!market) return;
  if (message.type === 'crash') {
    market.crash();
  } else {
    market.step();
    const frame = readFrame(market);
    send({ type: 'frame', run: message.run, frame }, [
      frame.waiting.buffer,
      frame.prices.buffer,
      frame.fear.buffer,
    ]);
  }
}

onmessage = (event: MessageEvent<ToWorker>) => {
  handle(event.data).catch((error: unknown) => {
    send({ type: 'failed', message: String(error) });
  });
};
