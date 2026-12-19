// The filters of a project's board and list. They live in the address (`?assignee=wes&label=Bug`),
// so a filtered view can be reloaded, bookmarked and shared, and they are applied in the browser
// to the tasks the page already holds.
import { PRIORITIES, type TaskSummary } from './types';

export interface TaskFilters {
  /** Words that must all be in the title. */
  text?: string;
  /** One or more task keys, in full ("WEB-12") or by number ("12"), separated by spaces or commas. */
  key?: string;
  /** A username, or "none" for unassigned tasks. */
  assignee?: string;
  label?: string;
  priority?: string;
  /** Whether the task sits in a blocked column. */
  blocked?: boolean;
}

export const FILTER_FIELDS = ['text', 'key', 'assignee', 'label', 'priority', 'blocked'] as const;

/** The filters in an address's query. Values that mean nothing are dropped. */
export function readFilters(params: Record<string, string | string[] | undefined>): TaskFilters {
  const one = (name: string) => {
    const v = params[name];
    return typeof v === 'string' && v.trim() ? v.trim() : undefined;
  };
  const out: TaskFilters = {};
  if (one('text')) out.text = one('text');
  if (one('key')) out.key = one('key');
  if (one('assignee')) out.assignee = one('assignee');
  if (one('label')) out.label = one('label');
  const priority = one('priority');
  if (priority && (PRIORITIES as readonly string[]).includes(priority)) out.priority = priority;
  if (one('blocked') === 'yes') out.blocked = true;
  if (one('blocked') === 'no') out.blocked = false;
  return out;
}

export const activeFilters = (f: TaskFilters) => Object.keys(f).length;

export function matches(task: TaskSummary, f: TaskFilters): boolean {
  if (f.text) {
    const title = task.title.toLowerCase();
    const words = f.text.toLowerCase().split(/\s+/);
    if (!words.every((word) => title.includes(word))) return false;
  }
  if (f.key) {
    // A whole key or a whole number: "1" must not also show 10 to 19.
    const id = task.id.toUpperCase();
    const number = id.slice(id.lastIndexOf('-') + 1);
    const wanted = f.key
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean);
    if (!wanted.some((k) => k === id || k === number)) return false;
  }
  if (f.assignee && (f.assignee === 'none' ? task.assignee !== null : task.assignee !== f.assignee)) return false;
  if (f.label && !task.labels.some((l) => l.toLowerCase() === f.label!.toLowerCase())) return false;
  if (f.priority && task.priority !== f.priority) return false;
  if (f.blocked !== undefined && (task.category === 'blocked') !== f.blocked) return false;
  return true;
}
