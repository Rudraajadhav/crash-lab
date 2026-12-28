// Everything measured: the price's trail, the tape and the three targets.

import type { CrashStory } from '../market/crash';
import { heightOf, roundStep, type View } from './camera';
import type { Stage } from './crowd';

const INK = '#16181a';
const CONCRETE = '#d9dddc';
const BUYERS = '#1746d1';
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
  /** Everyone waiting now, and how many buyers there were before the crash. */
  sellers: number;
  buyers: number;
  usualBuyers: number;
}

const count = new Intl.NumberFormat('en-GB');

export const tapeWidth = (compact: boolean) => (compact ? 44 : 64);

export function drawInstruments(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage } = scene;
  ctx.clearRect(0, 0, stage.width, stage.height);
  drawTrail(ctx, scene);
  if (scene.story) {
    drawBuyersWaiting(ctx, scene);
    drawMoments(ctx, scene, scene.story);
  } else {
    drawSides(ctx, scene);
  }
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
  const { stage, view, price, compact, sellers, buyers } = scene;
  if (compact) return;
  const y = heightOf(price, view, stage.height);
  ctx.fillStyle = INK;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `600 17px ${TEXT}`;
  ctx.fillText(`${count.format(sellers)} sellers wait up here`, stage.nowX - 8, y - 74);
  ctx.fillText(`${count.format(buyers)} buyers wait down here`, stage.nowX - 8, y + 74);
}

/** Behind the crowd, so it only comes into view as the floor empties. */
function drawBuyersWaiting(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage, view, price, buyers, usualBuyers, compact } = scene;
  const size = compact ? 30 : Math.min(120, stage.width * 0.075);
  const x = stage.nowX + (compact ? 10 : 24);
  const y = stage.height - (compact ? 14 : 40);
  const empty = (1 - buyers / usualBuyers - 0.6) / 0.25;
  // Wait until the camera has pulled back, or sellers would walk over it.
  const clear = (y - size * 0.75 - heightOf(price, view, stage.height)) / 30;
  const alpha = Math.min(1, empty, clear);
  if (!(alpha > 0)) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = BUYERS;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${size}px ${MEASURED}`;
  const number = count.format(buyers);
  ctx.fillText(number, x, y);
  const width = ctx.measureText(number).width;
  ctx.font = `800 ${size * (compact ? 0.5 : 0.36)}px ${TEXT}`;
  const who = buyers === 1 ? 'buyer' : 'buyers';
  ctx.fillText(compact ? who : `${who} waiting`, x + width + size * 0.2, y);
  ctx.globalAlpha = 1;
}

/** What the visitor is pointing at. */
export interface Look {
  x: number;
  y: number;
  text: string;
}

/** A level line across the crowd, and who is standing on it. */
export function drawLook(ctx: CanvasRenderingContext2D, scene: Scene, look: Look) {
  const { stage, compact } = scene;
  const right = stage.width - tapeWidth(compact);
  ctx.fillStyle = INK;
  ctx.fillRect(stage.nowX, look.y - 1, right - stage.nowX + 14, 2);
  const size = compact ? 13 : 17;
  ctx.font = `600 ${size}px ${TEXT}`;
  const width = ctx.measureText(look.text).width + 20;
  const height = size + 16;
  const left = Math.max(8, Math.min(right - width - 8, look.x - width / 2));
  // Well above the pointer, or a fingertip would cover it.
  const top = look.y > height + 60 ? look.y - height - 44 : look.y + 44;
  ctx.fillRect(left, top, width, height);
  ctx.fillStyle = CONCRETE;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(look.text, left + 10, top + height / 2 + 1);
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
      // The trail is flat before this one, so the words go above its highest point.
      const left = Math.max(8, x - width + 9);
      const wide = Math.ceil(((x - left) / stage.nowX) * trail.ticksShown);
      const highest = Math.max(...trail.prices.slice(Math.max(0, tick - firstTick - wide), tick - firstTick + 1));
      ctx.fillText(text, left, heightOf(highest, view, stage.height) - (compact ? 16 : 22));
    } else if (beside >= 8) {
      ctx.fillText(text, beside, y);
    } else {
      ctx.fillText(text, 8, y + 20);
    }
  }
}
