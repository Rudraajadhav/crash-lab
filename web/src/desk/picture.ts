// The desk's picture: the whole crash on the left, and on the right the crowd
// as it stood at the lowest point. Both share one height scale, so a level
// line joins the low to the hole in the crowd.

import type { Rehearsal } from '../bench/protocol';
import { crashView, follow, heightOf, type View } from '../floor/camera';
import { Crowd, type Stage } from '../floor/crowd';
import { drawTape, drawTarget } from '../floor/instruments';
import { createPainter, type CrowdPainter } from '../floor/painters';
import { CONCRETE, drawPrice, drawRule, INK, MEASURED, type Plot, prepare, stretches, TEXT } from '../ui/plot';

const SETTLE_SECONDS = 1.6;

export class Picture {
  private painter: CrowdPainter | null = null;
  private crowd: Crowd | null = null;
  private stage: Stage = { width: 0, height: 0, nowX: 0, zoom: 1 };
  private compact = false;
  private view: View | null = null;
  private lastTick = 0; // the right-hand end of the timeline, eased
  private low = 0; // eased, so the tag glides
  private without: Rehearsal | null = null;
  private current: Rehearsal | null = null;
  private request = 0;
  private lastTime = 0;
  private moving = 0; // seconds of movement left
  private closed = false;

  constructor(
    private host: HTMLElement,
    private under: HTMLCanvasElement,
    private over: HTMLCanvasElement,
    private options: { stillness: boolean; plainCanvas: boolean },
  ) {
    void createPainter(options.plainCanvas).then((painter) => {
      if (this.closed) return painter.destroy();
      this.painter = painter;
      host.replaceChildren(painter.canvas);
      this.resize();
    });
    void document.fonts.ready.then(() => this.draw());
  }

  /** `current` is the crash with the visitor's rule, or null for no rule. */
  show(without: Rehearsal, current: Rehearsal | null) {
    this.without = without;
    this.current = current;
    const now = current ?? without;
    const target = this.target();
    const first = this.view === null;
    if (first) {
      this.view = target.view;
      this.lastTick = target.lastTick;
      this.low = now.low.price;
    }
    if (this.crowd?.size !== now.figures) this.crowd = new Crowd(now.figures);
    if (this.stage.width > 0) this.crowd.update(now.low, this.view!, this.stage);
    if (first || this.options.stillness) return this.jump();
    this.moving = SETTLE_SECONDS;
    if (this.request === 0) {
      this.lastTime = 0;
      this.request = requestAnimationFrame((time) => this.refresh(time));
    }
  }

  resize() {
    const { width, height } = this.host.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    this.compact = width < 720;
    this.stage = { width, height, nowX: Math.round(width * 0.62), zoom: 1 };
    this.painter?.resize(this.stage, Math.min(2, window.devicePixelRatio || 1));
    if (this.without) {
      const now = this.current ?? this.without;
      this.crowd?.update(now.low, this.view!, this.stage);
      this.jump();
    }
  }

  close() {
    this.closed = true;
    cancelAnimationFrame(this.request);
    this.painter?.destroy();
  }

  private target() {
    const without = this.without!;
    const now = this.current ?? without;
    const end = (r: Rehearsal) => r.from + r.prices.length;
    return {
      view: crashView(without.startPrice, Math.min(without.low.price, now.low.price)),
      lastTick: Math.max(end(without), end(now)),
      low: now.low.price,
    };
  }

  private jump() {
    const target = this.target();
    this.view = target.view;
    this.lastTick = target.lastTick;
    this.low = target.low;
    this.crowd?.settle(this.view, this.stage);
    this.draw();
  }

