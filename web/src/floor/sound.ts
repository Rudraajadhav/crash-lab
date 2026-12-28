// The sound of the market: one small tick for each few people who leave the
// queue, thickening into a roar in a panic. Off until the visitor asks for it.

const MOST_TICKS = 14; // per step of the market's clock

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private roar!: GainNode;
  private click!: AudioBuffer;

  /** Browsers only allow sound after a click, so everything is made here. */
  turn(on: boolean) {
    if (!this.ctx) {
      if (!on) return;
      this.ctx = new AudioContext();
      this.build(this.ctx);
    }
    void (on ? this.ctx.resume() : this.ctx.suspend());
  }

  /** `leaving` and `afraid` are shares of the whole crowd, from 0 to 1. */
  tick(leaving: number, afraid: number, seconds: number) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const busy = Math.min(1, leaving / 0.04);
    for (let i = 0; i < Math.round(busy * MOST_TICKS); i++) {
      const tick = ctx.createBufferSource();
      tick.buffer = this.click;
      tick.playbackRate.value = 0.6 + Math.random() * 0.8;
      tick.connect(this.out);
      tick.start(ctx.currentTime + Math.random() * seconds);
    }
    // Rise with the panic, then fade, so a pause or the end goes quiet alone.
    const loud = Math.min(1, Math.max(afraid / 0.3, busy * busy * 0.6));
    this.roar.gain.cancelScheduledValues(ctx.currentTime);
    this.roar.gain.setTargetAtTime(loud * 0.5, ctx.currentTime, 0.12);
    this.roar.gain.setTargetAtTime(0, ctx.currentTime + 0.25, 0.2);
  }

  close() {
    void this.ctx?.close();
  }

  private build(ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.25;
    const limiter = ctx.createDynamicsCompressor(); // never painfully loud
    this.out.connect(limiter).connect(ctx.destination);

    // A click: 12 thousandths of a second of noise that dies away.
    this.click = noise(ctx, 0.012, (i, n) => (1 - i / n) ** 3);

    // The roar: endless noise with the high notes taken out.
    const crowd = ctx.createBufferSource();
    crowd.buffer = noise(ctx, 3, () => 1);
    crowd.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 320;
    this.roar = ctx.createGain();
    this.roar.gain.value = 0;
    crowd.connect(low).connect(this.roar).connect(this.out);
    crowd.start();
  }
}

function noise(ctx: AudioContext, seconds: number, shape: (i: number, n: number) => number): AudioBuffer {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * shape(i, length);
  return buffer;
}
