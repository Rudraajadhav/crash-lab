// Runs the show: takes ticks from the market, decides how fast time passes,
// and draws every layer.

import type { LastCrash } from '../bench/protocol';
import { describe, headline, isOver, tellStory, type CrashStory, type TickSummary } from '../market/crash';
import { MarketFeed } from '../market/feed';
import type { Frame } from '../market/protocol';
import { calmView, crashView, follow, type View } from './camera';
import { Crowd, type Stage } from './crowd';
import { drawBuyersWaiting, drawInstruments, drawLook, drawTape, type Scene } from './instruments';
import { createPainter, type CrowdPainter } from './painters';
import { Sound } from './sound';

export type Act = 'loading' | 'calm' | 'crash' | 'after' | 'failed';

export interface ShowState {
  act: Act;
  paused: boolean;
  slow: boolean;
  /** Going back from the end of the crash to its lowest point. */
  rewinding: boolean;
  /** Ticks since the crash began. */
  frame: number;
  /** Per cent since the crash began. Null until the price has moved. */
  moved: number | null;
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
const HOLD_SECONDS = 0.7; // look at where the price ended before going back
const REWIND_SECONDS = 1.5;
const SQUEEZED_AT = 0.25; // fully squeezed once the price has fallen 25%

export class Director {
  private feed: MarketFeed;
  private painter: CrowdPainter | null = null;
  private crowd: Crowd | null = null;
  private stage: Stage = { width: 0, height: 0, nowX: 0, zoom: 1 };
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
  private sound = new Sound();
  private sellers = 0;
  private buyers = 0;
  private usualBuyers = 0;
  private redraw = false; // the pointer moved while the market stands still
  private lowest: Frame | null = null; // the frame the picture stops on
  private afterLowest: Frame[] = []; // what the rewind plays backwards
  private rewindSpeed = 0; // ticks per second
  private endPrice = 0;
  private state: ShowState = { act: 'loading', paused: false, slow: false, rewinding: false, frame: 0, moved: null, verdict: '', summary: '' };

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

  /** Point at a place in the picture, or at nothing. */
  point(at: { x: number; y: number } | null) {
    if (!this.crowd) return;
    this.crowd.pointer = at && at.x >= this.stage.nowX ? at : null;
    this.redraw = true;
  }

  /** The keyboard's way to point: one row up or down. Says what is there. */
  pointByRows(rows: number): string {
    if (!this.crowd) return '';
    const { nowX, height, width, zoom } = this.stage;
    const y = (this.crowd.pointer?.y ?? height * 0.42) - rows * 16 * zoom;
    this.point({ x: (nowX + width) / 2, y: Math.max(8, Math.min(height - 8, y)) });
    return this.look()!.text;
  }

  setSound(on: boolean) {
    this.sound.turn(on);
  }

  private look() {
    const pointer = this.crowd?.pointer;
    if (!pointer) return null;
    const { price, y, people, selling } = this.crowd!.rowAt(pointer.y, this.view, this.stage);
    const near = `near ${(price / 100).toFixed(1)}`;
    const who = `${people.toLocaleString('en-GB')} ${selling ? 'seller' : 'buyer'}${people === 1 ? ' waits' : 's wait'}`;
    return { x: pointer.x, y, text: people === 0 ? `Nobody waits ${near}` : `${who} ${near}` };
  }

  resize() {
    const { width, height } = this.host.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.compact = width < 720;
    this.stage = { width, height, nowX: Math.round(width * (this.compact ? (this.story ? 0.54 : 0.24) : 0.45)), zoom: this.compact ? 1 : 1.25 };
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
    this.sound.close();
  }

  // ------------------------------------------------------------- The clock

  private open(crashTick: number | null, warmup: number) {
    cancelAnimationFrame(this.request);
    this.ticks = [];
    this.story = null;
    this.lowest = null;
    this.afterLowest = [];
    this.owed = 0;
    this.ticksShown = CALM_TICKS_SHOWN;
    this.figures = 0;
    this.options.onSqueeze(0);
    this.change({ act: 'loading', slow: false, rewinding: false, frame: 0, moved: null, verdict: '', summary: '' });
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
      this.draw();
      // Drawing asks for the fonts. A paused market must draw again once they come.
      void document.fonts.ready.then(() => (this.redraw = true));
      return;
    }
    if (this.state.paused || this.state.act === 'after') {
      if (!this.redraw) return;
      this.crowd!.move(0, 1, this.view, this.stage);
      return this.draw();
    }
    if (this.options.stillness && this.state.act === 'crash') return this.skipToTheEnd();
    if (this.state.rewinding) return this.rewind(dt);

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
    if (this.story && isOver(this.story, this.lastTick)) {
      this.endPrice = this.prices[this.prices.length - 1];
      this.rewindSpeed = this.afterLowest.length / REWIND_SECONDS;
      this.owed = -HOLD_SECONDS * this.rewindSpeed;
      this.change({ rewinding: true });
    }
  }