  private refresh(time: number) {
    const dt = this.lastTime ? Math.min(0.1, (time - this.lastTime) / 1000) : 0;
    this.lastTime = time;
    this.moving -= dt;
    if (this.moving <= 0) {
      this.request = 0; // nothing moves any more, so stop using power
      return this.jump();
    }
    this.request = requestAnimationFrame((next) => this.refresh(next));
    const target = this.target();
    this.view = {
      top: follow(this.view!.top, target.view.top, 0.18, dt),
      bottom: follow(this.view!.bottom, target.view.bottom, 0.18, dt),
    };
    this.lastTick = follow(this.lastTick, target.lastTick, 0.18, dt);
    this.low = follow(this.low, target.low, 0.12, dt);
    this.crowd!.move(dt, 1, this.view, this.stage);
    this.draw();
  }

  private draw() {
    const { without, view, stage, compact } = this;
    if (!without || !view || stage.width === 0) return;
    const { ctx } = prepare(this.under);
    const left = compact ? 12 : 40;
    const right = stage.nowX - (compact ? 14 : 34);
    const now = this.current ?? without;
    const plot: Plot = {
      ctx,
      x: (tick) => left + ((tick - without.from) / (this.lastTick - without.from)) * (right - left),
      y: (price) => heightOf(price, view, stage.height),
      top: 0,
      bottom: stage.height,
    };
    const all = Infinity;
    if (this.current) {
      drawRule(plot, now, all, compact ? 12 : 20);
      drawPrice(plot, without.prices, without.from, 0, all, compact ? 1.5 : 2);
    }
    drawPrice(plot, now.prices, now.from, 0, all, compact ? 3 : 4);

    // The level line from the lowest point to the crowd that stood there.
    const lowX = plot.x(now.low.tick);
    const lowY = plot.y(this.low);
    ctx.fillStyle = INK;
    ctx.fillRect(lowX, lowY - 1, stage.nowX - lowX, 2);
    // Not when the tag is already there: it points at the same moment.
    const radius = compact ? 6 : 9;
    if (this.tag(ctx, lowY) > lowX + radius + 2) drawTarget(ctx, lowX, lowY, radius);
    this.labels(plot, without, now);

    if (this.painter && this.crowd) this.painter.paint(this.crowd);
    drawTape(prepare(this.over).ctx, { stage, view, compact });
  }

  /** Returns where the tag begins. */
  private tag(ctx: CanvasRenderingContext2D, y: number): number {
    const size = this.compact ? 11 : 15;
    ctx.font = `600 ${size}px ${MEASURED}`;
    const text = (this.low / 100).toFixed(2);
    const width = ctx.measureText(text).width + 14;
    const height = size + 12;
    const left = this.stage.nowX - width;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(left, y - height / 2);
    ctx.lineTo(this.stage.nowX - 2, y - height / 2);
    ctx.lineTo(this.stage.nowX + 7, y);
    ctx.lineTo(this.stage.nowX - 2, y + height / 2);
    ctx.lineTo(left, y + height / 2);
    ctx.fill();
    ctx.fillStyle = CONCRETE;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + 7, y + 1);
    return left;
  }

  private labels(plot: Plot, without: Rehearsal, now: Rehearsal) {
    const { ctx } = plot;
    const { compact, stage } = this;
    ctx.fillStyle = INK;
    ctx.font = `600 ${compact ? 12 : 16}px ${TEXT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    if (!this.current) return;
    // Mark the old low, so the difference in height can be seen.
    const x = plot.x(without.low.tick);
    const y = plot.y(without.low.price);
    if (Math.abs(y - plot.y(now.low.price)) > 16) {
      ctx.fillRect(x - 12, y - 1, 24, 2);
      const text = 'Without your rule';
      const width = ctx.measureText(text).width;
      const beside = x - 20 - width;
      ctx.fillText(text, beside >= 6 ? beside : x + 20, y);
    }
    stretches(now.halted, now.from, (from, to) => {
      const width = plot.x(to) - plot.x(from);
      const text = 'Halt';
      if (width > ctx.measureText(text).width + 8) ctx.fillText(text, plot.x(from) + 5, compact ? 14 : 22);
    });
    let named = false;
    stretches(now.banned, now.from, (from) => {
      if (!named) ctx.fillText('Short selling banned', plot.x(from) + 2, stage.height - (compact ? 22 : 34));
      named = true;
    });
  }
}
