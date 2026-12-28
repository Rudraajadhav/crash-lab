// Runs the show: takes ticks from the market, decides how fast time passes,
// and draws every layer.

import type { LastCrash } from '../bench/protocol';
import { describe, headline, isOver, tellStory, type CrashStory, type TickSummary } from '../market/crash';
import { MarketFeed } from '../market/feed';
import type { Frame } from '../market/protocol';
import { calmView, crashView, follow, type View } from './camera';
import { Crowd, type Stage } from './crowd';
import { drawInstruments, drawTape, type Scene } from './instruments';
import { createPainter, type CrowdPainter } from './painters';

export type Act = 'loading' | 'calm' | 'crash' | 'after' | 'failed';

export interface ShowState {
  act: Act;
  paused: boolean;
  slow: boolean;
  /** Ticks since the crash began. */
  frame: number;
  verdict: string;
  summary: string;
}

export interface Options {
  seed: number;
  traders: number;
  stillness: boolean; // the visitor prefers reduced motion
  plainCanvas: boolean;
  onChange: (state: ShowState) => void;
  /** 0 = calm, 1 = as squeezed as the headline gets. */
  onSqueeze: (amount: number) => void;
}

const CALM_TICKS_PER_SECOND = 24;
const CRASH_TICKS_PER_SECOND = 12;
const WARMUP = 240;
const CALM_TICKS_SHOWN = 170;
const REPLAY_LEAD = 30;
const SQUEEZED_AT = 0.25; // fully squeezed once the price has fallen 25%

export class Director {
  private feed: MarketFeed;
  private painter: CrowdPainter | null = null;
  private crowd: Crowd | null = null;
  private stage: Stage = { width: 0, height: 0, nowX: 0 };
  private compact = false;
  private view: View = calmView(10_000);
  private ticks: TickSummary[] = [];
  private prices: number[] = [];
  private lastTick = 0;
  private price = 10_000;
  private ticksShown = CALM_TICKS_SHOWN;
  private crashTick: number | null = null;
  private story: CrashStory | null = null;
  private owed = 0; // ticks we should have shown by now
  private lastTime = 0;
  private request = 0;
  private closed = false;
  private seed: number;
  private figures = 0;
  private lowest: Frame | null = null; // the frame the picture stops on
  private state: ShowState = { act: 'loading', paused: false, slow: false, frame: 0, verdict: '', summary: '' };

  constructor(
    private host: HTMLElement, // the crowd's canvas goes in here
    private under: HTMLCanvasElement,
    private over: HTMLCanvasElement,
    private options: Options,
  ) {
    this.seed = options.seed;
    this.feed = new MarketFeed(
      ({ figures, pastPrices }) => {
        this.figures = figures;
        this.prices = pastPrices;
        this.lastTick = pastPrices.length - 1;
        this.price = pastPrices[pastPrices.length - 1];
        this.view = calmView(this.price);
        this.begin();
      },
      (message) => {
        console.error(message);
        this.change({ act: 'failed' });
      },
    );
    this.open(null, WARMUP);
    void createPainter(options.plainCanvas).then((painter) => {
      if (this.closed) return painter.destroy();
      this.painter = painter;
      host.replaceChildren(painter.canvas);
      this.resize();
      this.begin();
    });
  }

  // ------------------------------------------------ What the visitor can do

  crash() {
    if (this.state.act !== 'calm') return;
    this.crashTick = this.lastTick + this.feed.crash() + 1;
    this.change({ act: 'crash', paused: false, slow: !this.options.stillness, frame: 0 });
  }

  /** Same seed, same crash tick: the engine plays out exactly the same crash. */
  watchAgain() {
    if (this.crashTick === null) return;
    this.open(this.crashTick, Math.max(1, this.crashTick - REPLAY_LEAD));
  }

  /** Only call once a crash has happened. */
  lastCrash(): LastCrash {
    return { seed: this.seed, traders: this.options.traders, crashTick: this.crashTick! };
  }

  newMarket() {
    this.seed += 1;
    this.crashTick = null;
    this.open(null, WARMUP);
  }

  togglePause() {
    this.change({ paused: !this.state.paused });
  }

  resize() {
    const { width, height } = this.host.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.compact = width < 720;
    this.stage = { width, height, nowX: Math.round(width * (this.compact ? (this.story ? 0.54 : 0.24) : 0.45)) };
    this.painter?.resize(this.stage, ratio);
    for (const canvas of [this.under, this.over]) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    this.crowd?.settle(this.view, this.stage);
    this.draw();
  }

  close() {
    this.closed = true;
    cancelAnimationFrame(this.request);
    this.feed.close();
    this.painter?.destroy();
  }

  // ------------------------------------------------------------- The clock

  private open(crashTick: number | null, warmup: number) {
    cancelAnimationFrame(this.request);
    this.ticks = [];
    this.story = null;
    this.lowest = null;
    this.owed = 0;
    this.ticksShown = CALM_TICKS_SHOWN;
    this.figures = 0;
    this.options.onSqueeze(0);
    this.change({ act: 'loading', slow: false, frame: 0, verdict: '', summary: '' });
    this.feed.open({ seed: this.seed, traders: this.options.traders, warmup, crashTick });
  }

