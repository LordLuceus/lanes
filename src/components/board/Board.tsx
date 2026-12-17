import { Dialog } from '@kobalte/core/dialog';
import { Accessibility, DragDropManager, Droppable, PointerSensor, defaultPreset } from '@dnd-kit/dom';
import { For, Show, action, createEffect, createOptimisticStore, createSignal, flush, onSettled, snapshot } from 'solid-js';

import { moveTask, type Result } from '../../lib/api';
import { attempt, createTask } from '../../lib/mutations';
import type { BoardColumn, BoardData, TaskSummary, TaskWriteResult } from '../../lib/types';
import { useAnnounce } from '../announcer';
import { TaskCard, type Placement } from './TaskCard';

export const CATEGORY_LABEL: Record<string, string> = {
  backlog: 'Backlog',
  ready: 'Ready',
  active: 'Active',
  blocked: 'Blocked',
  review: 'Review',
  done: 'Done',
  cancelled: 'Cancelled',
};

interface PendingMove {
  task: TaskSummary;
  column: string;
  place: Placement;
}

/** A new task waiting for its blocked reason; `done` tells the column's form whether it was created. */
interface PendingAdd {
  title: string;
  column: string;
  done: (created: boolean) => void;
}

const addBoxId = (column: string) => `col-${column.replace(/\W+/g, '-')}-add`;

function Column(props: {
  column: BoardColumn;
  manager: DragDropManager | undefined;
  canWrite: boolean;
  dropAtEnd: boolean;
  children: unknown;
  onAdd: (title: string) => Promise<boolean>;
}) {
  let list!: HTMLOListElement;
  createEffect(
    () => [props.manager, props.column.name] as const,
    ([manager, name]) => {
      if (!manager) return;
      const droppable = new Droppable({ id: `col:${name}`, element: list, data: { column: name }, collisionPriority: 0 }, manager);
      return () => droppable.destroy();
    },
  );
  const over = () => props.column.wip_limit !== null && props.column.tasks.length > props.column.wip_limit;
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const input = (e.currentTarget as HTMLFormElement).elements.namedItem('title') as HTMLInputElement;
    const title = input.value.trim();
    if (title && (await props.onAdd(title))) input.value = '';
  };
  const summary = () => {
    const n = props.column.tasks.length;
    const count = props.column.wip_limit === null ? `${n} ${n === 1 ? 'task' : 'tasks'}` : `${n} of ${props.column.wip_limit} tasks`;
    return `Category: ${CATEGORY_LABEL[props.column.category]}, ${count}${over() ? ', over WIP limit' : ''}`;
  };
  return (
    // Columns share the board's width: they shrink to 13rem, so six fit a 1080p screen even with
    // the task panel open, and never grow past 18rem. Phones keep one wide column in view.
    <section
      data-column={props.column.name}
      class="flex max-h-full max-w-72 min-w-[min(18rem,85vw)] flex-1 basis-0 flex-col rounded-lg bg-lane md:min-w-52"
    >
      <header class="flex items-baseline justify-between gap-2 px-3 pt-2.5 pb-1.5">
        <h2 class="min-w-0 font-semibold">{props.column.name}</h2>
        <p class="shrink-0 text-xs whitespace-nowrap text-muted">
          {/* One complete phrase for screen readers: adjacent inline fragments lose their spaces. */}
          <span class="sr-only">{summary()}</span>
          <span aria-hidden="true">
            {CATEGORY_LABEL[props.column.category]} ·{' '}
            <span class={{ 'font-semibold text-warn': over() }}>
              {props.column.tasks.length}
              <Show when={props.column.wip_limit !== null}> of {props.column.wip_limit}</Show>
              <Show when={over()}> (over WIP limit)</Show>
            </span>
          </span>
        </p>
      </header>
      <ol ref={list} class="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pt-1 pb-6">
        {props.children as never}
        <Show when={props.dropAtEnd}>
          <li aria-hidden="true" class="h-1 rounded bg-accent" />
        </Show>
      </ol>
      {/* Fades out a card cut off by the bottom edge, as a hint that the list scrolls. At the end
          of the list it only covers the list's bottom padding, so nothing looks faded there. */}
      <div
        aria-hidden="true"
        class="pointer-events-none relative -mt-6 h-6 shrink-0 rounded-b-lg bg-linear-to-t from-lane to-transparent"
      />
      <Show when={props.canWrite}>
        <form class="px-2 pb-2" onSubmit={submit}>
          <label class="sr-only" for={addBoxId(props.column.name)}>
            Add a task to {props.column.name}
          </label>
          <input
            class="field"
            id={addBoxId(props.column.name)}
            name="title"
            maxlength="200"
            placeholder="+ Add a task"
            autocomplete="off"
          />
        </form>
      </Show>
    </section>
  );
}

