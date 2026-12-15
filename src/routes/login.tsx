import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { Show, createMemo, createSignal } from 'solid-js';

import { getSession, setupAdmin } from '../lib/api';

export const route = {
  preload: () => void getSession(),
} satisfies RouteDefinition;

async function signIn(email: string, password: string): Promise<string | null> {
  const res = await fetch('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.ok) return null;
  return res.status === 401 ? 'That email and password do not match an account.' : 'Sign-in failed. Try again.';
}

export default function Login() {
  const session = createMemo(() => getSession());
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const submit = async (e: SubmitEvent, setup: boolean) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    setBusy(true);
    setError(null);
    let problem: string | null = null;
    if (setup) {
      const created = await setupAdmin({
        username: field('username'),
        name: field('name'),
        email: field('email'),
        password: String(form.get('password') ?? ''),
      });
      if (!created.ok) problem = created.error.message;
    }
    problem ??= await signIn(field('email'), String(form.get('password') ?? ''));
    if (problem) {
      setError(problem);
      setBusy(false);
      return;
    }
    window.location.assign('/');
  };

  return (
    <main id="main" class="mx-auto w-full max-w-sm p-6">
      <Title>Sign in - Toralane</Title>
      <Show
        when={!session().me}
        fallback={
          <p>
            You are signed in.{' '}
            <a class="text-accent underline" href="/">
              Go to projects
            </a>
          </p>
        }
      >
        <form class="card-surface flex flex-col gap-4 p-5" onSubmit={(e) => submit(e, session().needsSetup)}>
          <Show when={session().needsSetup} fallback={<h1 class="text-xl font-semibold">Sign in</h1>}>
            <h1 class="text-xl font-semibold">Set up Toralane</h1>
            <p class="text-sm text-muted">
              This instance has no accounts yet. Create the first admin account; admins create every other account.
            </p>
            <div>
              <label class="label" for="username">
                Username
              </label>
              <input
                class="field"
                id="username"
                name="username"
                required
                autocomplete="username"
                pattern="[A-Za-z0-9][A-Za-z0-9_\-]{1,31}"
              />
            </div>
            <div>
              <label class="label" for="name">
                Display name
              </label>
              <input class="field" id="name" name="name" required autocomplete="name" />
            </div>
          </Show>
          <div>
            <label class="label" for="email">
              Email
            </label>
            <input class="field" id="email" name="email" type="email" required autocomplete="email" />
          </div>
          <div>
            <label class="label" for="password">
              Password
            </label>
            <input
              class="field"
              id="password"
              name="password"
              type="password"
              required
              minlength="8"
              autocomplete={session().needsSetup ? 'new-password' : 'current-password'}
            />
          </div>
          <Show when={error()}>
            <p role="alert" class="text-sm text-danger">
              {error()}
            </p>
          </Show>
          <button class="btn btn-primary" type="submit" disabled={busy()}>
            {session().needsSetup ? 'Create admin account' : 'Sign in'}
          </button>
        </form>
      </Show>
    </main>
  );
}
