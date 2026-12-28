// The mix used in the experiments. A test checks it against the engine.
export const CROWD = [
  { name: 'Noise traders', share: 45, does: 'Buy and sell at random, near the current price.' },
  { name: 'Trend followers', share: 25, does: 'Buy when the price rises and sell when it falls.' },
  { name: 'Value investors', share: 20, does: 'Buy when the price is below what they think it is worth, and sell above it.' },
  { name: 'Market makers', share: 5, does: 'Offer to buy and sell all day. They step back when prices move fast.' },
  { name: 'Short sellers', share: 5, does: 'Sell borrowed shares when the price starts to fall, and buy them back later.' },
];