export function Board(props: { data: BoardData; selected: string | undefined }) {
  const announce = useAnnounce();
  const canWrite = () => props.data.project.access !== 'read';

  // The board as shown: server state plus optimistic moves, which revert on
  // their own if the write fails (SPEC §10, §14.1).
  const [columns, setColumns] = createOptimisticStore<BoardColumn[]>(() => props.data.columns, []);

  const [reasonFor, setReasonFor] = createSignal<PendingMove | PendingAdd | null>(null);
  const [drop, setDrop] = createSignal<{ column: string; before: string | null } | null>(null);
  const [manager, setManager] = createSignal<DragDropManager>();

  // Moving a card re-creates its element, so focus is put back on it once the
  // new one exists (and after any menu has finished restoring focus).
  const focusCard = (id: string) =>
    setTimeout(() => {
      // A move into a blocked column asks for a reason first: leave focus in that dialog.
      if (!reasonFor()) document.querySelector<HTMLElement>(`[data-card-link="${id}"]`)?.focus();
    }, 60);
  // Where focus goes when the reason dialog closes: the card being moved, or the box a new title was typed in.
  let afterReason = () => {};

  const runMove = action(function* (task: TaskSummary, column: string, place: Placement, blocked_reason?: string) {
    setColumns((cols) => {
      const target = cols.find((c) => c.name === column);
      if (!target) return;
      for (const c of cols) {
        const i = c.tasks.findIndex((t) => t.id === task.id);
        if (i >= 0) c.tasks.splice(i, 1);
      }
      const anchor = place.before ?? place.after;
      let at = place.position === 'top' ? 0 : target.tasks.length;
      if (anchor) {
        const i = target.tasks.findIndex((t) => t.id === anchor);
        if (i >= 0) at = place.before ? i : i + 1;
      }
      target.tasks.splice(at, 0, {
        ...task,
        column: target.name,
        category: target.category,
        blocked_reason: target.category === 'blocked' ? (blocked_reason ?? task.blocked_reason) : null,
      });
    });
    const res: Result<TaskWriteResult> = yield attempt(moveTask, { task: task.id, column, ...place, blocked_reason });
    if (res.ok) {
      const what = task.column === column ? `Reordered ${task.id} in ${column}.` : `Moved ${task.id} to ${res.data.task.column}.`;
      announce([what, ...res.data.warnings].join(' '));
    } else {
      // A refused move returns the card and announces the reason (SPEC §9).
      announce(`${task.id} was not moved. ${res.error.message}`, 'error');
    }
  });

  /** Entry point for every way of moving a card: drag, menu, keyboard, panel. */
  const move = (task: TaskSummary, column: string, place: Placement = {}) => {
    const plain = snapshot(task) as TaskSummary;
    const target = columns.find((c) => c.name === column);
    if (!target) return;
    if (target.category === 'blocked' && plain.column !== column) {
      afterReason = () => focusCard(plain.id);
      setReasonFor({ task: plain, column, place });
      return;
    }
    void runMove(plain, column, place);
  };

  const addTask = async (column: string, title: string, blocked_reason?: string): Promise<boolean> => {
    if (!blocked_reason && columns.find((c) => c.name === column)?.category === 'blocked') {
      afterReason = () => document.getElementById(addBoxId(column))?.focus();
      return new Promise((done) => setReasonFor({ title, column, done }));
    }
    const res = await createTask({ project: props.data.project.key, title, column, blocked_reason });
    if (res.ok) announce([`Created ${res.data.task.id} in ${column}.`, ...res.data.warnings].join(' '));
    else announce(res.error.message, 'error');
    return res.ok;
  };

  // --- Drag and drop (pointer and keyboard sensors; the Move menu and the
  // shortcuts below are the non-drag equivalents) -----------------------------
  onSettled(() => {
    // Pointer dragging only: keyboard and screen-reader users move cards with
    // the Move menu and Shift+arrow shortcuts, so cards keep their list
    // semantics instead of becoming `role=button` drag handles.
    const m = new DragDropManager({
      sensors: [
        // Cards drag from anywhere, including the title link (a click without
        // movement still opens the task); only the Move button is excluded.
        PointerSensor.configure({
          preventActivation: (event) => event.target instanceof Element && event.target.closest('button') !== null,
        }),
      ],
      plugins: defaultPreset.plugins.filter((p) => p !== Accessibility),
    });
    const hint = () => {
      const { source, target, position } = m.dragOperation;
      if (!source || !target) return null;
      const data = target.data as { task?: string; column?: string };
      if (data.column) return { column: data.column, before: null };
      const col = columns.find((c) => c.tasks.some((t) => t.id === data.task));
      if (!col || !data.task) return null;
      const rect = (target as Droppable).element!.getBoundingClientRect();
      if (position.current.y < rect.top + rect.height / 2) return { column: col.name, before: data.task };
      const next = col.tasks[col.tasks.findIndex((t) => t.id === data.task) + 1];
      return { column: col.name, before: next?.id ?? null };
    };
    const update = () => setDrop(hint());
    m.monitor.addEventListener('dragmove', update);
    m.monitor.addEventListener('dragover', update);
    m.monitor.addEventListener('dragend', (event) => {
      const where = hint();
      setDrop(null);
      const id = String(event.operation.source?.id ?? '');
      const from = columns.find((c) => c.tasks.some((t) => t.id === id));
      const task = from?.tasks.find((t) => t.id === id);
      if (event.canceled || !where || !task || !from) return;
      // Dropping a card where it already is changes nothing.
      const next = from.tasks[from.tasks.indexOf(task) + 1]?.id ?? null;
      if (where.column === from.name && (where.before === id || where.before === next)) return;
      move(task, where.column, where.before ? { before: where.before } : { position: 'bottom' });
    });
    setManager(m);
    return () => m.destroy();
  });

  // --- Keyboard: arrows walk the board, Shift+arrows move the focused card ---
  const onKeyDown = (e: KeyboardEvent) => {
    const link = (e.target as HTMLElement).closest<HTMLElement>('[data-card-link]');
    if (!link || !e.key.startsWith('Arrow') || e.altKey || e.ctrlKey || e.metaKey) return;
    const id = link.dataset.cardLink!;
    const ci = columns.findIndex((c) => c.tasks.some((t) => t.id === id));
    if (ci < 0) return;
    const col = columns[ci];
    const ti = col.tasks.findIndex((t) => t.id === id);
    const task = col.tasks[ti];
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    e.preventDefault();
    if (e.shiftKey) {
      if (!canWrite()) return;
      if (vertical) {
        const other = col.tasks[ti + dir];
        if (!other) return;
        move(task, col.name, dir < 0 ? { before: other.id } : { after: other.id });
      } else {
        const dest = columns[ci + dir];
        if (!dest) return;
        move(task, dest.name, {});
      }
      flush();
      focusCard(id);
      return;
    }
    if (vertical) {
      const other = col.tasks[ti + dir];
      if (other) focusCard(other.id);
      return;
    }
    for (let i = ci + dir; i >= 0 && i < columns.length; i += dir) {
      const tasks = columns[i].tasks;
      if (tasks.length) return void focusCard(tasks[Math.min(ti, tasks.length - 1)].id);
    }
  };

  const submitReason = (e: SubmitEvent) => {
    e.preventDefault();
    const pending = reasonFor();
    const reason = String(new FormData(e.currentTarget as HTMLFormElement).get('reason') ?? '').trim();
    if (!pending || !reason) return;
    setReasonFor(null);
    if ('task' in pending) void runMove(pending.task, pending.column, pending.place, reason);
    else void addTask(pending.column, pending.title, reason).then(pending.done);
  };
  const cancelReason = () => {
    const pending = reasonFor();
    setReasonFor(null);
    // The column's form keeps the title that was typed.
    if (pending && 'done' in pending) pending.done(false);
  };
  const reasonSubject = () => {
    const pending = reasonFor();
    return pending && ('task' in pending ? pending.task.id : `"${pending.title}"`);
  };
  const addingBlocked = () => {
    const pending = reasonFor();
    return pending !== null && 'title' in pending;
  };

  return (
    <>
      <p class="sr-only">
        Use the arrow keys to move between cards. Hold Shift with an arrow key to move the focused card, or use its Move menu.
      </p>
      <div class="relative flex min-h-0 flex-1 items-start gap-3 overflow-auto p-4" onKeyDown={onKeyDown}>
        <For each={columns}>
          {(column) => (
            <Column
              column={column}
              manager={manager()}
              canWrite={canWrite()}
              dropAtEnd={drop()?.column === column.name && drop()?.before === null}
              onAdd={(title) => addTask(column.name, title)}
            >
              <For each={column.tasks}>
                {(task) => (
                  <TaskCard
                    task={task}
                    project={props.data.project}
                    columns={columns}
                    manager={manager()}
                    selected={props.selected === task.id}
                    canWrite={canWrite()}
                    dropBefore={drop()?.before === task.id}
                    onMove={(col, place) => {
                      // The reason dialog has to wait until the closing menu has put focus back on its button.
                      if (col !== task.column && columns.find((c) => c.name === col)?.category === 'blocked') {
                        setTimeout(() => move(task, col, place), 60);
                        return;
                      }
                      move(task, col, place);
                      focusCard(task.id);
                    }}
                  />
                )}
              </For>
            </Column>
          )}
        </For>
      </div>

      <Dialog open={reasonFor() !== null} onOpenChange={(open) => !open && cancelReason()}>
        <Dialog.Portal>
          <Dialog.Overlay class="dialog-overlay" />
          <Dialog.Content
            class="dialog"
            onCloseAutoFocus={(e: Event) => {
              e.preventDefault();
              afterReason();
            }}
          >
            <Dialog.Title class="text-lg font-semibold break-words">Why is {reasonSubject()} blocked?</Dialog.Title>
            <Dialog.Description class="mt-1 text-sm text-muted">
              A task in {reasonFor()?.column} needs a reason, so others know what it is waiting for.
            </Dialog.Description>
            <form class="mt-4 flex flex-col gap-3" onSubmit={submitReason}>
              <label class="label" for="blocked-reason">
                Blocked reason
              </label>
              <input class="field" id="blocked-reason" name="reason" required maxlength="500" autocomplete="off" />
              <div class="flex justify-end gap-2">
                <button type="button" class="btn" onClick={cancelReason}>
                  Cancel
                </button>
                <button class="btn btn-primary" type="submit">
                  {addingBlocked() ? 'Add task' : 'Move task'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog>
    </>
  );
}
