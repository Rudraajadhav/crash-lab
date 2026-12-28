import { expect, it, vi } from 'vitest';
import { checkNickname, checkRule } from '../functions/submit/check.ts';
import { callerHash, submit, type Save } from '../functions/submit/submit.ts';

const RULE = { haltFallBps: 0, window: 50, haltLength: 50, maxHalts: 1, banAlways: false, banFallBps: 1000, banLength: 200 };
const ENTRY = { nickname: 'Asha', rule: RULE, score: 21.46, engineVersion: '1' };
const SALT = 'only-for-tests-'.repeat(3);

const post = (body: unknown, headers = {}) =>
  new Request('http://test/submit', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

it('saves a good entry, with unused settings reset', async () => {
  const save = vi.fn<Save>(async () => 'added');
  const response = await submit(post(ENTRY), SALT, save);
  expect(response.status).toBe(201);
  expect(save.mock.calls[0][1]).toEqual({ nickname: 'Asha', rule: { ...RULE, haltLength: 5 }, score: 21.5 });
});

it.each([
  ['not JSON', 'hello'],
  ['nothing', 'null'],
  ['too long', { ...ENTRY, extra: 'x'.repeat(1000) }],
  ['old engine', { ...ENTRY, engineVersion: '0' }],
  ['score over 100', { ...ENTRY, score: 101 }],
  ['score as text', { ...ENTRY, score: '20' }],
  ['no nickname', { ...ENTRY, nickname: undefined }],
  ['rule out of range', { ...ENTRY, rule: { ...RULE, banLength: 1001 } }],
])('refuses %s and never reaches the database', async (_, body) => {
  const save = vi.fn<Save>();
  expect((await submit(post(body), SALT, save)).status).toBe(400);
  expect(save).not.toHaveBeenCalled();
});

it('checks every range in the PRD', () => {
  const ranges: [string, number, number][] = [
    ['haltFallBps', 200, 2500],
    ['window', 5, 200],
    ['haltLength', 5, 300],
    ['maxHalts', 1, 5],
    ['banFallBps', 200, 2500],
    ['banLength', 20, 1000],
  ];
  const all = { ...RULE, haltFallBps: 700 };
  for (const [name, low, high] of ranges) {
    expect(checkRule({ ...all, [name]: low })).toMatchObject({ [name]: low });
    expect(checkRule({ ...all, [name]: high })).toMatchObject({ [name]: high });
    for (const bad of [low - 1, high + 1, low + 0.5, NaN, null, String(low), -low]) {
      expect(() => checkRule({ ...all, [name]: bad }), `${name} = ${bad}`).toThrow();
    }
  }
  expect(() => checkRule({ ...RULE, banFallBps: 0 })).toThrow('Set a rule first.');
  expect(() => checkRule({ ...RULE, haltAlways: true })).toThrow();
  expect(() => checkRule([])).toThrow();
});

it('treats a constant ban as one rule, whatever the unused settings say', () => {
  const always = { ...RULE, banAlways: true };
  expect(checkRule(always)).toEqual(checkRule({ ...always, window: 9, banLength: 900, banFallBps: 0 }));
});

it('allows ordinary names and refuses links, emails, rude words and our own names', () => {
  for (const name of ['Asha', 'José', "O'Neil", 'Scunthorpe', 'bond_007', 'Mary-Ann 2']) expect(checkNickname(name)).toBe(name);
  expect(checkNickname('  two   words ')).toBe('two words');
  for (const name of ['a', 'x'.repeat(21), '   ', '--', 'me@home.com', 'www.site.com', '<b>hi</b>', 'fuck you', 'sh1thead', 'AI Optimiser', 'ai-optimiser', 'line\nbreak', 'a\u200bb', 7]) {
    expect(() => checkNickname(name), String(name)).toThrow();
  }
});

it('never passes on an IP address, and the code changes daily', async () => {
  const from = (ip: string) => post(ENTRY, { 'cf-connecting-ip': ip });
  const monday = new Date('2026-12-28T10:00:00Z');
  const a = await callerHash(from('203.0.113.9'), SALT, monday);
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(await callerHash(from('203.0.113.9'), SALT, monday)).toBe(a);
  expect(await callerHash(from('203.0.113.8'), SALT, monday)).not.toBe(a);
  expect(await callerHash(from('203.0.113.9'), SALT, new Date('2026-12-29T10:00:00Z'))).not.toBe(a);
});

it('explains limits and hides the details of failures', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await submit(post(ENTRY), SALT, async () => 'too many')).status).toBe(429);
  expect((await submit(post(ENTRY), SALT, async () => 'full')).status).toBe(429);
  expect((await submit(post(ENTRY), SALT, async () => 'duplicate')).status).toBe(409);
  const broken = await submit(post(ENTRY), SALT, async () => Promise.reject(new Error('secret detail')));
  expect(broken.status).toBe(500);
  expect(await broken.text()).not.toContain('secret');
  expect((await submit(post(ENTRY), undefined, async () => 'added')).status).toBe(500);
  expect((await submit(new Request('http://test/'), SALT, async () => 'added')).status).toBe(405);
  quiet.mockRestore();
});
