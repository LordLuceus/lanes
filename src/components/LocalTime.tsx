import { createSignal, onSettled } from 'solid-js';

import { dateAndTime } from '../lib/dates';

/**
 * A moment in the reader's own time zone. The server can't know that zone, so it writes the time
 * in UTC and says so; the browser replaces it as soon as the page is running.
 */
export function LocalTime(props: { iso: string }) {
  const [local, setLocal] = createSignal(false);
  onSettled(() => {
    setLocal(true);
  });
  return <time datetime={props.iso}>{local() ? dateAndTime(props.iso) : `${dateAndTime(props.iso, 'UTC')} UTC`}</time>;
}
