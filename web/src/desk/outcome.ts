// Says what the rule did to the last crash. Only reports what happened.

import type { Rehearsal } from '../bench/protocol';
import { doesNothing, type Rule } from '../rules/rule';

const whole = (n: number) => `${Math.round(n)}%`;

export function outcomeOf(without: Rehearsal, withRule: Rehearsal, rule: Rule): { title: string; detail: string } {
  const before = whole(without.fallPct);
  const after = whole(withRule.fallPct);
  if (doesNothing(rule)) {
    return { title: `It fell ${before}. Now stop it.`, detail: 'Move a control. This same crash plays again with your rule.' };
  }
  const { halts, haltedTicks, banned } = withRule;
  if (halts === 0 && !banned.includes(1)) {
    return { title: 'Your rule never switched on.', detail: `The price still fell ${before}. Try a smaller fall or a longer memory.` };
  }
  const did: string[] = [];
  if (halts > 0) did.push(`Trading stopped ${halts === 1 ? 'once' : `${halts} times`}, for ${haltedTicks} ticks in all.`);
  if (rule.banAlways) did.push('Short selling was never allowed.');
  else if (banned.includes(1)) did.push('The short-selling ban switched on.');
  return { title: before === after ? `It still fell ${after}.` : `It fell ${after}, not ${before}.`, detail: did.join(' ') };
}
