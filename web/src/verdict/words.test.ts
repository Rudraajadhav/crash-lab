import { expect, it } from 'vitest';
import { judge, judgeAloud, shown } from './words';

it('the headline matches the scores on screen', () => {
  expect(judge(19.6, 19.5)).toBe('You beat the AI.');
  expect(judge(19.46, 19.54)).toBe('You tied with the AI.'); // both show 19.5
  expect(judge(5, 19.5)).toBe('The AI beat you.');
  expect(judge(-0.01, 19.5)).toBe('The AI beat you.'); // shows 0.0, so not "harm"
  expect(judge(-14.2, 19.5)).toBe('Your rule did more harm than good.');
});

it('the share image speaks as the visitor', () => {
  expect(judgeAloud(30, 19.5)).toBe('I beat the AI.');
  expect(judgeAloud(19.5, 19.5)).toBe('I tied with the AI.');
  expect(judgeAloud(5, 19.5)).toBe('The AI beat me.');
  expect(judgeAloud(-5, 19.5)).toBe('My rule did more harm than good.');
});

it('never shows minus zero', () => {
  expect(shown(-0.01)).toBe('0.0');
  expect(shown(-14.24)).toBe('−14.2');
});
