// The web UI's data layer: server functions over the service layer. Each
// one authenticates the browser session and passes the account on; none
// contains permission logic of its own (SPEC §7).
import { query } from '@solidjs/router';
import { getRequestEvent, redirect } from '@solidjs/web';

import { LanesError } from '../core/errors';
import { lanes, sessionCaller } from '../server/runtime';
import type { BoardData, ProjectList, TaskDetail, TaskWriteResult, TokenCreated, TokenList, WhoAmI } from './types';

export type Result<T> = { ok: true; data: T } | { ok: false; error: { error: string; message: string; current?: unknown } };

/** Runs an operation as the signed-in account. Service errors come back as values so the UI can show them. */
async function call<T>(op: string, input: unknown = {}): Promise<Result<T>> {
  const caller = await sessionCaller(getRequestEvent()!.request);
  if (!caller) throw redirect('/login');
  try {
    return { ok: true, data: (await lanes.execute(caller, op, input)) as T };
  } catch (e) {
    if (e instanceof LanesError) return { ok: false, error: e.toJSON() };
    throw e;
  }
}

// --- Session ------------------------------------------------------------------

/** The signed-in account, or null. Never redirects: the shell uses it on every page. */
export const getSession = query(async () => {
  'use server';
  const caller = await sessionCaller(getRequestEvent()!.request);
  if (!caller) return { me: null, needsSetup: await lanes.needsSetup() };
  return { me: (await lanes.execute(caller, 'whoami', {})) as WhoAmI, needsSetup: false };
}, 'session');

/** First-run setup: creates the first admin account. */
export async function setupAdmin(input: { username: string; name: string; email: string; password: string }): Promise<Result<true>> {
  'use server';
  try {
    await lanes.bootstrapAdmin(input);
    return { ok: true, data: true };
  } catch (e) {
    if (e instanceof LanesError) return { ok: false, error: e.toJSON() };
    throw e;
  }
}

// --- Reads ----------------------------------------------------------------------

export const getProjects = query(async () => {
  'use server';
  return call<ProjectList>('list_projects', { limit: 100 });
}, 'projects');

export const getBoard = query(async (project: string) => {
  'use server';
  return call<BoardData>('get_board', { project });
}, 'board');

export const getTask = query(async (task: string) => {
  'use server';
  return call<TaskDetail>('get_task', { task });
}, 'task');

export const getTokens = query(async () => {
  'use server';
  return call<TokenList>('list_tokens');
}, 'tokens');

// --- Writes ---------------------------------------------------------------------

export async function createProject(input: { key: string; name: string; description?: string }) {
  'use server';
  return call<{ key: string }>('manage_project', { action: 'create_project', ...input });
}

export async function createTask(input: { project: string; title: string; column?: string; blocked_reason?: string }) {
  'use server';
  return call<TaskWriteResult>('create_task', input);
}

export async function updateTask(input: {
  task: string;
  title?: string;
  description?: string;
  assignee?: string | null;
  labels?: string[];
  priority?: string;
  due_date?: string | null;
}) {
  'use server';
  return call<TaskWriteResult>('update_task', input);
}

export async function moveTask(input: {
  task: string;
  column: string;
  position?: 'top' | 'bottom';
  before?: string;
  after?: string;
  blocked_reason?: string;
}) {
  'use server';
  return call<TaskWriteResult>('move_task', input);
}

export async function archiveTask(task: string) {
  'use server';
  return call<TaskWriteResult>('archive_task', { task });
}

export async function addComment(input: { task: string; body: string }) {
  'use server';
  return call<unknown>('add_comment', input);
}

export async function createToken(input: { name: string; expires_in_days?: number }) {
  'use server';
  return call<TokenCreated>('create_token', input);
}

export async function revokeToken(id: string) {
  'use server';
  return call<unknown>('revoke_token', { id });
}
