// Runs Toralane's own migrations, then Better Auth's (auth schema).
import { createDb, migrateToLatest } from '../src/core/db/client';
import { migrateAuth } from '../src/server/auth-factory';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const { db } = createDb(url);
await migrateToLatest(db);
await migrateAuth({
  db,
  secret: process.env.BETTER_AUTH_SECRET ?? 'migration-only-secret-not-used-to-sign',
  baseURL: process.env.APP_URL ?? 'http://localhost:3000',
});
await db.destroy();
console.log('Migrations complete.');
