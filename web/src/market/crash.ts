// Works out what happened in a crash, from the recorded ticks alone. If
// something did not happen, it says so by returning null.

export interface TickSummary {
  tick: number;
  price: number;
  panicking: number;
  buyersNear: number;
}

export interface CrashStory {
  startTick: number;
  startPrice: number;
  lowTick: number;
  lowPrice: number;
  fallPct: number;
  /** First tick when more than 2% of traders were panicking. */
  panicTick: number | null;
  /** First tick when buyers near the price dropped below a quarter of normal. */
  floorTick: number | null;
  peakPanicking: number;
}

const PANIC_SHARE = 0.02;
const FLOOR_SHARE = 0.25;
const NORMAL_TICKS = 20;

export function tellStory(ticks: TickSummary[], crashTick: number, traders: number): CrashStory | null {
  const start = ticks.findIndex((t) => t.tick >= crashTick);
  if (start < 1) return null;

  const before = ticks.slice(Math.max(0, start - NORMAL_TICKS), start);
  const normalFloor = before.reduce((sum, t) => sum + t.buyersNear, 0) / before.length;
  const startPrice = before[before.length - 1].price;
  const after = ticks.slice(start);

  let low = after[0];
  let peakPanicking = 0;
  for (const t of after) {
    if (t.price < low.price) low = t;
    peakPanicking = Math.max(peakPanicking, t.panicking);
  }

  return {
    startTick: after[0].tick,
    startPrice,
    lowTick: low.tick,
    lowPrice: low.price,
    fallPct: ((startPrice - low.price) / startPrice) * 100,
    panicTick: after.find((t) => t.panicking > traders * PANIC_SHARE)?.tick ?? null,
    floorTick: after.find((t) => t.buyersNear < normalFloor * FLOOR_SHARE)?.tick ?? null,
    peakPanicking,
  };
}

/** How long we watch a crash. The giant sells for 100 ticks, and in
 *  270 of the 280 seeds we tried the lowest of these 170 ticks was not among
 *  the last 15, so we rarely stop mid-fall. The desk uses the same length, so
 *  both screens agree about how far the price fell. */
export const CRASH_TICKS = 170;

export function isOver(story: CrashStory, now: number): boolean {
  return now - story.startTick >= CRASH_TICKS - 1;
}

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

/** Only says the buyers left if they did. */
export function headline(story: CrashStory): string {
  return story.floorTick === null ? 'The price fell. The buyers held.' : 'Buyers left. The price fell through.';
}

/** Two or three plain sentences. Also read out by screen readers.
 *  The picture stops at the lowest point, so the words say where the price ended. */
export function describe(story: CrashStory, endPrice: number): string {
  const climbed = endPrice - story.lowPrice > story.startPrice * 0.01;
  const parts = [
    `The price fell ${whole.format(story.fallPct)}% in ${story.lowTick - story.startTick} ticks${climbed ? `, then climbed to ${(endPrice / 100).toFixed(2)}` : ''}.`,
  ];
  parts.push(
    story.panicTick === null
      ? 'It fell without a wider panic.'
      : `${whole.format(story.peakPanicking)} traders panicked at once.`,
  );
  parts.push('The company was worth the same all along.');
  return parts.join(' ');
}
