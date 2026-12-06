import { Loading, Show, createMemo } from 'solid-js';

import { Announcer } from './components/announcer';
import { getSession } from './lib/api';
import { Router } from './router';
import './App.css';

async function signOut() {
  await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  window.location.assign('/login');
}

function Header() {
  const session = createMemo(() => getSession());
  return (
    <header class="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface px-4 py-1.5">
      <a href="/" class="text-lg font-bold tracking-tight">
        Lanes
      </a>
      <Show when={session().me}>
        {(me) => (
          <nav class="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <a href="/" class="hover:underline">
              Projects
            </a>
            <a href="/search" class="hover:underline">
              Search
            </a>
            <Show when={me().can.manage_access}>
              <a href="/people" class="hover:underline">
                People
              </a>
            </Show>
            <span class="flex-1" />
            <a href="/account" class="hover:underline">
              {`${me().name} `}<span class="text-muted">({me().role})</span>
            </a>
            <button type="button" class="btn" onClick={signOut}>
              Sign out
            </button>
          </nav>
        )}
      </Show>
    </header>
  );
}

export default function App() {
  return (
    <Router>
      {(props) => (
        <Announcer>
          <a
            href="#main"
            class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-raised focus:px-3 focus:py-2"
          >
            Skip to content
          </a>
          <div class="flex h-dvh flex-col">
            <Loading fallback={<div class="h-12 border-b border-line bg-surface" />}>
              <Header />
            </Loading>
            {/* Pages scroll here; the board page fills it and scrolls its own regions. */}
            <div class="relative min-h-0 flex-1 overflow-auto">
              <Loading fallback={<main class="p-6 text-muted">Loading…</main>}>{props.children}</Loading>
            </div>
          </div>
        </Announcer>
      )}
    </Router>
  );
}
