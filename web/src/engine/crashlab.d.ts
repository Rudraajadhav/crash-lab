// Types for the generated crashlab.js. Must match bindings/wasm/module.cpp.

/** A regulator's rule. The same fields, in the same units, as the C++ Rules. */
export interface Rule {
  /** Halt trading after a fall this big, in hundredths of a percent. 0 = off. */
  haltFallBps: number;
  /** Falls are measured over this many ticks. */
  window: number;
  haltLength: number;
  maxHalts: number;
  banAlways: boolean;
  /** Ban short selling after a fall this big. 0 = off. */
  banFallBps: number;
  banLength: number;
}

export interface BrowserMarket {
  step(): void;
  crash(): void;
  look(): void;
  waiting(): Uint32Array;
  prices(): Int32Array;
  panicking(): Uint8Array;
  sellers(): number;
  figures(): number;
  buyersNear(): number;
  tick(): number;
  price(): number;
  panickingCount(): number;
  halted(): boolean;
  banActive(): boolean;
  tradeHash(): string;
  delete(): void;
}

export interface Trial {
  prices(): Int32Array;
  fair(): Int32Array;
  halted(): Uint8Array;
  banned(): Uint8Array;
  overshootBps(): number;
  recoveryTicks(): number;
  haltedTicks(): number;
  ordersBlocked(): number;
  cost(): number;
  fallCost(): number;
  recoveryCost(): number;
  difficultyCost(): number;
  interferenceCost(): number;
  tradeHash(): string;
  delete(): void;
}

export interface Engine {
  BrowserMarket: new (
    seed: number,
    traders: number,
    giantSharesPct: number,
    giantSellTicks: number,
    crashTick: number,
    rule: Rule,
  ) => BrowserMarket;
  Trial: new (seed: number, crash: number, haltFear: number, rule: Rule) => Trial;
}

export default function createEngine(): Promise<Engine>;
