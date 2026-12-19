// The "Move to…" menu of a task: the non-drag way to change its column or its place in the column.
// Cards on the board and rows in the list both have one.
import { DropdownMenu } from '@kobalte/core/dropdown-menu';
import { For, Show } from 'solid-js';

import type { BoardColumn, TaskSummary } from '../../lib/types';

export type Placement = { position?: 'top' | 'bottom'; before?: string; after?: string };

export function MoveMenu(props: {
  task: TaskSummary;
  /** The columns as shown: Up and Down go by the tasks that are visible. */
  columns: BoardColumn[];
  onMove: (column: string, place: Placement) => void;
}) {
  // The tasks directly above and below this one in its column, if any.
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
  return (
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
                <DropdownMenu.Item class="menu-item" disabled={col().name === props.task.column} onSelect={() => choose(col().name, {})}>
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
  );
}
