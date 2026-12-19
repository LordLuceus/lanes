import { For, Show, createMemo, createSignal } from 'solid-js';

import { getTokens } from '../lib/api';
import { plainDate } from '../lib/dates';
import { createToken, revokeToken } from '../lib/mutations';
import type { TokenCreated } from '../lib/types';
import { useAnnounce } from './announcer';

const day = (iso: string | null) => (iso ? plainDate(iso) : 'never');

/** Create, list and revoke personal access tokens: your own, or (for admins) those of `username`. */
export function Tokens(props: { username?: string }) {
  const announce = useAnnounce();
  const result = createMemo(() => (props.username ? getTokens(props.username) : getTokens()));
  const tokens = () => {
    const r = result();
    return r?.ok ? r.data.tokens : [];
  };
  const [created, setCreated] = createSignal<TokenCreated | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const id = () => `token-${props.username ?? 'me'}`;

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const form = new FormData(formEl);
    const res = await createToken({ name: String(form.get('name')), username: props.username, expires_in_days: Number(form.get('days')) });
    if (!res.ok) return setError(res.error.message);
    setError(null);
    setCreated(res.data);
    formEl.reset();
    announce('Token created. Copy it now; it will not be shown again.');
  };
  const revoke = async (tokenId: string, name: string) => {
    const res = await revokeToken(tokenId);
    if (res.ok) {
      if (created()?.id === tokenId) setCreated(null);
      announce(`Token ${name} revoked.`);
    } else announce(res.error.message, 'error');
  };

  return (
    <>
      <form class="mt-3 flex flex-wrap items-end gap-2" onSubmit={submit}>
        <div class="min-w-48 flex-1">
          <label class="label" for={`${id()}-name`}>
            Token name
          </label>
          <input class="field" id={`${id()}-name`} name="name" required maxlength="80" placeholder="e.g. Claude Code" />
        </div>
        <div class="w-28">
          <label class="label" for={`${id()}-days`}>
            Expires in days
          </label>
          <input class="field" id={`${id()}-days`} name="days" type="number" min="1" max="365" value="90" required />
        </div>
        <button class="btn btn-primary" type="submit">
          Create token
        </button>
      </form>
      <Show when={error()}>
        <p role="alert" class="mt-2 text-sm text-danger">
          {error()}
        </p>
      </Show>
      <Show when={created()}>
        {(t) => (
          <div class="card-surface mt-4 p-4" data-testid="new-token">
            <p class="text-sm font-medium">Copy this token now. It won't be shown again.</p>
            <code class="mt-2 block rounded bg-canvas p-2 text-sm break-all select-all">{t().token}</code>
            <For each={t().warnings}>{(w) => <p class="mt-2 text-sm text-warn">Warning: {w}</p>}</For>
          </div>
        )}
      </Show>
      <Show when={tokens().length} fallback={<p class="mt-4 text-sm text-muted">No tokens yet.</p>}>
        <table class="mt-4 w-full text-left text-sm">
          <thead class="text-xs text-muted uppercase">
            <tr>
              <th class="py-1 pr-3" scope="col">
                Token
              </th>
              <th class="py-1 pr-3" scope="col">
                Starts with
              </th>
              <th class="py-1 pr-3" scope="col">
                Expires
              </th>
              <th class="py-1 pr-3" scope="col">
                Last used
              </th>
              <td class="py-1" />
            </tr>
          </thead>
          <tbody>
            <For each={tokens()} keyed={(t) => t.id}>
              {(t) => (
                <tr class="border-t border-line">
                  <th class="py-2 pr-3 font-medium" scope="row">
                    {t().name}
                  </th>
                  <td class="py-2 pr-3">
                    <code>{t().prefix}…</code>
                  </td>
                  <td class="py-2 pr-3">{day(t().expires_at)}</td>
                  <td class="py-2 pr-3">{day(t().last_used_at)}</td>
                  <td class="py-2 text-right">
                    <button type="button" class="btn btn-danger" aria-label={`Revoke ${t().name}`} onClick={() => revoke(t().id, t().name)}>
                      Revoke
                    </button>
                  </td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </Show>
    </>
  );
}
