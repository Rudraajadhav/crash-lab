import type { Rule } from '../engine/crashlab.js';
import type { FromBench, HaltFear, LastCrash, Rehearsal, ToBench, TrialResult } from './protocol';

interface Waiting {
  resolve(result: never): void;
  reject(error: Error): void;
}

/** Ask for a crash, get a promise of what happened. Jobs run in order. */
export class Bench {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private waiting = new Map<number, Waiting>();
  private nextId = 0;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<FromBench>) => {
      const job = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('error' in data) job?.reject(new Error(data.error));
      else job?.resolve(data.result as never);
    };
    this.worker.onerror = (event) => {
      for (const job of this.waiting.values()) job.reject(new Error(event.message));
      this.waiting.clear();
    };
  }

  rehearse(crash: LastCrash, rule: Rule): Promise<Rehearsal> {
    return this.ask((id) => ({ type: 'rehearse', id, crash, rule }));
  }

  trial(seed: number, kind: number, fear: HaltFear, rule: Rule): Promise<TrialResult> {
    return this.ask((id) => ({ type: 'trial', id, seed, kind, fear, rule }));
  }

  close() {
    this.worker.terminate();
  }

  private ask<T>(message: (id: number) => ToBench): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as Waiting['resolve'], reject });
      this.worker.postMessage(message(id));
    });
  }
}
