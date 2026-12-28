// One small crash: the price without the rule (thin), with it (thick), and
// what the company is really worth (dashes). Every cell uses the same scale.

import type { TrialResult } from '../bench/protocol';
import { drawPrice, drawRule, INK, type Plot } from '../ui/plot';

export const FIRST_TICK = 440; // crashes start at tick 500
export const LAST_TICK = 1_240;

export interface Scale {
  high: number;
  low: number;
}

/** One height scale for all of them, so a deep crash looks deep. */
export function scaleFor(...groups: TrialResult[][]): Scale {
  let high = 0;
  let low = Infinity;
  for (const r of groups.flat()) {
    for (let t = FIRST_TICK; t <= LAST_TICK; t++) {
      high = Math.max(high, r.prices[t]);
      low = Math.min(low, r.prices[t]);
    }
  }
  const room = (high - low) * 0.06;
  return { high: high + room, low: low - room };
}

export function drawCell(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
  scale: Scale,
  without: TrialResult,
  withRule: TrialResult,
  upTo: number,
  weight: number,
) {
  const strip = Math.max(5, box.height * 0.07);
  const plot: Plot = {
    ctx,
    x: (tick) => box.x + ((tick - FIRST_TICK) / (LAST_TICK - FIRST_TICK)) * box.width,
    y: (price) => box.y + ((scale.high - price) / (scale.high - scale.low)) * (box.height - strip),
    top: box.y,
    bottom: box.y + box.height,
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();
  const end = Math.min(upTo, LAST_TICK);
  drawRule(plot, withRule, end, strip);
  ctx.setLineDash([weight, weight * 2.5]);
  drawPrice(plot, withRule.fair, 0, FIRST_TICK, end, 1);
  ctx.setLineDash([]);
  drawPrice(plot, without.prices, 0, FIRST_TICK, end, Math.max(1, weight * 0.4), INK);
  drawPrice(plot, withRule.prices, 0, FIRST_TICK, end, weight);
  ctx.restore();
}
