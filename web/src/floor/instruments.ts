// Everything measured: the price's trail, the tape and the three targets.

import type { CrashStory } from '../market/crash';
import { heightOf, roundStep, type View } from './camera';
import type { Stage } from './crowd';

const INK = '#16181a';
const CONCRETE = '#d9dddc';
const TEXT = '"Archivo Variable", Arial, sans-serif';
const MEASURED = '"Martian Mono Variable", Menlo, monospace';

export interface Trail {
  /** Price at every tick, oldest first. The last one is now. */
  prices: number[];
  lastTick: number;
  /** How many ticks fit between the left edge and now. */
  ticksShown: number;
}

export interface Scene {
  stage: Stage;
  view: View;
  trail: Trail;
  price: number; // smoothed, so the gap glides rather than jumps
  story: CrashStory | null;
  compact: boolean;
  showSides: boolean;
}

export const tapeWidth = (compact: boolean) => (compact ? 44 : 64);

export function drawInstruments(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage } = scene;
  ctx.clearRect(0, 0, stage.width, stage.height);
  drawTrail(ctx, scene);
  if (scene.showSides) drawSides(ctx, scene);
  if (scene.story) drawMoments(ctx, scene, scene.story);
  drawPriceTag(ctx, scene);
}

/** Drawn on its own layer above the crowd, so the crowd passes behind it. */
export function drawTape(ctx: CanvasRenderingContext2D, scene: Pick<Scene, 'stage' | 'view' | 'compact'>) {
  const { stage, view, compact } = scene;
  const width = tapeWidth(compact);
  const left = stage.width - width;
  ctx.clearRect(0, 0, stage.width, stage.height);
  ctx.fillStyle = CONCRETE;
  ctx.fillRect(left, 0, width, stage.height);
  ctx.fillStyle = INK;
  ctx.fillRect(left, 0, 2, stage.height);

  const major = roundStep(view, stage.height, 64);
  const minor = major / 10;
  ctx.font = `500 ${compact ? 9 : 11}px ${MEASURED}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let n = Math.ceil(view.bottom / minor); n * minor <= view.top; n++) {
    const y = heightOf(n * minor, view, stage.height);
    const isMajor = n % 10 === 0;
    ctx.fillRect(left, y - 0.5, isMajor ? 14 : n % 5 === 0 ? 10 : 6, isMajor ? 2 : 1);
    if (isMajor) ctx.fillText(((n * minor) / 100).toFixed(0), stage.width - 8, y + 0.5);
  }
}

const tickX = (tick: number, { stage, trail }: Scene) =>
  stage.nowX - ((trail.lastTick - tick) / trail.ticksShown) * stage.nowX;

function drawTrail(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage, view, trail, price } = scene;
  const first = Math.max(0, Math.floor(trail.prices.length - trail.ticksShown - 2));
  ctx.beginPath();
  for (let i = first; i < trail.prices.length - 1; i++) {
    const tick = trail.lastTick - (trail.prices.length - 1 - i);
    ctx.lineTo(tickX(tick, scene), heightOf(trail.prices[i], view, stage.height));
  }
  ctx.lineTo(stage.nowX, heightOf(price, view, stage.height));
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawPriceTag(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage, view, price, compact } = scene;
  const y = heightOf(price, view, stage.height);
  const size = compact ? 11 : 15;
  ctx.font = `600 ${size}px ${MEASURED}`;
  const text = (price / 100).toFixed(2);
  const width = ctx.measureText(text).width + 14;
  const height = size + 12;
  const left = stage.nowX - width;
  ctx.fillStyle = INK;
  // A tag whose point sits exactly on the price.
  ctx.beginPath();
  ctx.moveTo(left, y - height / 2);
  ctx.lineTo(stage.nowX - 2, y - height / 2);
  ctx.lineTo(stage.nowX + 7, y);
  ctx.lineTo(stage.nowX - 2, y + height / 2);
  ctx.lineTo(left, y + height / 2);
  ctx.fill();
  ctx.fillStyle = CONCRETE;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 7, y + 1);
}

function drawSides(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage, view, price, compact } = scene;
  if (compact) return;
  const y = heightOf(price, view, stage.height);
  ctx.fillStyle = INK;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `600 17px ${TEXT}`;
  ctx.fillText('Sellers wait up here', stage.nowX - 8, y - 74);
  ctx.fillText('Buyers wait down here', stage.nowX - 8, y + 74);
}

/** A quartered crash-test target, centred on the moment it marks. */
export function drawTarget(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius + 2, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.fillStyle = CONCRETE;
  for (const from of [Math.PI, 0]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, radius, from, from + Math.PI / 2);
    ctx.fill();
  }
}

function drawMoments(ctx: CanvasRenderingContext2D, scene: Scene, story: CrashStory) {
  const { stage, view, trail, compact } = scene;
  const moments = [
    { tick: story.startTick, text: 'The first big sale' },
    { tick: story.floorTick, text: 'The floor vanishes' },
    { tick: story.panicTick, text: 'Panic spreads' },
  ];
  const firstTick = trail.lastTick - trail.prices.length + 1;
  ctx.font = `600 ${compact ? 12 : 17}px ${TEXT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const { tick, text } of moments) {
    if (tick === null || tick > trail.lastTick) continue;
    const x = tickX(tick, scene);
    const y = heightOf(trail.prices[tick - firstTick], view, stage.height);
    drawTarget(ctx, x, y, compact ? 6 : 9);
    ctx.fillStyle = INK;
    const width = ctx.measureText(text).width;
    const beside = x - (compact ? 14 : 20) - width;
    if (tick === story.startTick) {
      // The trail is flat before this one, so the words go above the line.
      ctx.fillText(text, Math.max(8, x - width + 9), y - (compact ? 20 : 28));
    } else if (beside >= 8) {
      ctx.fillText(text, beside, y);
    } else {
      ctx.fillText(text, 8, y + 20);
    }
  }
}
