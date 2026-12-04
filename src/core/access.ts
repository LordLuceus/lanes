// The one place authorisation is decided (SPEC §3.1, §5).
import type { Selectable } from 'kysely';

import type { Project } from './db/types.gen';
import { LanesError } from './errors';
import type { AccountInfo, Ctx, Role } from './types';

export type ProjectAccess = 'none' | 'read' | 'write' | 'manage';
const RANK: Record<ProjectAccess, number> = { none: 0, read: 1, write: 2, manage: 3 };

export const atLeast = (have: ProjectAccess, need: ProjectAccess) => RANK[have] >= RANK[need];

/** Managers and admins reach every project by role; members need a grant. */
export function roleAccess(role: Role): ProjectAccess {
  return role === 'member' ? 'none' : 'manage';
}

export async function projectAccess(
  db: Ctx['db'],
  account: Pick<AccountInfo, 'id' | 'role'>,
  projectId: string,
): Promise<ProjectAccess> {
  const byRole = roleAccess(account.role);
  if (byRole !== 'none') return byRole;
  const grant = await db
    .selectFrom('project_grant')
    .select('level')
    .where('account_id', '=', account.id)
    .where('project_id', '=', projectId)
    .executeTakeFirst();
  return (grant?.level as ProjectAccess | undefined) ?? 'none';
}

export type ProjectRow = Selectable<Project> & { access: ProjectAccess };

export const projectNotFound = (key: string) =>
  new LanesError('not_found', `Project ${key} not found. Use list_projects to see the projects you can access.`);

/**
 * Loads a live project and checks the caller's access. A project the caller
 * can't see behaves exactly like one that doesn't exist (SPEC §5.3).
 * `action` completes the sentence "<action> needs ...", e.g. "Creating tasks".
 */
export async function requireProject(
  ctx: Ctx,
  key: string,
  need: Exclude<ProjectAccess, 'none'>,
  action: string,
): Promise<ProjectRow> {
  const k = key.toUpperCase();
  const row = await ctx.db
    .selectFrom('project')
    .selectAll()
    .where('key', '=', k)
    .where('archived_at', 'is', null)
    .executeTakeFirst();
  const access = row ? await projectAccess(ctx.db, ctx.caller.account, row.id) : 'none';
  if (!row || access === 'none') throw projectNotFound(k);
  assertAccess(ctx, access, need, k, action);
  return { ...row, access };
}

export function assertAccess(
  ctx: Ctx,
  have: ProjectAccess,
  need: Exclude<ProjectAccess, 'none'>,
  key: string,
  action: string,
): void {
  if (atLeast(have, need)) return;
  const role = ctx.caller.account.role;
  if (need === 'manage') {
    throw new LanesError(
      'permission_denied',
      `${action} needs the manager or admin role; your role is ${role}. Ask a manager or admin to do this.`,
    );
  }
  throw new LanesError(
    'permission_denied',
    `${action} needs a ${need} grant on ${key}; you have ${have} access. Ask an admin for a ${need} grant.`,
  );
}

export function requireRole(ctx: Ctx, need: 'manager' | 'admin', action: string): void {
  const role = ctx.caller.account.role;
  if (role === 'admin' || (need === 'manager' && role === 'manager')) return;
  const needed = need === 'admin' ? 'the admin role' : 'the manager or admin role';
  throw new LanesError('permission_denied', `${action} needs ${needed}; your role is ${role}.`);
}
