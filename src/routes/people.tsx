import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { For, Show, createMemo, createSignal } from 'solid-js';

import { Tokens } from '../components/Tokens';
import { useReport } from '../components/announcer';
import { useConfirm } from '../components/confirm';
import { getAccounts, getProjects, getSession } from '../lib/api';
import { manageAccess } from '../lib/mutations';
import { ROLES, type AccountRow, type ProjectList } from '../lib/types';

export const route = {
  preload: () => {
    void getSession();
    void getAccounts();
    void getProjects();
  },
} satisfies RouteDefinition;

type Project = ProjectList['projects'][number];
const text = (form: FormData, field: string) => String(form.get(field) ?? '').trim();

function RoleSelect(props: { id: string; value: string }) {
  return (
    <select class="field" id={props.id} name="role">
      <For each={ROLES}>{(r) => <option selected={r === props.value}>{r}</option>}</For>
    </select>
  );
}

function Account(props: { account: AccountRow; projects: Project[]; isSelf: boolean }) {
  const report = useReport();
  const confirm = useConfirm();
  const [showTokens, setShowTokens] = createSignal(false);
  const a = () => props.account;
  const id = () => `acct-${a().username}`;
  const levelOf = (project: string) => a().grants.find((g) => g.project === project)?.level ?? 'none';

  const saveRole = (e: SubmitEvent) => {
    e.preventDefault();
    const role = text(new FormData(e.currentTarget as HTMLFormElement), 'role');
    void report(
      manageAccess({ action: 'set_role', username: a().username, role }),
      `${a().name} is now a${role === 'admin' ? 'n' : ''} ${role}.`,
    );
  };
  const setActive = async (active: boolean) => {
    if (!active) {
      const sure = await confirm({
        title: `Deactivate ${a().name}?`,
        consequence: 'They can no longer sign in and their tokens stop working. You can reactivate the account later.',
        action: 'Deactivate',
      });
      if (!sure) return;
    }
    void report(
      manageAccess({ action: active ? 'reactivate_account' : 'deactivate_account', username: a().username }),
      `${a().name} ${active ? 'reactivated' : 'deactivated'}.`,
    );
  };
  const setPassword = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const password = String(new FormData(formEl).get('password') ?? '');
    const ok = await report(
      manageAccess({ action: 'set_password', username: a().username, password }),
      `Password set for ${a().name}. They have been signed out and must sign in with the new password.`,
    );
    if (ok) formEl.reset();
  };
  const saveGrants = async (e: SubmitEvent) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const changed = props.projects.filter((p) => text(form, `grant-${p.key}`) !== levelOf(p.key));
    if (!changed.length) return void report(Promise.resolve({ ok: true as const }), 'No changes to save.');
    for (const p of changed) {
      const level = text(form, `grant-${p.key}`);
      const ok = await report(
        manageAccess({ action: 'set_grant', username: a().username, project: p.key, level }),
        `${a().name}: ${level === 'none' ? 'no' : level} access to ${p.name}.`,
      );
      if (!ok) return;
    }
  };

  return (
    <li class="card-surface p-4">
      <h3 class="text-lg font-medium">{a().name}</h3>
      <p class="text-sm text-muted">
        @{a().username} · {a().role}
        {a().is_agent ? ' · agent' : ''}
        {a().email ? ` · ${a().email}` : ''}
        {a().active ? '' : ' · deactivated'}
        {props.isSelf ? ' · you' : ''}
      </p>

      <Show
        when={!props.isSelf}
        fallback={
          <p class="mt-3 text-sm text-muted">
            You can't change your own role or deactivate yourself: ask another admin. Change your own password on the Account page.
          </p>
        }
      >
        <form class="mt-3 flex flex-wrap items-end gap-2" onSubmit={saveRole}>
          <div>
            <label class="label" for={`${id()}-role`}>
              Role
            </label>
            <RoleSelect id={`${id()}-role`} value={a().role} />
          </div>
          <button class="btn" type="submit">
            Save role
          </button>
          <button class={['btn', { 'btn-danger': a().active }]} type="button" onClick={() => setActive(!a().active)}>
            {a().active ? 'Deactivate' : 'Reactivate'}
          </button>
        </form>
      </Show>

      <Show
        when={a().role === 'member'}
        fallback={<p class="mt-3 text-sm text-muted">Has full access to every project through the {a().role} role.</p>}
      >
        <Show when={props.projects.length} fallback={<p class="mt-3 text-sm text-muted">There are no projects to grant access to yet.</p>}>
          <form class="mt-4" onSubmit={saveGrants}>
            <fieldset>
              <legend class="label">Project access</legend>
              <ul class="flex flex-col gap-2">
                <For each={props.projects} keyed={(p) => p.key}>
                  {(p) => (
                    <li class="flex items-center gap-2">
                      <label class="min-w-0 flex-1 text-sm" for={`${id()}-grant-${p().key}`}>
                        {p().name} ({p().key})
                      </label>
                      <select class="field w-auto" id={`${id()}-grant-${p().key}`} name={`grant-${p().key}`}>
                        <For each={['none', 'read', 'write']}>{(l) => <option selected={l === levelOf(p().key)}>{l}</option>}</For>
                      </select>
                    </li>
                  )}
                </For>
              </ul>
            </fieldset>
            <button class="btn mt-2" type="submit">
              Save access
            </button>
          </form>
        </Show>
      </Show>

      {/* Only people sign in with a password: that takes an email. Your own is changed on the Account page. */}
      <Show when={a().email && !props.isSelf}>
        <details class="mt-4">
          <summary class="cursor-pointer text-sm font-medium">Set password</summary>
          <form class="mt-2 flex flex-wrap items-end gap-2" onSubmit={setPassword}>
            <div>
              <label class="label" for={`${id()}-password`}>
                New password (at least 8 characters)
              </label>
              <input
                class="field"
                id={`${id()}-password`}
                name="password"
                type="password"
                required
                minlength="8"
                maxlength="200"
                autocomplete="new-password"
              />
            </div>
            <button class="btn" type="submit">
              Set password
            </button>
          </form>
          <p class="mt-2 text-sm text-muted">
            This replaces the current password and signs {a().name} out of every browser. Their tokens keep working.
          </p>
        </details>
      </Show>

      {/* Tokens load on demand: one request per account would slow the whole page. */}
      <details class="mt-4" onToggle={(e) => setShowTokens(e.currentTarget.open)}>
        <summary class="cursor-pointer text-sm font-medium">Tokens</summary>
        <Show when={showTokens()}>
          <Tokens username={props.isSelf ? undefined : a().username} />
        </Show>
      </details>
    </li>
  );
}

