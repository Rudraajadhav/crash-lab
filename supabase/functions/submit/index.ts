// The only way onto the leaderboard. Runs on Supabase, not in the browser.

import { withSupabase } from '@supabase/server';
import { type Saved, submit } from './submit.ts';

export default {
  fetch: withSupabase({ auth: 'publishable' }, (request, { supabaseAdmin }) =>
    submit(request, Deno.env.get('RATE_LIMIT_SALT'), async (caller, entry, engineVersion) => {
      const { data, error } = await supabaseAdmin.rpc('add_submission', {
        caller_hash: caller,
        new_nickname: entry.nickname,
        new_rule: entry.rule,
        new_engine_version: engineVersion,
        new_score: entry.score,
      });
      if (error) throw error;
      return data as Saved;
    }),
  ),
};
