// The two figures, drawn once at high resolution. Shape and colour both say
// which side someone is on: buyers have round heads and stand on wide bases,
// sellers have square heads and hang from wide shoulders.

export const FIGURE = 12; // natural size on screen, in pixels
const DETAIL = 4; // drawn four times larger, so it stays sharp

export function drawFigures(buyers: string, sellers: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const size = FIGURE * DETAIL;
  canvas.width = size * 2;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(DETAIL, DETAIL);

  ctx.fillStyle = buyers;
  ctx.beginPath();
  ctx.arc(6, 3.1, 2.3, 0, Math.PI * 2);
  ctx.moveTo(4.6, 5.6);
  ctx.lineTo(7.4, 5.6);
  ctx.lineTo(9.3, 11.2);
  ctx.lineTo(2.7, 11.2);
  ctx.closePath();
  ctx.fill();

  ctx.translate(FIGURE, 0);
  ctx.fillStyle = sellers;
  ctx.beginPath();
  ctx.rect(3.9, 0.9, 4.2, 4);
  ctx.moveTo(2.5, 5.6);
  ctx.lineTo(9.5, 5.6);
  ctx.lineTo(7.2, 11.2);
  ctx.lineTo(4.8, 11.2);
  ctx.closePath();
  ctx.fill();
  return canvas;
}
