// Runs the real migration in a real Postgres that lives inside the test.

import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, expect, it } from 'vitest';

const MIGRATION = readFileSync(new URL('../migrations/20261228120000_submissions.sql', import.meta.url), 'utf8');
// Supabase creates these roles, and hands new tables to all of them.
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`;

let db: PGlite;
beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  await db.exec(MIGRATION);
});

const as = async (role: string, sql: string) => {
  await db.exec(`set role ${role}`);
  try {
    return (await db.query<Record<string, unknown>>(sql)).rows;
  } finally {
    await db.exec('reset role');
  }
};
const add = async (caller: string, name: string, rule = '{"window":5}') =>
  (await as('service_role', `select add_submission('${caller}', '${name}', '${rule}', '1', 12.3) as said`))[0].said;

it('lets the browser read only the public columns', async () => {
  await add('a', 'Asha');
  const rows = await as('anon', 'select nickname, rule, provisional_score, official_score, status from submissions');
  expect(rows).toHaveLength(3); // Asha, the AI and random search
  await expect(as('anon', 'select id from submissions')).rejects.toThrow('permission denied');
  await expect(as('anon', 'select created_at from submissions')).rejects.toThrow('permission denied');
  await expect(as('anon', 'select * from submission_attempts')).rejects.toThrow('permission denied');
});

it.each(['anon', 'authenticated'])('stops %s from writing anything', async (role) => {
  for (const sql of [
    `insert into submissions (nickname, rule, engine_version, official_score, status) values ('Cheat', '{}', '1', 99, 'scored')`,
    `update submissions set official_score = 99`,
    `delete from submissions`,
    `select add_submission('x', 'Cheat', '{}', '1', 99)`,
  ]) {
    await expect(as(role, sql), sql).rejects.toThrow('permission denied');
  }
});

it('lets only the server call the function that saves entries', async () => {
  const can = (role: string) =>
    db.query(`select has_function_privilege('${role}', 'add_submission(text, text, jsonb, text, numeric)', 'execute') as yes`);
  expect((await can('service_role')).rows).toEqual([{ yes: true }]);
  expect((await can('anon')).rows).toEqual([{ yes: false }]);
  expect((await can('authenticated')).rows).toEqual([{ yes: false }]);
});

it('hides entries we take down', async () => {
  await add('a', 'Asha');
  await as('service_role', `update submissions set status = 'hidden' where nickname = 'Asha'`);
  expect(await as('anon', `select nickname from submissions where nickname = 'Asha'`)).toEqual([]);
});

it('allows five tries an hour each', async () => {
  for (let i = 0; i < 5; i++) expect(await add('a', `Name ${i}`)).toBe('added');
  expect(await add('a', 'Name 6')).toBe('too many');
  expect(await add('b', 'Someone else')).toBe('added');
  await db.exec(`update submission_attempts set created_at = now() - interval '61 minutes'`);
  expect(await add('a', 'Name 7')).toBe('added');
});

it('forgets callers after a day', async () => {
  await add('old', 'Asha');
  await db.exec(`update submission_attempts set created_at = now() - interval '25 hours'`);
  await add('new', 'Ben');
  expect((await db.query('select caller from submission_attempts')).rows).toEqual([{ caller: 'new' }]);
});

it('takes 200 entries a day from everyone together', async () => {
  await db.exec(`insert into submissions (nickname, rule, engine_version) select 'Name ' || n, '{}', '1' from generate_series(1, 198) n`);
  expect(await add('a', 'One too many')).toBe('full'); // the AI and random search count too
});

it('keeps one copy of the same name and rule', async () => {
  expect(await add('a', 'Asha')).toBe('added');
  expect(await add('b', 'ASHA')).toBe('duplicate');
  expect(await add('b', 'Asha', '{"window":6}')).toBe('added');
});

it('cannot mark an entry as scored without a score', async () => {
  await expect(as('service_role', `update submissions set status = 'scored'`)).rejects.toThrow('check constraint');
});
