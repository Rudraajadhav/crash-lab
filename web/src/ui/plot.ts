// Draws one crash on a canvas: the price, and everything the rule did in yellow.

import type { Run } from '../bench/protocol';

export const INK = '#16181a';
export const CONCRETE = '#d9dddc';
export const YELLOW = '#ffc800';
export const TEXT = '"Archivo Variable", Arial, sans-serif';
export const MEASURED = '"Martian Mono Variable", Menlo, monospace';

export interface Plot {
  ctx: CanvasRenderingContext2D;
  x(tick: number): number;
  y(price: number): number;
  top: number;
  bottom: number;
}

/** Calls draw(from, to) for each stretch of ticks where `on` is 1. */
export function stretches(on: Uint8Array, first: number, draw: (from: number, to: number) => void) {
  let start = -1;
  for (let i = 0; i <= on.length; i++) {
    if (on[i] && start < 0) start = i;
    if (!on[i] && start >= 0) {
      draw(first + start, first + i);
      start = -1;
    }
  }
}

/** Halts are solid blocks. A short-selling ban is a striped strip along the bottom. */
export function drawRule({ ctx, x, top, bottom }: Plot, run: Run, upTo: number, strip: number) {
  ctx.fillStyle = YELLOW;
  stretches(run.halted, run.from, (from, to) => {
    if (from < upTo) ctx.fillRect(x(from), top, Math.max(2, x(Math.min(to, upTo)) - x(from)), bottom - top);
  });
  stretches(run.banned, run.from, (from, to) => {
    if (from >= upTo) return;
    const left = x(from);
    const right = x(Math.min(to, upTo));
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, bottom - strip, right - left, strip);
    ctx.clip();
    ctx.fillStyle = YELLOW;
    ctx.fillRect(left, bottom - strip, right - left, strip);
    ctx.strokeStyle = INK;
    ctx.lineWidth = strip * 0.35;
    // Stripes are fixed to the page, so they do not slide as the strip grows.
    for (let s = Math.floor(left / strip) * strip - strip; s < right + strip; s += strip * 1.4) {
      ctx.beginPath();
      ctx.moveTo(s, bottom + 1);
      ctx.lineTo(s + strip + 2, bottom - strip - 1);
      ctx.stroke();
    }
    ctx.restore();
  });
}

export function drawPrice({ ctx, x, y }: Plot, prices: Int32Array, first: number, from: number, upTo: number, width: number, color = INK) {
  ctx.beginPath();
  for (let tick = Math.max(first, Math.floor(from)); tick <= upTo && tick - first < prices.length; tick++) {
    ctx.lineTo(x(tick), y(prices[tick - first]));
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Sizes a canvas for sharp drawing and returns its context, in page pixels. */
export function prepare(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect();
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}
