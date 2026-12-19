import { describe, expect, it } from 'vitest';

import { nextSort, readSort, sortTasks } from './list';
import type { BoardColumn, TaskSummary } from './types';

let n = 0;
const task = (id: string, over: Partial<TaskSummary> = {}): TaskSummary => ({
  id,
  title: `Task ${++n}`,
  column: 'Todo',
  category: 'ready',
  assignee: null,
  priority: 'none',
  labels: [],
  due_date: null,
  blocked_reason: null,
  version: 1,
  ...over,
});
const board = (): BoardColumn[] => [
  {
    name: 'Todo',
    category: 'ready',
    wip_limit: null,
    tasks: [
      task('WEB-10', { title: 'banana', priority: 'low', assignee: 'wes', due_date: '2027-03-01' }),
      task('WEB-2', { title: 'Cherry', priority: 'urgent' }),
    ],
  },
  {
    name: 'Doing',
    category: 'active',
    wip_limit: null,
    tasks: [
      task('WEB-3', { title: 'apple', column: 'Doing', priority: 'low', assignee: 'ada', due_date: '2027-01-15' }),
      task('WEB-1', { title: 'Damson', column: 'Doing', priority: 'high', assignee: 'wes' }),
    ],
  },
];
const ids = (key: Parameters<typeof sortTasks>[1]['key'], descending = false) => sortTasks(board(), { key, descending }).map((t) => t.id);

describe('readSort', () => {
  it('defaults to board order and ignores what it does not know', () => {
    expect(readSort({})).toEqual({ key: 'column', descending: false });
    expect(readSort({ sort: 'colour', dir: 'sideways' })).toEqual({ key: 'column', descending: false });
    expect(readSort({ sort: 'due', dir: 'desc' })).toEqual({ key: 'due', descending: true });
  });
});

describe('nextSort', () => {
  it('sorts a new column ascending and flips the one already sorted by', () => {
    expect(nextSort({ key: 'column', descending: false }, 'title')).toEqual({ key: 'title', descending: false });
    expect(nextSort({ key: 'title', descending: false }, 'title')).toEqual({ key: 'title', descending: true });
    expect(nextSort({ key: 'title', descending: true }, 'title')).toEqual({ key: 'title', descending: false });
  });
});

describe('sortTasks', () => {
  it('by column is the board read left to right, top to bottom', () => {
    expect(ids('column')).toEqual(['WEB-10', 'WEB-2', 'WEB-3', 'WEB-1']);
    expect(ids('column', true)).toEqual(['WEB-3', 'WEB-1', 'WEB-10', 'WEB-2']);
  });

  it('by title ignores case', () => {
    expect(ids('title')).toEqual(['WEB-3', 'WEB-10', 'WEB-2', 'WEB-1']);
    expect(ids('title', true)).toEqual(['WEB-1', 'WEB-2', 'WEB-10', 'WEB-3']);
  });

  it('by id goes by the number, not the text', () => {
    expect(ids('id')).toEqual(['WEB-1', 'WEB-2', 'WEB-3', 'WEB-10']);
  });

  it('by priority runs from none to urgent, and equal ones keep board order', () => {
    expect(ids('priority')).toEqual(['WEB-10', 'WEB-3', 'WEB-1', 'WEB-2']);
    expect(ids('priority', true)).toEqual(['WEB-2', 'WEB-1', 'WEB-10', 'WEB-3']);
  });

  it('by assignee or due date puts tasks without one last, whichever the direction', () => {
    expect(ids('assignee')).toEqual(['WEB-3', 'WEB-10', 'WEB-1', 'WEB-2']);
    expect(ids('assignee', true)).toEqual(['WEB-10', 'WEB-1', 'WEB-3', 'WEB-2']);
    expect(ids('due')).toEqual(['WEB-3', 'WEB-10', 'WEB-2', 'WEB-1']);
    expect(ids('due', true)).toEqual(['WEB-10', 'WEB-3', 'WEB-2', 'WEB-1']);
  });
});
