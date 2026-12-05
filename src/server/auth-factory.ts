// Better Auth: browser sessions (email and password) for the web UI. Its
// tables live in their own `auth` schema and share Lanes's connection pool
// (SPEC §14.1). OAuth for MCP clients arrives in P3.
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { sql } from 'kysely';

import type { Deps } from '../core';
import type { Db } from '../core/db/client';

export interface AuthConfig {
  db: Db;
  secret: string;
  baseURL: string;
  /** Origins besides baseURL that may sign in. */
  trustedOrigins?: string[];
}

function authOptions({ db, secret, baseURL, trustedOrigins = [] }: AuthConfig): BetterAuthOptions {
  return {
    database: { db: db as never, type: 'postgres', schemaName: 'auth' },
    secret,
    baseURL,
    trustedOrigins: [baseURL, ...trustedOrigins],
    // Accounts are created by an admin (or first-run setup), never by public sign-up.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8 },
    telemetry: { enabled: false },
  };
}

export function createAuth(config: AuthConfig) {
  return betterAuth(authOptions(config));
}
export type Auth = ReturnType<typeof createAuth>;

export async function migrateAuth(config: AuthConfig): Promise<void> {
  await sql`create schema if not exists auth`.execute(config.db);
  const { runMigrations } = await getMigrations(authOptions(config));
  await runMigrations();
}

/** The core's credentials port: creates an email-and-password sign-in. */
export function credentialsPort(auth: Auth): NonNullable<Deps['credentials']> {
  return {
    async createUser({ email, name, password }) {
      const ctx = await auth.$context;
      const user = await ctx.internalAdapter.createUser({ email: email.toLowerCase(), name, emailVerified: true }, { method: 'email-password' });
      await ctx.internalAdapter.linkAccount({
        userId: user.id,
        providerId: 'credential',
        accountId: user.id,
        password: await ctx.password.hash(password),
      });
      return user.id;
    },
  };
}