  private begin() {
    if (!this.painter || this.figures === 0) return; // still waiting for the other half
    if (this.crowd?.size !== this.figures) this.crowd = new Crowd(this.figures);
    const replaying = this.crashTick !== null;
    this.change({
      act: replaying ? 'crash' : 'calm',
      slow: replaying && !this.options.stillness,
      paused: this.options.stillness && !replaying,
    });
    this.lastTime = 0;
    this.request = requestAnimationFrame((time) => this.refresh(time));
  }

  private refresh(time: number) {
    this.request = requestAnimationFrame((next) => this.refresh(next));
    // After a hidden tab or a slow moment, carry on rather than race to catch up.
    const dt = this.lastTime ? Math.min(0.1, (time - this.lastTime) / 1000) : 0;
    this.lastTime = time;

    if (this.ticks.length === 0) {
      const first = this.feed.take(); // show a full market at once, even if paused
      if (!first) return;
      this.advance(first);
      this.crowd!.settle(this.view, this.stage);
      return this.draw();
    }
    if (this.state.paused || this.state.act === 'after') return;
    if (this.options.stillness && this.state.act === 'crash') return this.skipToTheEnd();

    this.owed += dt * (this.state.slow ? CRASH_TICKS_PER_SECOND : CALM_TICKS_PER_SECOND);
    while (this.owed >= 1) {
      const frame = this.feed.take();
      if (!frame) {
        this.owed = 1; // the worker is behind: wait for it
        break;
      }
      this.owed -= 1;
      this.advance(frame);
    }
    this.glide(dt);
    this.draw();
    if (this.story && isOver(this.story, this.lastTick)) this.finish();
  }

  /** Reduced motion: no slow motion, just the finished picture. */
  private skipToTheEnd() {
    for (let frame = this.feed.take(); frame; frame = this.feed.take()) {
      this.advance(frame);
      if (this.story && isOver(this.story, this.lastTick)) {
        this.glide(100);
        this.crowd!.settle(this.view, this.stage);
        this.draw();
        return this.finish();
      }
    }
  }

  /** Go back to the lowest point and stop there: that is where the hole is. */
  private finish() {
    const story = this.story!;
    if (this.lowest) {
      this.prices.length -= this.lastTick - story.lowTick;
      this.lastTick = story.lowTick;
      this.price = story.lowPrice;
      this.crowd!.update(this.lowest, this.view, this.stage);
      this.crowd!.settle(this.view, this.stage);
      this.draw();
    }
    this.change({ act: 'after', slow: false, frame: story.lowTick - story.startTick, verdict: headline(story), summary: describe(story) });
  }

  private advance(frame: Frame) {
    const { waiting: _w, prices: _p, fear: _f, sellers: _s, ...summary } = frame;
    this.ticks.push(summary);
    this.prices.push(frame.price);
    this.lastTick = frame.tick;
    if (this.crashTick !== null && frame.tick >= this.crashTick) {
      this.story = tellStory(this.ticks, this.crashTick, this.options.traders);
      if (this.story?.lowTick === frame.tick) this.lowest = frame;
      const slow = !this.options.stillness && frame.tick < (this.story?.lowTick ?? 0) + 14;
      const since = frame.tick - this.crashTick;
      if (slow !== this.state.slow || since !== this.state.frame) this.change({ slow, frame: since });
    } else if (this.ticks.length > 600) {
      this.ticks.splice(0, 300);
      this.prices.splice(0, 300);
    }
    this.crowd!.update(frame, this.view, this.stage);
  }

  /** Move the camera, the price and the headline smoothly. */
  private glide(dt: number) {
    const now = this.prices[this.prices.length - 1];
    this.price = follow(this.price, now, 0.08, dt);
    const { story } = this;
    const target = story ? crashView(story.startPrice, story.lowPrice) : calmView(this.price);
    const seconds = story ? 0.5 : 2.5;
    this.view = {
      top: follow(this.view.top, target.top, seconds, dt),
      bottom: follow(this.view.bottom, target.bottom, seconds, dt),
    };
    // The crash itself fills the right half of the trail, clear of the words.
    const since = story ? this.lastTick - story.startTick : 0;
    this.ticksShown = follow(this.ticksShown, Math.max(CALM_TICKS_SHOWN, since * 2), 0.5, dt);
    if (story && !this.options.stillness) {
      this.options.onSqueeze(Math.min(1, (story.startPrice - this.price) / story.startPrice / SQUEEZED_AT));
    }
    if (this.compact) {
      // On a phone, make room for the trail and its labels during a crash.
      this.stage.nowX = follow(this.stage.nowX, this.stage.width * (story ? 0.54 : 0.24), 0.4, dt);
    }
    this.crowd!.move(dt, this.state.slow ? 0.5 : 1, this.view, this.stage);
  }

  private draw() {
    if (!this.painter || !this.crowd || this.stage.width === 0) return;
    const scene: Scene = {
      stage: this.stage,
      view: this.view,
      trail: { prices: this.prices, lastTick: this.lastTick, ticksShown: this.ticksShown },
      price: this.price,
      story: this.story,
      compact: this.compact,
      showSides: this.story === null,
    };
    drawInstruments(this.under.getContext('2d')!, scene);
    this.painter.paint(this.crowd);
    drawTape(this.over.getContext('2d')!, scene);
  }

  private change(part: Partial<ShowState>) {
    this.state = { ...this.state, ...part };
    this.options.onChange(this.state);
  }
}