function NewAccount() {
  const report = useReport();
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const formEl = e.currentTarget as HTMLFormElement;
    const form = new FormData(formEl);
    const name = text(form, 'name');
    const ok = await report(
      manageAccess({
        action: 'create_account',
        username: text(form, 'username'),
        name,
        role: text(form, 'role'),
        is_agent: form.get('is_agent') === 'on',
        ...(text(form, 'email') ? { email: text(form, 'email') } : {}),
        ...(form.get('password') ? { password: String(form.get('password')) } : {}),
      }),
      `Account ${name} created.`,
    );
    if (ok) formEl.reset();
  };
  return (
    <section class="mt-10">
      <h2 class="text-lg font-semibold">New account</h2>
      <p class="mt-1 text-sm text-muted">
        A person needs an email and a password to sign in. An agent needs neither: create the account, then create a token for it.
      </p>
      <form class="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
        <div>
          <label class="label" for="na-username">
            Username
          </label>
          <input class="field" id="na-username" name="username" required maxlength="40" autocomplete="off" />
        </div>
        <div>
          <label class="label" for="na-name">
            Display name
          </label>
          <input class="field" id="na-name" name="name" required maxlength="80" autocomplete="off" />
        </div>
        <div>
          <label class="label" for="na-email">
            Email (optional)
          </label>
          <input class="field" id="na-email" name="email" type="email" autocomplete="off" />
        </div>
        <div>
          <label class="label" for="na-password">
            Initial password (optional)
          </label>
          <input class="field" id="na-password" name="password" type="password" minlength="8" autocomplete="new-password" />
        </div>
        <div>
          <label class="label" for="na-role">
            Role
          </label>
          <RoleSelect id="na-role" value="member" />
        </div>
        <label class="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="is_agent" />
          This account is an agent
        </label>
        <div class="sm:col-span-2">
          <button class="btn btn-primary" type="submit">
            Create account
          </button>
        </div>
      </form>
    </section>
  );
}

export default function People() {
  const session = createMemo(() => getSession());
  const accountsResult = createMemo(() => getAccounts());
  const projectsResult = createMemo(() => getProjects());
  const accounts = () => {
    const r = accountsResult();
    return r?.ok ? r.data.accounts : [];
  };
  const projects = () => {
    const r = projectsResult();
    return r?.ok ? r.data.projects : [];
  };
  return (
    <main id="main" class="mx-auto w-full max-w-3xl p-6">
      <Title>People - Toralane</Title>
      <h1 class="text-2xl font-semibold">People</h1>
      <Show
        when={session().me?.can.manage_access}
        fallback={<p class="mt-4 text-muted">Only admins can manage accounts, roles and project access. Ask an admin.</p>}
      >
        <section class="mt-6">
          <h2 class="text-lg font-semibold">Accounts</h2>
          <ul class="mt-3 flex flex-col gap-4">
            <For each={accounts()} keyed={(a) => a.username}>
              {(a) => <Account account={a()} projects={projects()} isSelf={a().username === session().me?.username} />}
            </For>
          </ul>
        </section>
        <NewAccount />
      </Show>
    </main>
  );
}
