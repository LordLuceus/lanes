// A polite live region for moves, saves and errors (SPEC §9), plus a
// visible toast for the same message so sighted users get it too.
import { useLocation } from '@solidjs/router';
import { Show, createContext, createEffect, createSignal, useContext, type ParentProps } from 'solid-js';

interface Announcement {
  text: string;
  kind: 'info' | 'error';
}
type Announce = (text: string, kind?: Announcement['kind']) => void;

const AnnouncerContext = createContext<Announce>();
export const useAnnounce = () => useContext(AnnouncerContext);

/** Awaits a write and announces its outcome: `done` on success, the server's message on failure. */
export function useReport() {
  const announce = useAnnounce();
  return async (write: Promise<{ ok: true } | { ok: false; error: { message: string } }>, done: string) => {
    const res = await write;
    if (res.ok) announce(done);
    else announce(res.error.message, 'error');
    return res.ok;
  };
}

/**
 * Announces the new page's title after a client-side navigation, as a full
 * page load would. The router has no announcer of its own. Titles arrive
 * with the page's data, so this waits for the title to change and settle.
 * Changes to the query string alone (opening a task) are not navigations.
 */
function RouteAnnouncer() {
  const location = useLocation();
  const [title, setTitle] = createSignal('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | undefined;
  let current: string | undefined;
  let shown = '';
  createEffect(
    () => location.pathname,
    (path) => {
      const previous = current;
      current = path;
      if (previous === undefined) {
        shown = document.title; // The first render is a real page load: the browser announces it.
        return;
      }
      if (previous === path) return; // The effect can re-run without the path changing.
      const say = () => {
        observer?.disconnect();
        shown = document.title;
        setTitle(shown);
      };
      const settle = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(say, ms);
      };
      // The title may already have changed by now, or change once the page's data arrives.
      observer?.disconnect();
      observer = new MutationObserver(() => document.title !== shown && settle(150));
      observer.observe(document.head, { childList: true, subtree: true, characterData: true });
      settle(document.title !== shown ? 150 : 2000);
    },
  );
  return (
    <p role="status" class="sr-only" data-testid="route-announcer">
      {title()}
    </p>
  );
}

export function Announcer(props: ParentProps) {
  const [current, setCurrent] = createSignal<Announcement | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const announce: Announce = (text, kind = 'info') => {
    clearTimeout(timer);
    setCurrent({ text, kind });
    timer = setTimeout(() => setCurrent(null), kind === 'error' ? 10_000 : 5_000);
  };
  return (
    <AnnouncerContext value={announce}>
      {props.children}
      <RouteAnnouncer />
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="announcer"
        class="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
      >
        <Show when={current()}>
          {(a) => (
            <p
              class={[
                'pointer-events-auto max-w-xl rounded-md border bg-raised px-4 py-2 text-sm shadow-lg',
                a().kind === 'error' ? 'border-danger text-danger' : 'border-line text-ink',
              ]}
            >
              <Show when={a().kind === 'error'}>
                <strong>Error: </strong>
              </Show>
              {a().text}
            </p>
          )}
        </Show>
      </div>
    </AnnouncerContext>
  );
}
