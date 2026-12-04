// A polite live region for moves, saves and errors (SPEC §9), plus a
// visible toast for the same message so sighted users get it too.
import { Show, createContext, createSignal, useContext, type ParentProps } from 'solid-js';

interface Announcement {
  text: string;
  kind: 'info' | 'error';
}
type Announce = (text: string, kind?: Announcement['kind']) => void;

const AnnouncerContext = createContext<Announce>();
export const useAnnounce = () => useContext(AnnouncerContext);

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
