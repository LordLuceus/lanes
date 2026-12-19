import { DropdownMenu } from '@kobalte/core/dropdown-menu';
import { Draggable, Droppable, type DragDropManager } from '@dnd-kit/dom';
import { useLocation } from '@solidjs/router';
import { For, Show, createEffect } from 'solid-js';

import { longDate, shortDate } from '../../lib/dates';
import type { BoardColumn, BoardData, TaskSummary } from '../../lib/types';

export type Placement = { position?: 'top' | 'bottom'; before?: string; after?: string };

export const PRIORITY_LABEL: Record<string, string> = {
  none: 'No priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};
// Shape as well as text, so priority never depends on colour (SPEC §9).
const PRIORITY_ICON: Record<string, string> = { low: '▽', medium: '◇', high: '△', urgent: '▲' };

export function PriorityBadge(props: { priority: string }) {
  return (
    <Show when={props.priority !== 'none'}>
      <li
        class={[
          'chip border-line',
          {
            'text-danger': props.priority === 'urgent',
            'text-warn': props.priority === 'high',
            'text-muted': props.priority === 'low' || props.priority === 'medium',
          },
        ]}
      >
        <span aria-hidden="true">{PRIORITY_ICON[props.priority]}</span>
        {PRIORITY_LABEL[props.priority]}
      </li>
    </Show>
  );
}

export function LabelChip(props: { name: string; colour?: string }) {
  return (
    <li class="chip" data-colour={props.colour ?? 'grey'}>
      {props.name}
    </li>
  );
}

export function TaskCard(props: {
  task: TaskSummary;
  project: BoardData['project'];
  columns: BoardColumn[];
  manager: DragDropManager | undefined;
  selected: boolean;
  canWrite: boolean;
  dropBefore: boolean;
  onMove: (column: string, place: Placement) => void;
}) {
  let el!: HTMLLIElement;
  // Opening a task keeps the rest of the address: the filters stay on.
  const location = useLocation();
  const taskHref = () => {
    const query = new URLSearchParams(location.search);
    query.set('task', props.task.id);
    return `?${query}`;
  };
  const colourOf = (name: string) => props.project.labels.find((l) => l.name === name)?.colour;
  // The cards directly above and below this one in its column, if any.
  const neighbour = (step: -1 | 1) => {
    const tasks = props.columns.find((c) => c.name === props.task.column)?.tasks ?? [];
    const i = tasks.findIndex((t) => t.id === props.task.id);
    return i < 0 ? undefined : tasks[i + step];
  };
  const above = () => neighbour(-1);
  const below = () => neighbour(1);
  // A move chosen in the menu waits until the menu has closed and put focus back on its button.
  // Moving at once would race it: the board's own focus (the moved card, or the "why is it blocked"
  // dialog) could land first and then be taken away again.
  let chosen: { column: string; place: Placement } | undefined;
  const moveNow = () => {
    const move = chosen;
    chosen = undefined;
    if (move) props.onMove(move.column, move.place);
  };
  const choose = (column: string, place: Placement) => {
    chosen = { column, place };
    // In case the menu never reports that it closed.
    setTimeout(moveNow, 500);
  };
  const assigneeIsAgent = () => props.project.members.some((m) => m.username === props.task.assignee && m.is_agent);

  // Register with the drag-and-drop manager once it exists (client only).
  createEffect(
    () => [props.manager, props.task.id, props.canWrite] as const,
    ([manager, id, canWrite]) => {
      if (!manager) return;
      const droppable = new Droppable({ id: `card:${id}`, element: el, data: { task: id } }, manager);
      const draggable = canWrite ? new Draggable({ id, element: el, data: { task: id } }, manager) : null;
      return () => {
        draggable?.destroy();
        droppable.destroy();
      };
    },
  );

  return (
    <li
      ref={el}
      data-task={props.task.id}
      class={['card-surface relative p-2.5 text-sm', { 'ring-2 ring-accent': props.selected, 'cursor-grab': props.canWrite }]}
    >
      <Show when={props.dropBefore}>
        <span aria-hidden="true" class="absolute inset-x-0 -top-1.5 h-1 rounded bg-accent" />
      </Show>
      <div class="flex items-start justify-between gap-2">
        {/* Only the title is the heading, so jumping by heading stays terse. The id follows it in
            reading order and is shown above it. */}
        <div class="flex min-w-0 flex-1 flex-col">
          <h3 class="font-medium break-words">
            <a href={taskHref()} noscroll draggable="false" data-card-link={props.task.id} class="hover:underline">
              {props.task.title}
            </a>
          </h3>
          <p class="order-first text-xs font-semibold text-muted">{props.task.id}</p>
          {/* One line on the card; the full reason is in the task panel (and is what screen readers read). */}
          <Show when={props.task.blocked_reason}>
            <p class="mt-1 truncate text-xs text-warn">Blocked: {props.task.blocked_reason}</p>
          </Show>
        </div>
        <Show when={props.canWrite}>
          <DropdownMenu>
            <DropdownMenu.Trigger class="btn min-h-6 min-w-6 px-1" aria-label={`Move ${props.task.id} to…`}>
              <span aria-hidden="true">⇄</span>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content class="menu" onCloseAutoFocus={() => queueMicrotask(moveNow)}>
                <DropdownMenu.Group>
                  <DropdownMenu.GroupLabel class="px-2 py-1 text-xs font-semibold text-muted">Move to…</DropdownMenu.GroupLabel>
                  <For each={props.columns} keyed={(c) => c.name}>
                    {(col) => (
                      <DropdownMenu.Item
                        class="menu-item"
                        disabled={col().name === props.task.column}
                        onSelect={() => choose(col().name, {})}
                      >
                        {/* The space is inside the string so the name reads "Todo current", not "Todocurrent". */}
                        {`${col().name} `}
                        <Show when={col().name === props.task.column}>
                          <span class="text-xs">current</span>
                        </Show>
                      </DropdownMenu.Item>
                    )}
                  </For>
                </DropdownMenu.Group>
                {/* Only the moves that would change something: none of "top" or "up" on the first card,
                    none of "down" or "bottom" on the last. */}
                <Show when={above() || below()}>
                  <DropdownMenu.Separator class="my-1 border-line" />
                </Show>
                <Show when={above()}>
                  {(other) => (
                    <>
                      <DropdownMenu.Item class="menu-item" onSelect={() => choose(props.task.column, { position: 'top' })}>
                        Top of column
                      </DropdownMenu.Item>
                      <DropdownMenu.Item class="menu-item" onSelect={() => choose(props.task.column, { before: other().id })}>
                        Up
                      </DropdownMenu.Item>
                    </>
                  )}
                </Show>
                <Show when={below()}>
                  {(other) => (
                    <>
                      <DropdownMenu.Item class="menu-item" onSelect={() => choose(props.task.column, { after: other().id })}>
                        Down
                      </DropdownMenu.Item>
                      <DropdownMenu.Item class="menu-item" onSelect={() => choose(props.task.column, { position: 'bottom' })}>
                        Bottom of column
                      </DropdownMenu.Item>
                    </>
                  )}
                </Show>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu>
        </Show>
      </div>
      {/* A list, so screen readers read each chip as its own item instead of one run-together line. */}
      <ul class="mt-2 flex flex-wrap items-center gap-1.5 empty:hidden">
        <PriorityBadge priority={props.task.priority} />
        <For each={props.task.labels}>{(name) => <LabelChip name={name} colour={colourOf(name)} />}</For>
        <Show when={props.task.due_date}>
          {(due) => (
            <li class="chip border-line text-muted">
              {/* Read in full, shown briefly: there is little room on a card. */}
              <span class="sr-only">{`Due ${longDate(due())}`}</span>
              <span aria-hidden="true">{`Due ${shortDate(due())}`}</span>
            </li>
          )}
        </Show>
        <Show when={props.task.assignee}>
          <li class="chip ml-auto border-line">
            {/* One complete phrase for screen readers: adjacent inline fragments lose their spaces. */}
            <span class="sr-only">{`Assigned to ${props.task.assignee}${assigneeIsAgent() ? ' (agent)' : ''}`}</span>
            <span aria-hidden="true">@{props.task.assignee}</span>
            <Show when={assigneeIsAgent()}>
              <span aria-hidden="true" class="rounded bg-line px-1 text-[0.65rem] font-semibold uppercase">
                agent
              </span>
            </Show>
          </li>
        </Show>
      </ul>
    </li>
  );
}
