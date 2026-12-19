// Sorting for a project's list view. The order lives in the address (`?view=list&sort=due&dir=desc`).
import { PRIORITIES, type BoardColumn, type TaskSummary } from './types';

export const SORT_KEYS = ['title', 'id', 'column', 'priority', 'assignee', 'due'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort {
  key: SortKey;
  descending: boolean;
}

/** Board order: columns left to right, each from the top. */
export const BOARD_ORDER: Sort = { key: 'column', descending: false };

export function readSort(params: Record<string, string | string[] | undefined>): Sort {
  const key = SORT_KEYS.find((k) => k === params.sort);
  return key ? { key, descending: params.dir === 'desc' } : BOARD_ORDER;
}

/** What choosing a column header does: sort by it ascending, or flip it if it is already the order. */
export const nextSort = (now: Sort, key: SortKey): Sort => ({ key, descending: now.key === key && !now.descending });

/** One flat list of the columns' tasks in the given order. Ties keep board order; tasks without a value come last. */
export function sortTasks(columns: BoardColumn[], sort: Sort): TaskSummary[] {
  const rows = columns.flatMap((c, ci) => c.tasks.map((task) => ({ task, ci })));
  const value = (r: (typeof rows)[number]): string | number | null => {
    const t = r.task;
    switch (sort.key) {
      case 'title':
        return t.title.toLowerCase();
      case 'id':
        return Number(t.id.slice(t.id.lastIndexOf('-') + 1));
      case 'column':
        return r.ci;
      case 'priority':
        return PRIORITIES.indexOf(t.priority);
      case 'assignee':
        return t.assignee?.toLowerCase() ?? null;
      case 'due':
        return t.due_date;
    }
  };
  const sign = sort.descending ? -1 : 1;
  // `sort` is stable, and the rows start in board order.
  return rows
    .map((r) => ({ r, v: value(r) }))
    .sort((a, b) => {
      if (a.v === b.v) return 0;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      return (a.v < b.v ? -1 : 1) * sign;
    })
    .map((x) => x.r.task);
}
