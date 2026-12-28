// What the function does with one request. Kept apart from Supabase's own code
// so that tests can run it anywhere.

import { checkEntry, ENGINE_VERSION, type Entry } from './check.ts';

export type Saved = 'added' | 'duplicate' | 'too many' | 'full';
export type Save = (caller: string, entry: Entry, engineVersion: string) => Promise<Saved>;

const REPLIES: Record<Saved, [number, string]> = {
  added: [201, 'You are in. Your official score is on its way.'],
  duplicate: [409, 'You have already entered this rule.'],
  'too many': [429, 'That is five entries in an hour. Try again later.'],
  full: [429, 'The leaderboard is full for today. Try again tomorrow.'],
};

const reply = (status: number, message: string) => Response.json({ message }, { status });

/** A code for this visitor, today only. Without the secret salt it cannot be
 *  turned back into an IP address, and the address itself is never saved. */
export async function callerHash(request: Request, salt: string, today = new Date()): Promise<string> {
  // Supabase does not document which header is safe from faking. The database
  // also limits the whole site, so a faked address does not get far.
  const address =
    request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const day = today.toISOString().slice(0, 10);
  const hash = await crypto.subtle.sign('HMAC', key, bytes.encode(`${day} ${address}`));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function submit(request: Request, salt: string | undefined, save: Save): Promise<Response> {
  if (request.method !== 'POST') return reply(405, 'Send entries with POST.');
  // Refuse to run without the salt, or the hashes would be easy to undo.
  if (!salt || salt.length < 32) {
    console.error('RATE_LIMIT_SALT is missing or shorter than 32 characters');
    return reply(500, 'The leaderboard is not working right now.');
  }

  let entry: Entry;
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('That entry is too long.');
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error('That entry could not be read.');
    }
    entry = checkEntry(body);
  } catch (error) {
    return reply(400, (error as Error).message);
  }

  try {
    return reply(...REPLIES[await save(await callerHash(request, salt), entry, ENGINE_VERSION)]);
  } catch (error) {
    console.error(error);
    return reply(500, 'Your entry could not be saved. Try again.');
  }
}
