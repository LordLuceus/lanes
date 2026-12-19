import { For } from 'solid-js';

import { ROLES } from '../lib/types';

export function RoleSelect(props: { id: string; value: string }) {
  return (
    <select class="field" id={props.id} name="role" value={props.value}>
      <For each={ROLES}>{(r) => <option selected={r === props.value}>{r}</option>}</For>
    </select>
  );
}
