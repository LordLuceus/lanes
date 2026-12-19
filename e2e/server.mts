// Starts the production build for the browser tests, on a database it wipes first.
// Run by Playwright (playwright.config.ts); needs `pnpm build` beforehand.
import pg from 'pg';

import { createDb, migrateToLatest } from '../src/core/db/client';
import { migrateAuth } from '../src/server/auth-factory';
import { APP_URL, DATABASE_URL, PORT } from './env';

// The database is dropped and recreated on every run. Refuse anything that is not
// plainly a browser-test database, so a stray E2E_DATABASE_URL can never wipe real data.
const name = new URL(DATABASE_URL).pathname.slice(1);
if (!/^[a-z0-9_]+_e2e$/.test(name)) {
  throw new Error(`Refusing to run browser tests against "${name}": the database name must end in "_e2e".`);
}

const maintenance = new URL(DATABASE_URL);
maintenance.pathname = '/postgres';
const admin = new pg.Client({ connectionString: maintenance.href });
await admin.connect();
await admin.query(`drop database if exists ${name} with (force)`);
await admin.query(`create database ${name}`);
await admin.end();

const secret = 'browser-tests-only-secret-browser-tests-only';
const { db } = createDb(DATABASE_URL);
await migrateToLatest(db);
await migrateAuth({ db, secret, baseURL: APP_URL });
await db.destroy();

Object.assign(process.env, {
  DATABASE_URL,
  APP_URL,
  BETTER_AUTH_SECRET: secret,
  TRUSTED_ORIGINS: '',
  PORT: String(PORT),
  HOST: '127.0.0.1',
});
// @ts-expect-error The build output has no types.
const { serve } = await import('../dist/server/node.js');
serve();
