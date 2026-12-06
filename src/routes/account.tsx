import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { Show, createMemo } from 'solid-js';

import { Tokens } from '../components/Tokens';
import { getSession, getTokens } from '../lib/api';

export const route = {
  preload: () => {
    void getSession();
    void getTokens();
  },
} satisfies RouteDefinition;

export default function Account() {
  const session = createMemo(() => getSession());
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
        <h2 class="text-lg font-semibold">Personal access tokens</h2>
        <p class="mt-1 text-sm text-muted">
          Tokens let agents and scripts act as this account over MCP (<code>/mcp</code>) and the REST API (<code>/api/v1</code>). A token
          carries this account's full permissions.
        </p>
        <Tokens />
      </section>
    </main>
  );
}
