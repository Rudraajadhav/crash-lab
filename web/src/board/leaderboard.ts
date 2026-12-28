// Talks to the leaderboard. If it is not set up or not working, everything else
// on the site carries on.

import type { Rule } from '../engine/crashlab.js';

/** Goes up when a change to the engine or the score would change results. */
export const ENGINE_VERSION = '1';

// Both are public by design. The key can only do what the database allows it to.
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** False until the site is built with the leaderboard's address. */
export const isOpen = Boolean(URL && KEY);

export interface Entry {
  nickname: string;
  rule: Rule;
  provisional_score: number | null;
  official_score: number | null;
}

const ask = (path: string, options: RequestInit = {}) =>
  fetch(`${URL}${path}`, {
    ...options,
    headers: { apikey: KEY!, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });

/** Sends an entry. Returns whether it was accepted, and what to tell the visitor. */
export async function join(nickname: string, rule: Rule, score: number): Promise<{ joined: boolean; message: string }> {
  try {
    const response = await ask('/functions/v1/submit', {
      method: 'POST',
      body: JSON.stringify({ nickname, rule, score, engineVersion: ENGINE_VERSION }),
    });
    const { message } = (await response.json()) as { message?: string };
    if (message && response.status < 500) return { joined: response.ok, message };
  } catch {
    // Offline, too slow, or not JSON. The answer below covers all of them.
  }
  return { joined: false, message: 'The leaderboard did not answer. Try again in a minute.' };
}

const COLUMNS = 'select=nickname,rule,provisional_score,official_score';

async function list(query: string): Promise<Entry[]> {
  const response = await ask(`/rest/v1/submissions?${COLUMNS}&${query}`);
  if (!response.ok) throw new Error(`The leaderboard answered ${response.status}`);
  return response.json();
}

export async function readBoard(): Promise<{ scored: Entry[]; waiting: Entry[] }> {
  const [scored, waiting] = await Promise.all([
    list('status=eq.scored&order=official_score.desc,nickname&limit=50'),
    list('status=eq.waiting&order=nickname&limit=50'),
  ]);
  return { scored, waiting };
}
