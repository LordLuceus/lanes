import { describe, expect, it } from 'vitest';

import { activeFilters, matches, readFilters, type TaskFilters } from './filters';
import type { TaskSummary } from './types';

const task = (over: Partial<TaskSummary> = {}): TaskSummary => ({
  id: 'WEB-7',
  title: 'Fix the Login page',
  column: 'Todo',
  category: 'ready',
  assignee: 'wes',
  priority: 'high',
  labels: ['Bug', 'UI'],
  due_date: null,
  blocked_reason: null,
  version: 1,
  ...over,
});

describe('readFilters', () => {
  it('reads the filters it knows from the address and ignores everything else', () => {
    expect(
      readFilters({ text: ' login ', key: ' web-7 ', assignee: 'wes', label: 'Bug', priority: 'high', blocked: 'yes', task: 'WEB-7' }),
    ).toEqual({
      text: 'login',
      key: 'web-7',
      assignee: 'wes',
      label: 'Bug',
      priority: 'high',
      blocked: true,
    });
    expect(readFilters({ blocked: 'no' })).toEqual({ blocked: false });
  });

  it('drops empty and unusable values, so a mistyped address shows every task', () => {
    expect(readFilters({ text: '  ', assignee: '', priority: 'enormous', blocked: 'maybe', label: ['a', 'b'] })).toEqual({});
  });
});

describe('activeFilters', () => {
  it('counts the filters in use', () => {
    expect(activeFilters({})).toBe(0);
    expect(activeFilters({ text: 'a', blocked: false })).toBe(2);
  });
});

describe('matches', () => {
  const yes = (f: TaskFilters, over?: Partial<TaskSummary>) => expect(matches(task(over), f)).toBe(true);
  const no = (f: TaskFilters, over?: Partial<TaskSummary>) => expect(matches(task(over), f)).toBe(false);

  it('lets every task through when nothing is set', () => yes({}));

  it('finds every word of the text in the title, whatever the case or order', () => {
    yes({ text: 'login' });
    yes({ text: 'PAGE fix' });
    no({ text: 'login signup' });
    // The key has a filter of its own.
    no({ text: 'web-7' });
  });

  it('matches the task key in full or by its number alone, never by a part of it', () => {
    yes({ key: 'WEB-7' });
    yes({ key: 'web-7' });
    yes({ key: '7' });
    no({ key: 'WEB-70' });
    no({ key: '70' });
    no({ key: 'WEB' });
    no({ key: 'API-7' });
    yes({ key: '7' }, { id: 'WEB-7' });
    no({ key: '7' }, { id: 'WEB-17' });
  });

  it('takes several keys, separated by spaces or commas, and shows any of them', () => {
    yes({ key: '3, 7' });
    yes({ key: 'web-3 WEB-7,9' });
    no({ key: '3, 9' });
    no({ key: ' , ' });
  });

  it('matches the assignee by username, and "none" means unassigned', () => {
    yes({ assignee: 'wes' });
    no({ assignee: 'rita' });
    no({ assignee: 'none' });
    yes({ assignee: 'none' }, { assignee: null });
  });

  it('matches one label, whatever its case', () => {
    yes({ label: 'bug' });
    no({ label: 'Docs' });
  });

  it('matches the priority exactly, including none', () => {
    yes({ priority: 'high' });
    no({ priority: 'none' });
    yes({ priority: 'none' }, { priority: 'none' });
  });

  it('blocked means sitting in a blocked column', () => {
    no({ blocked: true });
    yes({ blocked: false });
    yes({ blocked: true }, { category: 'blocked', blocked_reason: 'Vendor' });
    no({ blocked: false }, { category: 'blocked', blocked_reason: 'Vendor' });
  });

  it('needs every filter to match', () => {
    yes({ text: 'login', assignee: 'wes', label: 'UI', priority: 'high', blocked: false });
    no({ text: 'login', assignee: 'wes', label: 'UI', priority: 'low', blocked: false });
  });
});
