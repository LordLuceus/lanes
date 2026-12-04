import { Title } from "@solidjs/meta";
import {
  useSearchParams,
  type RouteDefinition,
  type RouteProps,
} from "@solidjs/router";
import { Show, createMemo } from "solid-js";

import { Board } from "../../components/board/Board";
import { TaskPanel } from "../../components/board/TaskPanel";
import { getBoard, getSession } from "../../lib/api";

export const route = {
  preload: ({ params }) => {
    void getSession();
    void getBoard(params.key!);
  },
} satisfies RouteDefinition;

export default function ProjectBoard(props: RouteProps<"/p/:key">) {
  const [search, setSearch] = useSearchParams();
  const result = createMemo(() => getBoard(props.params.key));
  const board = () => {
    const r = result();
    return r?.ok ? r.data : null;
  };
  const selected = () =>
    typeof search.task === "string" ? search.task.toUpperCase() : undefined;
  const close = () => {
    const id = selected();
    setSearch({ task: undefined });
    // Return focus to the card the panel was opened from.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-card-link="${id}"]`)?.focus(),
    );
  };

  return (
    <Show
      when={board()}
      fallback={
        // No result at all means a redirect to sign-in is under way: render nothing.
        <Show when={result()}>
          <main id="main" class="p-6">
            <Title>Project not found - Lanes</Title>
            <h1 class="text-xl font-semibold">Project not found</h1>
            <p class="mt-2 text-muted">
              This project doesn't exist, or you don't have access to it. An
              admin can grant access.
            </p>
            <p class="mt-2">
              <a class="text-accent underline" href="/">
                Back to projects
              </a>
            </p>
          </main>
        </Show>
      }
    >
      {(data) => (
        <div class="flex h-full">
          <main id="main" class="flex min-h-0 min-w-0 flex-1 flex-col">
            <Title>{`${data().project.name} - Lanes`}</Title>
            <div class="px-4 pt-4">
              <h1 class="text-xl font-semibold">
                {`${data().project.name} `}
                <span class="text-sm font-normal text-muted">
                  {data().project.key}
                </span>
              </h1>
              <Show when={data().project.access === "read"}>
                <p class="text-sm text-muted">
                  You have read access: you can look, but not change anything.
                </p>
              </Show>
            </div>
            <Board data={data()} selected={selected()} />
          </main>
          <Show when={selected()}>
            {(id) => <TaskPanel id={id()} board={data()} onClose={close} />}
          </Show>
        </div>
      )}
    </Show>
  );
}
