import { Title } from '@solidjs/meta';
import { useSearchParams, type RouteDefinition } from '@solidjs/router';
import { For, Show, createMemo } from 'solid-js';

import { CATEGORY_LABEL } from '../components/board/Board';
import { PRIORITY_LABEL } from '../components/board/TaskCard';
import { getProjects, getSession, searchTasks } from '../lib/api';
import { longDate } from '../lib/dates';
import { CATEGORIES, PRIORITIES, type SearchFilters } from '../lib/types';

export const route = {
  preload: () => {
    void getSession();
    void getProjects();
  },
} satisfies RouteDefinition;

const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const FIELDS = ['text', 'project', 'column', 'category', 'assignee', 'label', 'priority', 'updated_since', 'archived', 'cursor'] as const;

export default function Search() {
  const [params, setParams] = useSearchParams();
  const one = (name: (typeof FIELDS)[number]) => {
    const v = params[name];
    return typeof v === 'string' && v.trim() ? v.trim() : undefined;
  };
  // Server function arguments are JSON, so unset filters are left out rather than sent as undefined.
  const filters = createMemo<SearchFilters>(() =>
    compact({
      text: one('text'),
      project: one('project')?.toUpperCase(),
      column: one('column'),
      category: one('category'),
      assignee: one('assignee'),
      label: one('label'),
      priority: one('priority'),
      // A date picked in the form means "from the start of that day".
      updated_since: one('updated_since') ? `${one('updated_since')}T00:00:00Z` : undefined,
      include_archived: one('archived') === '1' ? true : undefined,
      cursor: one('cursor'),
    }),
  );
  const result = createMemo(() => searchTasks(filters()));
  const projectsResult = createMemo(() => getProjects());
  const projects = () => {
    const r = projectsResult();
    return r?.ok ? r.data.projects : [];
  };

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const next: Record<string, string | undefined> = { cursor: undefined };
    for (const f of FIELDS) if (f !== 'cursor') next[f] = String(form.get(f) ?? '').trim() || undefined;
    setParams(next);
    requestAnimationFrame(() => document.getElementById('results')?.focus());
  };

  return (
    <main id="main" class="mx-auto w-full max-w-4xl p-6">
      <Title>Search - Toralane</Title>
      <h1 class="text-2xl font-semibold">Search tasks</h1>
      <form class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={submit}>
        <div class="sm:col-span-2 lg:col-span-3">
          <label class="label" for="s-text">
            Words in the title or description
          </label>
          <input class="field" id="s-text" name="text" type="search" maxlength="200" value={one('text') ?? ''} />
        </div>
        <div>
          <label class="label" for="s-project">
            Project
          </label>
          <select class="field" id="s-project" name="project">
            <option value="">Any project</option>
            <For each={projects()} keyed={(p) => p.key}>
              {(p) => (
                <option value={p().key} selected={p().key === one('project')?.toUpperCase()}>
                  {p().name}
                </option>
              )}
            </For>
          </select>
        </div>
        <div>
          <label class="label" for="s-category">
            Column category
          </label>
          <select class="field" id="s-category" name="category">
            <option value="">Any category</option>
            <For each={CATEGORIES}>
              {(c) => (
                <option value={c} selected={c === one('category')}>
                  {CATEGORY_LABEL[c]}
                </option>
              )}
            </For>
          </select>
        </div>
        <div>
          <label class="label" for="s-column">
            Column name
          </label>
          <input class="field" id="s-column" name="column" maxlength="40" value={one('column') ?? ''} />
        </div>
        <div>
          <label class="label" for="s-assignee">
            Assignee (username, "me" or "none")
          </label>
          <input class="field" id="s-assignee" name="assignee" maxlength="40" value={one('assignee') ?? ''} />
        </div>
        <div>
          <label class="label" for="s-label">
            Label
          </label>
          <input class="field" id="s-label" name="label" maxlength="40" value={one('label') ?? ''} />
        </div>
        <div>
          <label class="label" for="s-priority">
            Priority
          </label>
          <select class="field" id="s-priority" name="priority">
            <option value="">Any priority</option>
            <For each={PRIORITIES}>
              {(p) => (
                <option value={p} selected={p === one('priority')}>
                  {PRIORITY_LABEL[p]}
                </option>
              )}
            </For>
          </select>
        </div>
        <div>
          <label class="label" for="s-since">
            Updated on or after
          </label>
          <input class="field" id="s-since" name="updated_since" type="date" value={one('updated_since') ?? ''} />
        </div>
        <label class="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="archived" value="1" checked={one('archived') === '1'} />
          Include archived tasks
        </label>
        <div class="sm:col-span-2 lg:col-span-3">
          <button class="btn btn-primary" type="submit">
            Search
          </button>
        </div>
      </form>

      <section class="mt-8">
        <h2 id="results" tabindex="-1" class="text-lg font-semibold">
          Results
        </h2>
        <Show
          when={(() => {
            const r = result();
            return r?.ok ? r.data : null;
          })()}
          fallback={
            <p role="alert" class="mt-2 text-danger">
              {(() => {
                const r = result();
                return !r || r.ok ? '' : r.error.message;
              })()}
            </p>
          }
        >
          {(data) => (
            <>
              <p class="mt-1 text-sm text-muted">
                {data().tasks.length === 0
                  ? 'No tasks match.'
                  : `${data().tasks.length}${data().next_cursor ? ' or more' : ''} ${data().tasks.length === 1 ? 'task' : 'tasks'}, most recently updated first.`}
              </p>
              <ul class="mt-3 flex flex-col gap-2">
                <For each={data().tasks} keyed={(t) => t.id}>
                  {(t) => (
                    <li class="card-surface p-3">
                      <h3 class="font-medium">
                        <a class="hover:underline" href={`/p/${t().project}?task=${t().id}`}>
                          {t().title}
                        </a>
                      </h3>
                      <p class="text-sm text-muted">
                        {[
                          t().id,
                          t().column,
                          t().priority === 'none' ? null : `${PRIORITY_LABEL[t().priority]} priority`,
                          t().assignee ? `assigned to ${t().assignee}` : 'unassigned',
                          t().labels.length ? `labels: ${t().labels.join(', ')}` : null,
                          t().due_date ? `due ${longDate(t().due_date!)}` : null,
                          t().blocked_reason ? `blocked: ${t().blocked_reason}` : null,
                          t().archived ? 'archived' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </li>
                  )}
                </For>
              </ul>
              <Show when={data().next_cursor}>
                {(cursor) => (
                  <p class="mt-4">
                    <button class="btn" type="button" onClick={() => setParams({ cursor: cursor() })}>
                      Next page
                    </button>
                  </p>
                )}
              </Show>
            </>
          )}
        </Show>
      </section>
    </main>
  );
}
