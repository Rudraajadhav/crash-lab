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

/** 1,000 traders seen by type, for the Method page. */
export interface CrowdMarket {
  step(): void;
  crash(): void;
  /** The position of each trader's type in the C++ TraderType. */
  types(): Uint8Array;
  /** 1 = bought in the last 10 ticks, 2 = sold, plus 4 if panicking. */
  doing(): Uint8Array;
  price(): number;
  tradeHash(): string;
  delete(): void;
}

export interface Engine {
  CrowdMarket: new (seed: number, trendPct: number) => CrowdMarket;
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
