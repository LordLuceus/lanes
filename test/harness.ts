// Shared test harness: a real Postgres database (lanes_test), truncated
// between tests, and a small "world" of accounts covering every role/grant.
import { sql } from 'kysely';
import { expect } from 'vitest';

import { createLanes, type Caller, type Lanes } from '../src/core';
import { createDb, migrateToLatest, type Db } from '../src/core/db/client';
import { LanesError, type ErrorCode } from '../src/core/errors';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://lanes@127.0.0.1:5432/lanes_test';

/** Stands in for Better Auth: remembers passwords and who was signed out. */
export const fakeCredentials = {
  passwords: new Map<string, string>(),
  signOuts: [] as { user: string; keepSession: string | undefined }[],
  async createUser(input: { email: string; name: string; password: string }) {
    const id = `auth-${input.email}`;
    this.passwords.set(id, input.password);
    return id;
  },
  async verifyPassword(authUserId: string, password: string) {
    return this.passwords.get(authUserId) === password;
  },
  async setPassword(authUserId: string, password: string, keepSession?: string) {
    this.passwords.set(authUserId, password);
    this.signOuts.push({ user: authUserId, keepSession });
  },
};

let shared: { db: Db; lanes: Lanes } | undefined;

export async function testLanes(): Promise<{ db: Db; lanes: Lanes }> {
  if (!shared) {
    const { db } = createDb(TEST_DATABASE_URL);
    await migrateToLatest(db);
    shared = { db, lanes: createLanes({ db, credentials: fakeCredentials }) };
  }
  return shared;
}

// Tests truncate every table. Refuse to run against anything but a test database,
// so a stray TEST_DATABASE_URL can never wipe real data.
const testDbName = new URL(TEST_DATABASE_URL).pathname.slice(1);
if (!testDbName.endsWith('_test')) {
  throw new Error(`Refusing to run tests against "${testDbName}": the test database name must end in "_test".`);
}

export async function resetDb(db: Db): Promise<void> {
  await sql`truncate account, project, board_column, label, task, task_label,
    comment, project_grant, access_token, idempotency_key cascade`.execute(db);
  fakeCredentials.passwords.clear();
  fakeCredentials.signOuts.length = 0;
}

export async function expectError(
  promise: Promise<unknown>,
  code: ErrorCode,
  message?: RegExp,
): Promise<LanesError> {
  const err = await promise.then(
    (v) => {
      throw new Error(`expected ${code}, got success: ${JSON.stringify(v)}`);
    },
    (e) => e,
  );
  if (!(err instanceof LanesError)) throw err;
  expect(err.code).toBe(code);
  if (message) expect(err.message).toMatch(message);
  return err;
}

export interface World {
  lanes: Lanes;
  db: Db;
  admin: Caller;
  manager: Caller;
  writer: Caller; // member with write on WEB
  reader: Caller; // member with read on WEB
  outsider: Caller; // member with no grants
  /** Runs an operation as a caller. */
  run: <T = any>(caller: Caller, op: string, input?: unknown) => Promise<T>;
}

/** Fresh database with one project (WEB, default columns) and five accounts. */
export async function makeWorld(): Promise<World> {
  const { db, lanes } = await testLanes();
  await resetDb(db);
  const run = <T = any>(caller: Caller, op: string, input: unknown = {}) =>
    lanes.execute(caller, op, input) as Promise<T>;

  const admin = await lanes.bootstrapAdmin({ username: 'ada', name: 'Ada', email: 'ada@example.com' });
  const mk = async (username: string, role: string, is_agent = false) => {
    await run(admin, 'manage_access', { action: 'create_account', username, name: username, role, is_agent });
    return lanes.callerFor(username, { kind: 'system', name: 'test' });
  };
  const manager = await mk('maya', 'manager');
  const writer = await mk('wes', 'member');
  const reader = await mk('rita', 'member');
  const outsider = await mk('otto', 'member');
  await run(manager, 'manage_project', { action: 'create_project', key: 'WEB', name: 'Website' });
  await run(admin, 'manage_access', { action: 'set_grant', username: 'wes', project: 'WEB', level: 'write' });
  await run(admin, 'manage_access', { action: 'set_grant', username: 'rita', project: 'WEB', level: 'read' });
  return { lanes, db, admin, manager, writer, reader, outsider, run };
}
