// Plays the market on the Method page: a price line, and every trader in the
// group they belong to. Runs on the page itself, because 1,000 traders take
// far less than a millisecond a tick.

import type { CrowdMarket, Engine } from '../engine/crashlab.js';
import { drawFigures } from '../floor/figures';
import { CRASH_TICKS } from '../market/crash';
import { CONCRETE, INK, prepare } from '../ui/plot';
import { BOUGHT, headcounts, PANICKING, SHOWN, SOLD, WARMUP } from './crowd';

const TICKS_PER_SECOND = 20;
const ON_SCREEN = 340; // ticks of price history
const SMALLEST = 9; // pixels for each trader
const MOST_IN_A_ROW = 50;
const LARGEST = 15; // pixels for each figure

export interface Places {
  price: HTMLCanvasElement;
  priceNow: HTMLElement;
  groups: { canvas: HTMLCanvasElement; bought: HTMLElement; sold: HTMLElement; panicking: HTMLElement }[];
}

export class CrowdShow {
  playing = false;
  private market: CrowdMarket | null = null;
  private trend: number;
  private prices: number[] = [];
  private doing: Uint8Array = new Uint8Array(0);
  private figures = drawFigures('#1746d1', '#e5402a');
  private crashLeft = 0;
  private onCrashOver = () => {};
  private inView = true;
  private request = 0;
  private last = 0;
  private owed = 0;
  private resize: ResizeObserver;
  private view: IntersectionObserver;

  constructor(
    private engine: Engine,
    private places: Places,
    trend: number,
  ) {
    this.trend = trend;
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(places.price);
    this.view = new IntersectionObserver((entries) => {
      this.inView = entries.at(-1)!.isIntersecting;
    });
    this.view.observe(places.price.closest('section')!);
    this.open(trend);
    this.request = requestAnimationFrame(this.frame);
  }

  /** A calm market with this many trend followers. */
  open(trend: number) {
    this.market?.delete();
    this.market = new this.engine.CrowdMarket(SHOWN, trend);
    this.trend = trend;
    this.prices = [];
    this.crashLeft = 0;
    this.owed = 0;
    for (let i = 0; i < WARMUP; i++) this.step();
    this.draw();
  }

  /** Always from the same moment, so only the crowd differs between crashes. */
  crash(trend: number, onOver: () => void) {
    this.open(trend);
    this.market!.crash();
    this.crashLeft = CRASH_TICKS;
    this.onCrashOver = onOver;
  }

  /** For people who asked for less motion: straight to one moment of the crash. */
  jumpIntoCrash(trend: number, ticks: number) {
    if (!this.market || trend !== this.trend) return; // closed or changed while we measured
    this.crash(trend, () => {});
    for (let i = 0; i < ticks; i++) this.step();
    this.draw();
  }

  close() {
    cancelAnimationFrame(this.request);
    this.resize.disconnect();
    this.view.disconnect();
    this.market?.delete();
    this.market = null;
  }

  private step() {
    this.market!.step();
    this.prices.push(this.market!.price());
    if (this.prices.length > ON_SCREEN) this.prices.shift();
    if (this.crashLeft > 0 && --this.crashLeft === 0) {
      this.playing = false;
      this.onCrashOver();
    }
  }

  private frame = (now: number) => {
    this.request = requestAnimationFrame(this.frame);
    const passed = Math.min(100, now - this.last); // a tab that was hidden does not rush to catch up
    this.last = now;
    if (!this.playing || !this.inView) return;
    this.owed += (passed / 1000) * TICKS_PER_SECOND;
    if (this.owed < 1) return;
    while (this.owed >= 1 && this.playing) {
      this.owed -= 1;
      this.step();
    }
    this.draw();
  };

  private draw() {
    if (!this.market) return;
    this.doing = this.market.doing().slice();
    this.drawPrice();
    let first = 0;
    headcounts(this.trend).forEach((count, i) => {
      this.drawGroup(i, this.doing.subarray(first, first + count));
      first += count;
    });
  }

  private drawPrice() {
    const { ctx, width, height } = prepare(this.places.price);
    const low = Math.min(8_000, ...this.prices);
    const high = Math.max(10_200, ...this.prices);
    ctx.beginPath();
    this.prices.forEach((price, i) => {
      ctx.lineTo((i / (ON_SCREEN - 1)) * width, 4 + ((high - price) / (high - low)) * (height - 8));
    });
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke();
    this.places.priceNow.textContent = (this.prices.at(-1)! / 100).toFixed(2);
  }

  private drawGroup(group: number, doing: Uint8Array) {
    const place = this.places.groups[group];
    const room = place.canvas.parentElement!.clientWidth;
    const inARow = Math.min(MOST_IN_A_ROW, Math.floor(room / SMALLEST));
    const cell = Math.floor(room / inARow);
    place.canvas.style.width = `${inARow * cell}px`;
    place.canvas.style.height = `${Math.ceil(doing.length / inARow) * cell}px`;
    const { ctx } = prepare(place.canvas);
    const size = this.figures.height;
    const drawn = Math.min(LARGEST, cell);
    const inset = (cell - drawn) / 2;
    let bought = 0;
    let sold = 0;
    let panicking = 0;

    doing.forEach((what, i) => {
      const x = (i % inARow) * cell;
      const y = Math.floor(i / inARow) * cell;
      const afraid = what >= PANICKING;
      const trade = what % PANICKING;
      if (trade === BOUGHT) bought++;
      if (trade === SOLD) sold++;
      if (afraid) {
        panicking++;
        ctx.fillStyle = INK;
        ctx.fillRect(x, y, cell, cell);
      }
      // Blue is hard to see on black, and someone panicking has stopped buying.
      if (trade === SOLD || (trade === BOUGHT && !afraid)) {
        ctx.drawImage(this.figures, trade === SOLD ? size : 0, 0, size, size, x + inset, y + inset, drawn, drawn);
      } else {
        ctx.fillStyle = afraid ? CONCRETE : INK;
        ctx.fillRect(x + cell / 2 - 1, y + cell / 2 - 1, 2, 2);
      }
    });

    place.bought.textContent = String(bought);
    place.sold.textContent = String(sold);
    place.panicking.textContent = String(panicking);
  }
}
