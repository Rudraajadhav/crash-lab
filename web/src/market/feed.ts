// Asks the worker for ticks slightly ahead of time, so there is always one
// ready to draw.

import type { Frame, FromWorker, MarketSetup, ToWorker } from './protocol';

const AHEAD = 3;

export interface Ready {
  figures: number;
  pastPrices: number[];
}

export class MarketFeed {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private frames: Frame[] = [];
  private asked = 0;
  private run = 0;

  constructor(
    private onReady: (ready: Ready) => void,
    private onFailed: (message: string) => void,
  ) {
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(event.data);
    this.worker.onerror = (event) => this.onFailed(event.message);
  }

  open(setup: MarketSetup) {
    this.run += 1; // anything still on its way from the old market is ignored
    this.frames = [];
    this.asked = 0;
    this.send({ type: 'open', run: this.run, setup });
  }

  /** The next tick, or undefined if the worker has not finished it yet. */
  take(): Frame | undefined {
    const frame = this.frames.shift();
    this.topUp();
    return frame;
  }

  /** Starts the crash. Returns how many calm ticks are still to come first. */
  crash(): number {
    this.send({ type: 'crash', run: this.run });
    // Ticks already asked for were calm. The crash starts right after them.
    return this.frames.length + this.asked;
  }

  close() {
    this.worker.terminate();
  }

  private topUp() {
    while (this.frames.length + this.asked < AHEAD) {
      this.asked += 1;
      this.send({ type: 'step', run: this.run });
    }
  }

  private receive(message: FromWorker) {
    if (message.type === 'failed') return this.onFailed(message.message);
    if (message.run !== this.run) return;
    if (message.type === 'ready') {
      this.topUp();
      this.onReady(message);
    } else {
      this.asked -= 1;
      this.frames.push(message.frame);
    }
  }

  private send(message: ToWorker) {
    this.worker.postMessage(message);
  }
}
