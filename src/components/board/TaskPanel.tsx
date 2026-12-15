import { Dialog } from '@kobalte/core/dialog';
import { For, Loading, Show, createMemo, createSignal, onSettled } from 'solid-js';

import { getTask } from '../../lib/api';
import { addComment, archiveTask, moveTask, restoreTask, updateTask } from '../../lib/mutations';
import { PRIORITIES, type BoardData, type TaskDetail } from '../../lib/types';
import { useAnnounce } from '../announcer';
import { Markdown } from '../Markdown';
import { PRIORITY_LABEL } from './TaskCard';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function TaskForm(props: { task: TaskDetail; board: BoardData; onClose: () => void }) {
  const announce = useAnnounce();
  const canWrite = () => props.board.project.access !== 'read' && !props.task.archived;
  const assignable = () => props.board.project.members.filter((m) => m.access !== 'read');

  // Drafts follow the server value until the user types.
  const [title, setTitle] = createSignal(() => props.task.title);
  const [description, setDescription] = createSignal(() => props.task.description);
  const [editing, setEditing] = createSignal(false);
  // Opening and closing the editor removes the control that had focus, so move focus along with it:
  // into the text area, then back to the Edit button. Otherwise it falls to the page body.
  const editDescription = (on: boolean) => {
    setEditing(on);
    requestAnimationFrame(() => document.getElementById(on ? 'tp-desc' : 'tp-desc-edit')?.focus());
  };
  const [blockedColumn, setBlockedColumn] = createSignal<string | null>(null);
  const [confirming, setConfirming] = createSignal(false);

  const save = async (patch: Omit<Parameters<typeof updateTask>[0], 'task'>, what: string) => {
    const res = await updateTask({ task: props.task.id, ...patch });
    if (res.ok) announce(`${props.task.id}: ${what} saved.`);
    else announce(res.error.message, 'error');
    return res.ok;
  };

  const move = async (column: string, blocked_reason?: string) => {
    const target = props.board.columns.find((c) => c.name === column);
    if (target?.category === 'blocked' && !blocked_reason) return setBlockedColumn(column);
    const res = await moveTask({ task: props.task.id, column, blocked_reason });
    setBlockedColumn(null);
    if (res.ok) announce([`Moved ${props.task.id} to ${res.data.task.column}.`, ...res.data.warnings].join(' '));
    else announce(`${props.task.id} was not moved. ${res.error.message}`, 'error');
  };

  const toggleLabel = (name: string, on: boolean) =>
    save({ labels: on ? [...props.task.labels, name] : props.task.labels.filter((l) => l !== name) }, 'labels');

  const comment = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const body = String(new FormData(formEl).get('body') ?? '').trim();
    if (!body) return;
    const res = await addComment({ task: props.task.id, body });
    if (res.ok) {
      formEl.reset();
      announce(`Comment added to ${props.task.id}.`);
    } else announce(res.error.message, 'error');
  };

  const restore = async () => {
    const res = await restoreTask(props.task.id);
    if (res.ok) {
      announce([`${props.task.id} restored to ${res.data.task.column}.`, ...res.data.warnings].join(' '));
      // The Restore button is gone now; don't drop focus back to the top of the page.
      requestAnimationFrame(() => document.getElementById('tp-heading')?.focus());
    } else announce(res.error.message, 'error');
  };

  const archive = async () => {
    const res = await archiveTask(props.task.id);
    if (res.ok) {
      announce(`${props.task.id} archived. A manager or admin can restore it.`);
      props.onClose();
    } else announce(res.error.message, 'error');
  };

  return (
    <div class="flex flex-col gap-5">
      <Show when={props.task.archived}>
        <div class="rounded border border-line p-2 text-sm">
          <p class="text-muted">
            This task is archived and read-only.
            {props.board.project.access === 'manage' ? '' : ' A manager or admin can restore it.'}
          </p>
          <Show when={props.board.project.access === 'manage'}>
            <button type="button" class="btn mt-2" onClick={restore}>
              Restore task
            </button>
          </Show>
        </div>
      </Show>
      <div>
        <label class="label" for="tp-title">
          Title
        </label>
        <input
          class="field text-base font-medium"
          id="tp-title"
          maxlength="200"
          disabled={!canWrite()}
          value={title()}
          onInput={(e) => setTitle(e.currentTarget.value)}
          onChange={() => title().trim() && title() !== props.task.title && save({ title: title() }, 'title')}
        />
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="label" for="tp-column">
            Column
          </label>
          <select class="field" id="tp-column" disabled={!canWrite()} onChange={(e) => move(e.currentTarget.value)}>
            <For each={props.board.columns} keyed={(c) => c.name}>
              {(c) => <option selected={c().name === props.task.column}>{c().name}</option>}
            </For>
          </select>
        </div>
        <div>
          <label class="label" for="tp-assignee">
            Assignee
          </label>
          <select
            class="field"
            id="tp-assignee"
            disabled={!canWrite()}
            onChange={(e) => save({ assignee: e.currentTarget.value || null }, 'assignee')}
          >
            <option value="" selected={!props.task.assignee}>
              Unassigned
            </option>
            <For each={assignable()} keyed={(m) => m.username}>
              {(m) => (
                <option value={m().username} selected={m().username === props.task.assignee}>
                  {m().name} (@{m().username}){m().is_agent ? ' · agent' : ''}
                </option>
              )}
            </For>
          </select>
        </div>
        <div>
          <label class="label" for="tp-priority">
            Priority
          </label>
          <select
            class="field"
            id="tp-priority"
            disabled={!canWrite()}
            onChange={(e) => save({ priority: e.currentTarget.value }, 'priority')}
          >
            <For each={PRIORITIES}>
              {(p) => (
                <option value={p} selected={p === props.task.priority}>
                  {PRIORITY_LABEL[p]}
                </option>
              )}
            </For>
          </select>
        </div>
        <div>
          <label class="label" for="tp-due">
            Due date
          </label>
          <input
            class="field"
            id="tp-due"
            type="date"
            disabled={!canWrite()}
            value={props.task.due_date ?? ''}
            onChange={(e) => save({ due_date: e.currentTarget.value || null }, 'due date')}
          />
        </div>
      </div>

      <Show when={blockedColumn()}>
        {(column) => (
          <form
            class="rounded border border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
              if (reason) void move(column(), reason);
            }}
          >
            <label class="label" for="tp-reason">
              Why is it blocked? (required for {column()})
            </label>
            <div class="flex gap-2">
              <input class="field" id="tp-reason" name="reason" required maxlength="500" autocomplete="off" />
              <button class="btn btn-primary" type="submit">
                Move
              </button>
            </div>
          </form>
        )}
      </Show>
      <Show when={props.task.blocked_reason}>
        <p class="rounded border border-warn p-2 text-sm">
          <strong>Blocked:</strong>
          {` ${props.task.blocked_reason}`}
        </p>
      </Show>

      <Show when={props.board.project.labels.length}>
        <fieldset>
          <legend class="label">Labels</legend>
          <div class="flex flex-wrap gap-x-4 gap-y-1">
            <For each={props.board.project.labels} keyed={(l) => l.name}>
              {(label) => (
                <label class="flex min-h-6 items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    disabled={!canWrite()}
                    checked={props.task.labels.includes(label().name)}
                    onChange={(e) => toggleLabel(label().name, e.currentTarget.checked)}
                  />
                  <span class="chip" data-colour={label().colour}>
                    {label().name}
                  </span>
                </label>
              )}
            </For>
          </div>
        </fieldset>
      </Show>

      <section>
        <div class="flex items-center justify-between">
          <h3 id="tp-desc-h" class="label mb-0">
            Description
          </h3>
          <Show when={canWrite() && !editing()}>
            <button
              id="tp-desc-edit"
              type="button"
              class="btn min-h-7 px-2 text-xs"
              aria-label="Edit description"
              onClick={() => editDescription(true)}
            >
              Edit
            </button>
          </Show>
        </div>
        <Show
          when={editing()}
          fallback={
            <Show when={props.task.description} fallback={<p class="mt-1 text-sm text-muted">No description.</p>}>
              <Markdown class="mt-1" text={props.task.description} />
            </Show>
          }
        >
          <textarea
            id="tp-desc"
            class="field mt-1 font-mono"
            rows="8"
            aria-labelledby="tp-desc-h"
            value={description()}
            onInput={(e) => setDescription(e.currentTarget.value)}
          />
          <div class="mt-2 flex justify-end gap-2">
            <button
              type="button"
              class="btn"
              onClick={() => {
                setDescription(props.task.description);
                editDescription(false);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              class="btn btn-primary"
              onClick={async () => (await save({ description: description() }, 'description')) && editDescription(false)}
            >
              Save description
            </button>
          </div>
        </Show>
      </section>

      <section>
        <h3 class="label">Comments ({props.task.comments.length})</h3>
        <ol class="flex flex-col gap-3">
          <For each={props.task.comments} keyed={(c) => c.id}>
            {(c) => (
              <li class="rounded border border-line p-2.5">
                <p class="mb-1 text-xs text-muted">
                  <strong class="text-ink">@{c().author}</strong>
                  {' · '}
                  <time datetime={c().created_at}>{when(c().created_at)}</time>
                </p>
                <Markdown text={c().body} />
              </li>
            )}
          </For>
        </ol>
        <Show when={canWrite()}>
          <form class="mt-3 flex flex-col gap-2" onSubmit={comment}>
            <label class="sr-only" for="tp-comment">
              Add a comment
            </label>
            <textarea class="field" id="tp-comment" name="body" rows="3" required placeholder="Add a comment (Markdown)" />
            <button class="btn self-end" type="submit">
              Comment
            </button>
          </form>
        </Show>
      </section>

      <footer class="flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
        <span>
          Created by @{props.task.created_by} · updated <time datetime={props.task.updated_at}>{when(props.task.updated_at)}</time> · v
          {props.task.version}
        </span>
        <Show when={canWrite()}>
          <Dialog open={confirming()} onOpenChange={setConfirming}>
            <Dialog.Trigger class="btn btn-danger">Archive</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay class="dialog-overlay" />
              <Dialog.Content class="dialog">
                <Dialog.Title class="text-lg font-semibold">Archive {props.task.id}?</Dialog.Title>
                <Dialog.Description class="mt-1 text-sm text-muted">
                  It leaves the board. Nothing is deleted: a manager or admin can restore it.
                </Dialog.Description>
                <div class="mt-4 flex justify-end gap-2">
                  <button type="button" class="btn" onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                  <button type="button" class="btn btn-danger" onClick={archive}>
                    Archive task
                  </button>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog>
        </Show>
      </footer>
    </div>
  );
}

