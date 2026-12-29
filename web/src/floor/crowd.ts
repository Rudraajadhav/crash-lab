// Where every figure stands. Knows nothing about how they are drawn.
//
// Each row is a small range of prices. People queue rightwards from the "now"
// line, first in the queue at the front, so a thick crowd is a deep market and
// an empty stretch is a hole.

import type { Frame } from '../market/protocol';
import { follow, heightOf, rowStep, type View } from './camera';

export const HIDDEN = 0;
export const BUYER = 1;
export const SELLER = 2;
export const RUNNING = 3; // a frightened buyer leaving

// A figure is about 7 by 10 pixels. The rest is air, so people do not overlap.
const ROW_PIXELS = 16;
const SPACING = 12;
const RUN_SECONDS = 0.9;
const REACH = 90; // people this close to the pointer grow, in pixels
const SHOCK_SPEED = 1300; // pixels a second
const SHOCK_WIDTH = 240;

export interface Stage {
  width: number;
  height: number;
  /** Where the crowd begins: the present moment. */
  nowX: number;
  /** 1 = figures at their natural size and spacing. */
  zoom: number;
}

export class Crowd {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly alpha: Float32Array;
  readonly kind: Uint8Array;
  /** Size of a figure, 1 = drawn at its natural size. */
  scale = 1;
  /** Extra size for people near the pointer. */
  readonly grow: Float32Array;
  pointer: { x: number; y: number } | null = null;
  /** How many people left the queue in the last tick. */
  leaving = 0;

  private price: Float32Array; // current height, as a price
  private toX: Float32Array;
  private toPrice: Float32Array;
  private runFor: Float32Array;
  private seen: Uint8Array;
  private wasAfraid: Uint8Array;
  private rowCounts = new Map<number, number>();
  private offsetX: Float32Array;
  private offsetY: Float32Array;
  private frame: Frame | null = null;
  private step = 0;
  private lowestSeller = Infinity; // its row
  private shock: { age: number; price: number } | null = null;

  constructor(readonly size: number) {
    this.x = new Float32Array(size);
    this.y = new Float32Array(size);
    this.alpha = new Float32Array(size);
    this.kind = new Uint8Array(size);
    this.grow = new Float32Array(size).fill(1);
    this.price = new Float32Array(size);
    this.toX = new Float32Array(size);
    this.toPrice = new Float32Array(size);
    this.runFor = new Float32Array(size);
    this.seen = new Uint8Array(size);
    this.wasAfraid = new Uint8Array(size);
    // People do not stand in a perfect grid. Each has a small fixed offset.
    this.offsetX = Float32Array.from({ length: size }, (_, i) => ((i * 7919) % 101) / 101 - 0.5);
    this.offsetY = Float32Array.from({ length: size }, (_, i) => ((i * 6101) % 103) / 103 - 0.5);
  }

  /** A new tick: give everyone who is waiting a place, and let the rest go. */
  update(frame: Frame, view: View, stage: Stage) {
    this.frame = frame;
    this.step = rowStep(view, stage.height, ROW_PIXELS * stage.zoom);
    this.place(stage);
    this.leaving = 0;

    for (let i = 0; i < this.size; i++) {
      if (this.seen[i] || this.kind[i] === HIDDEN || this.kind[i] === RUNNING) continue;
      this.leaving++;
      const afraid = i < frame.fear.length && frame.fear[i] && !this.wasAfraid[i];
      if (this.kind[i] === BUYER && afraid) {
        this.kind[i] = RUNNING;
        this.runFor[i] = RUN_SECONDS;
      } else {
        this.kind[i] = HIDDEN;
      }
    }
    this.wasAfraid.set(frame.fear);
  }

  private place(stage: Stage) {
    const { frame, step } = this;
    if (!frame) return;
    this.seen.fill(0);
    this.rowCounts.clear();
    this.lowestSeller = Infinity;
    for (let n = 0; n < frame.waiting.length; n++) {
      const figure = frame.waiting[n];
      const selling = n < frame.sellers;
      // Round sellers up and buyers down, so the two never share a row.
      const row = selling ? Math.ceil(frame.prices[n] / step) : Math.floor(frame.prices[n] / step);
      if (selling) this.lowestSeller = Math.min(this.lowestSeller, row);
      const inRow = this.rowCounts.get(row) ?? 0;
      this.rowCounts.set(row, inRow + 1);

      const kind = selling ? SELLER : BUYER;
      const toX = stage.nowX + 15 + (inRow + this.offsetX[figure] * 0.3 + (row % 2 ? 0.5 : 0)) * SPACING * stage.zoom;
      this.seen[figure] = 1;
      this.toX[figure] = toX;
      this.toPrice[figure] = row * step;
      if (this.kind[figure] !== kind) {
        // New here, or changed sides: walk in from just behind their place.
        this.kind[figure] = kind;
        this.alpha[figure] = 0;
        this.x[figure] = toX + 26;
        this.price[figure] = row * step;
      }
    }
  }

