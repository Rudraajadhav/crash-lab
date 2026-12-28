// Runs the C++ engine away from the page, so the page never freezes.

import createEngine, { type BrowserMarket } from '../engine/crashlab.js';
import type { Frame, FromWorker, ToWorker } from './protocol';

// The landing crash is bigger than the one in our experiments (60% of the
// crowd's shares over 100 ticks, not 20% over 40), because a crowd of 10,000
// absorbs a small sale. See docs/ASSUMPTIONS.md.
const GIANT_SHARES_PCT = 60;
const GIANT_SELL_TICKS = 100;

const engine = createEngine();
let market: BrowserMarket | null = null;

function send(message: FromWorker, transfer: Transferable[] = []) {
  postMessage(message, { transfer });
}

function read(m: BrowserMarket): Frame {
  m.look();
  return {
    // The engine counts finished ticks, so the newest one is tick() - 1.
    tick: m.tick() - 1,
    price: m.price(),
    panicking: m.panickingCount(),
    buyersNear: m.buyersNear(),
    // slice() copies the data out of WebAssembly memory.
    waiting: m.waiting().slice(),
    prices: m.prices().slice(),
    sellers: m.sellers(),
    fear: m.panicking().slice(),
  };
}

async function handle(message: ToWorker) {
  const { BrowserMarket } = await engine;

  if (message.type === 'open') {
    const { seed, traders, warmup, crashTick } = message.setup;
    market?.delete();
    market = new BrowserMarket(seed, traders, GIANT_SHARES_PCT, GIANT_SELL_TICKS, crashTick ?? -1);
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
    const frame = read(market);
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
