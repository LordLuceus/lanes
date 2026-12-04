// Result shapes of the service-layer operations the UI uses, inferred from
// the operations themselves (type-only: nothing from core reaches the bundle).
import type { whoami, createToken, listTokens } from '../core/operations/accounts';
import type { listProjects } from '../core/operations/projects';
import type { createTask, getBoard, getTask } from '../core/operations/tasks';

type Out<T extends { handler: (...args: never[]) => Promise<unknown> }> = Awaited<ReturnType<T['handler']>>;

export type WhoAmI = Out<typeof whoami>;
export type ProjectList = Out<typeof listProjects>;
export type BoardData = Out<typeof getBoard>;
export type BoardColumn = BoardData['columns'][number];
export type TaskSummary = BoardColumn['tasks'][number];
export type TaskDetail = Out<typeof getTask>;
export type TaskWriteResult = Out<typeof createTask>;
export type TokenList = Out<typeof listTokens>;
export type TokenCreated = Out<typeof createToken>;
export type Category = BoardColumn['category'];

export const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'] as const;