  /** Every screen refresh: move everyone a little towards their place. */
  move(dt: number, pace: number, view: View, stage: Stage) {
    const step = rowStep(view, stage.height, ROW_PIXELS * stage.zoom);
    if (step !== this.step) {
      this.step = step; // the camera pulled back, so rows cover more prices
      this.place(stage);
    }
    const rowPixels = (step / (view.top - view.bottom)) * stage.height;
    this.scale = Math.min(1.35 * stage.zoom, rowPixels / ROW_PIXELS);
    if (this.shock && (this.shock.age += dt) > 1.2) this.shock = null;
    const shockY = this.shock ? heightOf(this.shock.price, view, stage.height) : 0;

    for (let i = 0; i < this.size; i++) {
      const kind = this.kind[i];
      if (kind === RUNNING) {
        this.runFor[i] -= dt * pace;
        // Speeds vary by person, but not randomly from one refresh to the next.
        this.x[i] += (260 + ((i * 97) % 340)) * dt * pace;
        this.price[i] -= ((view.top - view.bottom) * (0.05 + ((i * 53) % 100) / 500)) * dt * pace;
        this.alpha[i] = Math.max(0, Math.min(1, this.runFor[i] / (RUN_SECONDS * 0.6)));
        if (this.runFor[i] <= 0) this.kind[i] = HIDDEN;
      } else if (kind === HIDDEN) {
        if (this.alpha[i] === 0) continue;
        this.alpha[i] = Math.max(0, this.alpha[i] - (dt * pace) / 0.15);
      } else {
        this.x[i] = follow(this.x[i], this.toX[i], 0.12, dt * pace);
        this.price[i] = follow(this.price[i], this.toPrice[i], 0.12, dt * pace);
        this.alpha[i] = Math.min(1, this.alpha[i] + (dt * pace) / 0.15);
      }
      this.y[i] = heightOf(this.price[i], view, stage.height) + this.offsetY[i] * rowPixels * 0.3;
      if (this.shock) this.y[i] += this.recoil(i, this.shock.age, shockY, stage);
      this.grow[i] = this.pointer ? 1 + 0.9 * Math.max(0, 1 - Math.hypot(this.x[i] - this.pointer.x, this.y[i] - this.pointer.y) / REACH) : 1;
    }
  }

  /** The big sale lands: a wave runs out from the price through everyone. */
  strike(price: number) {
    this.shock = { age: 0, price };
  }

  private recoil(i: number, age: number, shockY: number, stage: Stage): number {
    const distance = Math.hypot(this.x[i] - stage.nowX, this.y[i] - shockY);
    const behind = age * SHOCK_SPEED - distance; // how far the wave has passed
    if (behind < 0 || behind > SHOCK_WIDTH) return 0;
    const push = 30 * stage.zoom * Math.sin((behind / SHOCK_WIDTH) * Math.PI) * Math.exp(-distance / 900);
    return this.y[i] < shockY ? -push : push;
  }

  /** Who waits at this height, counting those beyond the edge of the screen. */
  rowAt(y: number, view: View, stage: Stage) {
    const row = Math.round((view.top - (y / stage.height) * (view.top - view.bottom)) / this.step);
    return {
      price: row * this.step,
      y: heightOf(row * this.step, view, stage.height),
      people: this.rowCounts.get(row) ?? 0,
      selling: row >= this.lowestSeller,
    };
  }

  /** How far right the buyers between these two heights reach. */
  buyersReach(top: number, bottom: number): number {
    let reach = 0;
    for (let i = 0; i < this.size; i++) {
      if (this.kind[i] === BUYER && this.y[i] > top - 10 && this.y[i] < bottom + 10) reach = Math.max(reach, this.x[i] + 12);
    }
    return reach;
  }

  /** Skip the walking: put everyone exactly where they belong. */
  settle(view: View, stage: Stage) {
    for (let i = 0; i < this.size; i++) {
      if (this.kind[i] === RUNNING) this.kind[i] = HIDDEN;
      this.alpha[i] = this.kind[i] === HIDDEN ? 0 : 1;
    }
    this.move(100, 1, view, stage);
  }
}
