import createEngine from '../engine/crashlab.js';
import type { FromBench, ToBench } from './protocol';
import { rehearse, runTrial } from './run';

const engine = createEngine();
const send = (message: FromBench) => postMessage(message);

onmessage = async ({ data }: MessageEvent<ToBench>) => {
  try {
    const e = await engine;
    const result =
      data.type === 'rehearse'
        ? rehearse(e, data.crash, data.rule)
        : runTrial(e, data.seed, data.kind, data.fear, data.rule);
    send({ id: data.id, result });
  } catch (error) {
    send({ id: data.id, error: String(error) });
  }
};
