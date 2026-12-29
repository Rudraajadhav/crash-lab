// Everything measured: the price's trail, the tape and the three targets.

import type { CrashStory } from '../market/crash';
import { heightOf, roundStep, type View } from './camera';
import type { Crowd, Stage } from './crowd';
import { findRoom, type Box } from './room';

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
  if (scene.story) drawMoments(ctx, scene, scene.story);
  else drawSides(ctx, scene);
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
    const whole = y > 8 && y < stage.height - 8; // never half a number at the edge
    if (isMajor && whole) ctx.fillText(((n * minor) / 100).toFixed(0), stage.width - 8, y + 0.5);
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

function tagBox(ctx: CanvasRenderingContext2D, { stage, view, price, compact }: Scene): Box {
  const size = compact ? 11 : 15;
  ctx.font = `600 ${size}px ${MEASURED}`;
  const width = ctx.measureText((price / 100).toFixed(2)).width + 14;
  const height = size + 12;
  // In a fast fall the price can outrun the camera. The tag waits at the edge.
  const top = heightOf(price, view, stage.height) - height / 2;
  return { left: stage.nowX - width, top: Math.min(Math.max(top, 2), stage.height - height - 2), width: width + 7, height };
}

/** Words with an edge in the background colour, so lines behind stay clear of them. */
function drawWords(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, edge: number) {
  ctx.strokeStyle = CONCRETE;
  ctx.lineWidth = edge;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

function drawPriceTag(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { stage, price } = scene;
  const { left, top, height } = tagBox(ctx, scene); // also sets the font
  const y = top + height / 2;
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
  ctx.fillText((price / 100).toFixed(2), left + 7, y + 1);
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

/** Comes into view as the floor empties, in the hole the buyers left. */
export function drawBuyersWaiting(ctx: CanvasRenderingContext2D, scene: Scene, crowd: Crowd | null) {
  const { stage, view, price, buyers, usualBuyers, compact } = scene;
  const size = Math.min(120, stage.width * 0.075, stage.height * 0.13, compact ? 30 : Infinity);
  const y = stage.height - size * 0.3;
  // Once everyone stands still, never cover the people we are counting.
  const x = Math.max(stage.nowX + (compact ? 10 : 24), crowd?.buyersReach(y - size * 0.75, y) ?? 0);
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
  drawWords(ctx, number, x, y, size * 0.16);
  const width = ctx.measureText(number).width;
  ctx.font = `800 ${size * (compact ? 0.5 : 0.36)}px ${TEXT}`;
  const who = buyers === 1 ? 'buyer' : 'buyers';
  drawWords(ctx, compact ? who : `${who} waiting`, x + width + size * 0.2, y, size * 0.12);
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
  const radius = compact ? 6 : 9;
  const taken = [tagBox(ctx, scene)];
  const size = compact ? 12 : 17;
  ctx.font = `600 ${size}px ${TEXT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const seen = moments
    .filter((m) => m.tick !== null && m.tick <= trail.lastTick)
    .map(({ tick, text }) => {
      const x = tickX(tick!, scene);
      const y = heightOf(trail.prices[tick! - firstTick], view, stage.height);
      return { tick: tick!, text, x, y };
    });
  for (const { x, y } of seen) taken.push({ left: x - radius - 4, top: y - radius - 2, width: radius * 2 + 8, height: radius * 2 + 4 });

  for (const { tick, text, x, y } of seen) {
    const width = ctx.measureText(text).width;
    const height = size + 6;
    let left = Math.max(8, x - radius - 11 - width);
    let middle = y;
    if (tick === story.startTick) {
      // The trail is flat before this one, so the words go above its highest point.
      left = Math.max(8, x - width + radius);
      const wide = Math.ceil(((x - left) / stage.nowX) * trail.ticksShown);
      const highest = Math.max(...trail.prices.slice(Math.max(0, tick - firstTick - wide), tick - firstTick + 1));
      middle = heightOf(highest, view, stage.height) - height;
    }
    const room = findRoom({ left, top: middle - height / 2, width, height }, taken, stage.height);
    if (room) {
      taken.push(room);
      ctx.fillStyle = INK;
      drawWords(ctx, text, left, room.top + height / 2, 5);
    }
  }
  for (const { x, y } of seen) drawTarget(ctx, x, y, radius);
}
