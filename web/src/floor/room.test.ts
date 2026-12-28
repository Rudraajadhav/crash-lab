import { expect, it } from 'vitest';
import { findRoom, type Box } from './room';

const label = (left: number, top: number): Box => ({ left, top, width: 100, height: 20 });

it('leaves a label alone when nothing is in the way', () => {
  expect(findRoom(label(50, 100), [label(200, 100)], 400)).toEqual(label(50, 100));
});

it('moves a label just far enough to clear the others', () => {
  const taken = [label(60, 95)];
  const room = findRoom(label(50, 100), taken, 400)!;
  expect(room.left).toBe(50);
  expect(room.top).toBeGreaterThanOrEqual(115);
  expect(room.top).toBeLessThan(120);
});

it('stays inside the picture, and gives up when it is full', () => {
  expect(findRoom(label(0, 390), [], 400)!.top).toBeLessThanOrEqual(378);
  expect(findRoom(label(0, 10), [{ left: 0, top: 0, width: 300, height: 400 }], 400)).toBeNull();
});
