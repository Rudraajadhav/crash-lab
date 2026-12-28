// Messages between the page and the worker that runs the C++ engine.

export interface MarketSetup {
  seed: number;
  traders: number;
  /** Ticks to run before the first frame, so the market is already busy. */
  warmup: number;
  /** Tick of a planned crash, used to replay one. */
  crashTick: number | null;
}

export type ToWorker =
  | { type: 'open'; run: number; setup: MarketSetup }
  | { type: 'step'; run: number }
  | { type: 'crash'; run: number };

/** Everything the page needs to draw one tick. */
export interface Frame {
  tick: number;
  price: number;
  /** How many traders are past their fear threshold. */
  panicking: number;
  /** Shares wanted within 2% below the price: how solid the floor is. */
  buyersNear: number;
  /** Figures waiting in the book: sellers first, each side best price first. */
  waiting: Uint32Array;
  prices: Int32Array;
  sellers: number;
  /** One entry per trader: 1 if panicking. */
  fear: Uint8Array;
}

export type FromWorker =
  | { type: 'ready'; run: number; figures: number; pastPrices: number[] }
  | { type: 'frame'; run: number; frame: Frame }
  | { type: 'failed'; message: string };