export function TaskPanel(props: { id: string; board: BoardData; onClose: () => void }) {
  let heading!: HTMLHeadingElement;
  const result = createMemo(() => getTask(props.id));
  onSettled(() => {
    heading.focus();
    // If focus is ever lost to the page body while the panel is open, Escape still closes it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && document.activeElement === document.body) props.onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  return (
    <aside
      class="flex w-full shrink-0 flex-col overflow-y-auto border-l border-line bg-surface p-4 max-md:fixed max-md:inset-0 max-md:z-30 md:w-[26rem]"
      onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && props.onClose()}
    >
      <div class="mb-4 flex items-center justify-between">
        <h2 ref={heading} id="tp-heading" tabindex="-1" class="text-sm font-semibold text-muted">
          Task {props.id}
        </h2>
        <button type="button" class="btn min-h-7 px-2" onClick={() => props.onClose()}>
          Close
        </button>
      </div>
      <Loading fallback={<p class="text-muted">Loading…</p>} on={props.id}>
        <Show
          when={(() => {
            const r = result();
            return r?.ok ? r.data : null;
          })()}
          fallback={
            <p role="alert">
              {(() => {
                const r = result();
                return !r || r.ok ? '' : r.error.message;
              })()}
            </p>
          }
        >
          {(task) => <TaskForm task={task()} board={props.board} onClose={props.onClose} />}
        </Show>
      </Loading>
    </aside>
  );
}
