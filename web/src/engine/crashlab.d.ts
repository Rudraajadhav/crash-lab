// Types for the generated crashlab.js. Must match bindings/wasm/module.cpp.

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
  tradeHash(): string;
  delete(): void;
}

export interface Engine {
  BrowserMarket: new (seed: number, traders: number, giantSharesPct: number, giantSellTicks: number, crashTick: number) => BrowserMarket;
}

export default function createEngine(): Promise<Engine>;
