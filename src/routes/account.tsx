import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { For, Show, createMemo, createSignal } from 'solid-js';

import { useAnnounce } from '../components/announcer';
import { getSession, getTokens } from '../lib/api';
import { createToken, revokeToken } from '../lib/mutations';
import type { TokenCreated } from '../lib/types';

export const route = {
  preload: () => {
    void getSession();
    void getTokens();
  },
} satisfies RouteDefinition;

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : 'never');

export default function Account() {
  const announce = useAnnounce();
  const session = createMemo(() => getSession());
  const result = createMemo(() => getTokens());
  const tokens = () => {
    const r = result();
    return r?.ok ? r.data.tokens : [];
  };
  const [created, setCreated] = createSignal<TokenCreated | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const res = await createToken({ name: String(new FormData(formEl).get('name')) });
    if (!res.ok) return setError(res.error.message);
    setError(null);
    setCreated(res.data);
    formEl.reset();
    announce('Token created. Copy it now; it will not be shown again.');
  };
  const revoke = async (id: string, name: string) => {
    const res = await revokeToken(id);
    if (res.ok) {
      if (created()?.id === id) setCreated(null);
      announce(`Token ${name} revoked.`);
    } else announce(res.error.message, 'error');
  };

  return (
    <main id="main" class="mx-auto w-full max-w-3xl p-6">
      <Title>Account - Lanes</Title>
      <h1 class="text-2xl font-semibold">Account</h1>
      <Show when={session().me}>
        {(me) => (
          <p class="mt-1 text-muted">
            {me().name} · @{me().username} · {me().role}
          </p>
        )}
      </Show>

      <section class="mt-8">
        <h2 class="text-lg font-semibold">
          Personal access tokens
        </h2>
        <p class="mt-1 text-sm text-muted">
          Tokens let agents and scripts act as this account over MCP (<code>/mcp</code>) and the REST API (<code>/api/v1</code>). A token
          carries this account's full permissions and expires after 90 days.
        </p>
        <form class="mt-4 flex flex-wrap items-end gap-2" onSubmit={submit}>
          <div class="min-w-48 flex-1">
            <label class="label" for="token-name">
              Token name
            </label>
            <input class="field" id="token-name" name="name" required maxlength="80" placeholder="e.g. Claude Code" />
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
        <table class="mt-6 w-full text-left text-sm">
          <caption class="sr-only">Active tokens</caption>
          <thead class="text-xs text-muted uppercase">
            <tr>
              <th class="py-1 pr-3" scope="col">Name</th>
              <th class="py-1 pr-3" scope="col">Starts with</th>
              <th class="py-1 pr-3" scope="col">Expires</th>
              <th class="py-1 pr-3" scope="col">Last used</th>
              <th class="py-1" scope="col">
                <span class="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <For each={tokens()} keyed={(t) => t.id} fallback={<tr><td colspan="5" class="py-3 text-muted">No tokens yet.</td></tr>}>
              {(t) => (
                <tr class="border-t border-line">
                  <th class="py-2 pr-3 font-medium" scope="row">{t().name}</th>
                  <td class="py-2 pr-3"><code>{t().prefix}…</code></td>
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
      </section>
    </main>
  );
}
