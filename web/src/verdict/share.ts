// Draws the share image, 1200 by 630, with only numbers that were measured.

import type { TrialResult } from '../bench/protocol';
import { drawCell, type Scale } from '../trials/cell';
import { CONCRETE, INK, MEASURED, TEXT, YELLOW } from '../ui/plot';
import { shown } from './words';

export interface Card {
  title: string;
  you: number;
  ai: number;
  rule: string;
  scale: Scale;
  test: { name: string; without: TrialResult; withRule: TrialResult };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines = [''];
  for (const word of text.split(' ')) {
    const next = `${lines[lines.length - 1]} ${word}`.trim();
    if (ctx.measureText(next).width > width && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

export async function drawCard(card: Card): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = CONCRETE;
  ctx.fillRect(0, 0, 1200, 630);

  // Left: the result, on the visitor's yellow.
  ctx.fillStyle = YELLOW;
  ctx.fillRect(0, 0, 560, 630);
  ctx.fillStyle = INK;
  ctx.fillRect(560, 0, 5, 630);
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 26px ${TEXT}`;
  ctx.fillText('Crash Lab', 48, 68);
  ctx.font = `800 70px ${TEXT}`;
  let y = 160;
  for (const line of wrap(ctx, card.title, 470)) {
    ctx.fillText(line, 48, y);
    y += 66;
  }
  y = Math.max(y + 34, 330);
  ctx.font = `600 58px ${MEASURED}`;
  ctx.fillText(shown(card.you), 48, y);
  ctx.fillText(shown(card.ai), 300, y);
  ctx.font = `600 22px ${TEXT}`;
  ctx.fillText('My rule', 48, y + 34);
  ctx.fillText('The AI', 300, y + 34);
  ctx.font = `500 21px ${TEXT}`;
  y += 84;
  for (const line of wrap(ctx, card.rule, 464)) {
    ctx.fillText(line, 48, y);
    y += 28;
  }

  // Right: one of the crashes.
  drawCell(ctx, { x: 605, y: 100, width: 555, height: 400 }, card.scale, card.test.without, card.test.withRule, Infinity, 6);
  ctx.fillStyle = INK;
  ctx.font = `700 26px ${TEXT}`;
  ctx.fillText(card.test.name, 605, 68);
  ctx.font = `500 19px ${TEXT}`;
  ctx.fillText('Thick line: with my rule. Thin line: without it. Dashes: true worth.', 605, 538);
  ctx.fillText('20 simulated tests. Not a prediction, not advice.', 605, 566);
  return canvas;
}

/** Phones get their share menu. Everything else gets a file. */
export async function shareCard(card: Card): Promise<void> {
  const canvas = await drawCard(card);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The image could not be made.');
  const file = new File([blob], 'crash-lab.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch((error: Error) => {
      if (error.name !== 'AbortError') throw error; // closing the menu is fine
    });
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
