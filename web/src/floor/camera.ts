// Turns prices into heights. Height is price: this is the one rule of the page.

export interface View {
  /** Prices at the top and bottom edge of the picture. */
  top: number;
  bottom: number;
}

const CALM_SPAN = 0.075; // the calm picture is 7.5% of the price tall
const PRICE_FROM_TOP = 0.42;

export function calmView(price: number): View {
  const span = price * CALM_SPAN;
  return { top: price + span * PRICE_FROM_TOP, bottom: price - span * (1 - PRICE_FROM_TOP) };
}

/** Pulls back so the start of the crash and its low are both in the picture,
 *  with room under the low for the last buyers and their number. */
export function crashView(startPrice: number, lowPrice: number): View {
  const span = Math.max(startPrice * CALM_SPAN, (startPrice - lowPrice) / 0.5);
  const fromTop = span > startPrice * CALM_SPAN * 1.5 ? 0.24 : PRICE_FROM_TOP;
  return { top: startPrice + span * fromTop, bottom: startPrice - span * (1 - fromTop) };
}

/** Moves `from` part of the way to `to`. The same speed at any frame rate. */
export function follow(from: number, to: number, seconds: number, dt: number): number {
  return to + (from - to) * Math.exp(-dt / seconds);
}

export function heightOf(price: number, view: View, height: number): number {
  return ((view.top - price) / (view.top - view.bottom)) * height;
}

const ROUND_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000];
const ROW_STEPS = [5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400];

/** The smallest round price step that is at least `minPixels` tall, for the tape. */
export function roundStep(view: View, height: number, minPixels: number): number {
  return smallestStep(ROUND_STEPS, view, height, minPixels);
}

/** The same for rows of people. Finer choices, so rows stay close together. */
export function rowStep(view: View, height: number, minPixels: number): number {
  return smallestStep(ROW_STEPS, view, height, minPixels);
}

function smallestStep(steps: number[], view: View, height: number, minPixels: number): number {
  const pixelsPerPrice = height / (view.top - view.bottom);
  return steps.find((step) => step * pixelsPerPrice >= minPixels) ?? steps[steps.length - 1];
}
