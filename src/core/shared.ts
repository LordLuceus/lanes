// Input fragments and helpers shared by operations.
import { sql } from 'kysely';
import { z } from 'zod';

import { LanesError } from './errors';
import type { Ctx } from './types';

export const projectKeyInput = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9]{1,9}$/, 'Expected a project key such as WEB')
  .transform((s) => s.toUpperCase())
  .describe('Project key, e.g. WEB');

export const newProjectKey = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{1,9}$/, 'A project key is 2-10 uppercase letters or digits, starting with a letter')
  .describe('Short uppercase key used in task ids, e.g. WEB');

export const taskIdInput = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9]{1,9}-[1-9][0-9]{0,8}$/, 'Expected a task id such as WEB-142')
  .transform((s) => s.toUpperCase())
  .describe('Task id, e.g. WEB-142');

export const usernameInput = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/, 'A username is 2-32 letters, digits, hyphens or underscores')
  .describe('Account username');

export const nameInput = z.string().trim().min(1).max(80);

export const pageInput = {
  limit: z.number().int().min(1).max(100).default(25).describe('Page size, 1-100 (default 25)'),
  cursor: z.string().optional().describe('next_cursor from the previous page'),
};

export const dateInput = z.iso.date().describe('Calendar date, YYYY-MM-DD');

export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeCursor<T>(cursor: string, check: (v: unknown) => v is T): T {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (check(value)) return value;
  } catch {
    // fall through
  }
  throw new LanesError('validation_failed', 'cursor: not a cursor returned by this tool. Omit it to start from the first page.');
}

/**
 * Makes a create safe to retry (SPEC §3.3): the first call with a key stores
 * its result; later calls with the same key (same account and operation)
 * return that result without repeating the work. Must run in a transaction.
 */
export async function idempotent<T>(
  ctx: Ctx,
  operation: string,
  key: string | undefined,
  work: () => Promise<T>,
): Promise<T> {
  if (!key) return work();
  const scope = { account_id: ctx.caller.account.id, operation, key };
  // A concurrent call with the same key blocks here until the first commits.
  const claimed = await ctx.db
    .insertInto('idempotency_key')
    .values({ ...scope, result: 'null' })
    .onConflict((oc) => oc.doNothing())
    .returning('key')
    .executeTakeFirst();
  if (!claimed) {
    const prior = await ctx.db
      .selectFrom('idempotency_key')
      .select('result')
      .where('account_id', '=', scope.account_id)
      .where('operation', '=', operation)
      .where('key', '=', key)
      .executeTakeFirstOrThrow();
    return prior.result as T;
  }
  const result = await work();
  await ctx.db
    .updateTable('idempotency_key')
    .set({ result: sql`${JSON.stringify(result)}::jsonb` })
    .where('account_id', '=', scope.account_id)
    .where('operation', '=', operation)
    .where('key', '=', key)
    .execute();
  // Round-trip through JSON so first and repeated calls return identical shapes.
  return JSON.parse(JSON.stringify(result)) as T;
}

export const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === '23505';

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