  /** Play the ticks backwards to the lowest point, so the price never jumps. */
  private rewind(dt: number) {
    this.owed += dt * this.rewindSpeed;
    while (this.owed >= 1 && this.afterLowest.length > 0) {
      this.owed -= 1;
      this.afterLowest.pop();
      const frame = this.afterLowest.at(-1) ?? this.lowest!;
      this.prices.pop();
      this.lastTick = frame.tick;
      this.countSides(frame);
      this.crowd!.update(frame, this.view, this.stage);
      this.showProgress(frame);
    }
    this.glide(dt);
    this.draw();
    if (this.afterLowest.length === 0) this.finish();
  }

  /** Reduced motion: no slow motion, just the finished picture. */
  private skipToTheEnd() {
    for (let frame = this.feed.take(); frame; frame = this.feed.take()) {
      this.advance(frame);
      if (this.story && isOver(this.story, this.lastTick)) {
        this.endPrice = this.prices[this.prices.length - 1];
        this.glide(100);
        this.crowd!.settle(this.view, this.stage);
        this.draw();
        return this.finish();
      }
    }
  }

  /** Stop on the lowest point: that is where the hole is. */
  private finish() {
    const story = this.story!;
    if (this.lowest) {
      this.prices.length -= this.lastTick - story.lowTick;
      this.lastTick = story.lowTick;
      this.price = story.lowPrice;
      this.countSides(this.lowest);
      this.crowd!.update(this.lowest, this.view, this.stage);
      this.crowd!.settle(this.view, this.stage);
      this.draw();
    }
    this.change({ act: 'after', slow: false, rewinding: false, frame: story.lowTick - story.startTick, verdict: headline(story), summary: describe(story, this.endPrice) });
    this.redraw = true; // now that everyone stands still, the number can step aside
  }

  private countSides({ sellers, waiting }: Frame) {
    this.sellers = sellers;
    this.buyers = waiting.length - sellers;
    if (!this.story) this.usualBuyers = this.buyers;
  }

  private advance(frame: Frame) {
    const { waiting: _w, prices: _p, fear: _f, sellers: _s, ...summary } = frame;
    this.ticks.push(summary);
    this.prices.push(frame.price);
    this.lastTick = frame.tick;
    if (this.crashTick !== null && frame.tick >= this.crashTick) {
      this.story = tellStory(this.ticks, this.crashTick, this.options.traders);
      if (this.story?.lowTick === frame.tick) {
        this.lowest = frame;
        this.afterLowest = [];
      } else if (this.lowest) {
        this.afterLowest.push(frame);
      }
      const slow = !this.options.stillness && frame.tick < (this.story?.lowTick ?? 0) + 14;
      if (slow !== this.state.slow) this.change({ slow });
      this.showProgress(frame);
      if (frame.tick === this.crashTick && !this.options.stillness) this.crowd!.strike(frame.price);
    } else if (this.ticks.length > 600) {
      this.ticks.splice(0, 300);
      this.prices.splice(0, 300);
    }
    this.countSides(frame);
    this.crowd!.update(frame, this.view, this.stage);
    const pace = this.state.slow ? CRASH_TICKS_PER_SECOND : CALM_TICKS_PER_SECOND;
    this.sound.tick(this.crowd!.leaving / this.crowd!.size, frame.panicking / this.options.traders, 1 / pace);
  }

  /** The frame counter, and how far the price has moved. */
  private showProgress({ tick, price }: Frame) {
    const percent = this.story ? Math.round((price / this.story.startPrice - 1) * 100) : 0;
    this.change({ frame: tick - this.crashTick!, moved: percent === 0 && this.state.moved === null ? null : percent });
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
    if (!this.state.rewinding) this.ticksShown = follow(this.ticksShown, Math.max(CALM_TICKS_SHOWN, since * 2), 0.5, dt);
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
      sellers: this.sellers,
      buyers: this.buyers,
      usualBuyers: this.usualBuyers,
    };
    this.redraw = false;
    drawInstruments(this.under.getContext('2d')!, scene);
    this.painter.paint(this.crowd);
    const over = this.over.getContext('2d')!;
    drawTape(over, scene);
    if (this.story) drawBuyersWaiting(over, scene, this.state.act === 'after' ? this.crowd : null);
    const look = this.look();
    if (look) drawLook(over, scene, look);
  }

  private change(part: Partial<ShowState>) {
    this.state = { ...this.state, ...part };
    this.options.onChange(this.state);
  }
}

