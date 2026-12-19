import { Title } from '@solidjs/meta';
import { useSearchParams, type RouteDefinition } from '@solidjs/router';
import { For, Show, createEffect, createMemo } from 'solid-js';

import { useAnnounce } from '../../components/announcer';
import { FormDialog } from '../../components/FormDialog';
import { RoleSelect } from '../../components/RoleSelect';
import { getAccounts, getSession } from '../../lib/api';
import { manageAccess } from '../../lib/mutations';
import { ROLES, type AccountFilters, type AccountList } from '../../lib/types';

export const route = {
  preload: () => {
    void getSession();
  },
} satisfies RouteDefinition;

const text = (form: FormData, field: string) => String(form.get(field) ?? '').trim();
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function NewAccount() {
  const announce = useAnnounce();
  const submit = async (form: FormData) => {
    const name = text(form, 'name');
    const res = await manageAccess({
      action: 'create_account',
      username: text(form, 'username'),
      name,
      role: text(form, 'role'),
      is_agent: form.get('is_agent') === 'on',
      ...(text(form, 'email') ? { email: text(form, 'email') } : {}),
      ...(form.get('password') ? { password: String(form.get('password')) } : {}),
    });
    if (!res.ok) return res.error.message;
    announce(`Account ${name} created.`);
    return null;
  };
  return (
    <FormDialog
      title="New account"
      description="A person needs an email and a password to sign in. An agent needs neither: create the account, then create a token for it."
      submit="Create account"
      onSubmit={submit}
    >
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
      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_agent" />
        This account is an agent
      </label>
    </FormDialog>
  );
}

/** What the table holds, in a sentence: shown above it and announced after a search or a page change. */
function summary(data: AccountList) {
  if (data.total === 0) return 'No accounts match.';
  if (data.offset === 0 && !data.next_cursor) return `${data.total} ${data.total === 1 ? 'account' : 'accounts'}.`;
  return `Accounts ${data.offset + 1} to ${data.offset + data.accounts.length} of ${data.total}.`;
}

const FIELDS = ['text', 'role', 'type', 'status'] as const;

function Accounts(props: { me: string | undefined; admin: boolean }) {
  const announce = useAnnounce();
  const [params, setParams] = useSearchParams();
  const one = (name: (typeof FIELDS)[number] | 'cursor') => {
    const v = params[name];
    return typeof v === 'string' && v.trim() ? v.trim() : undefined;
  };
  // Server function arguments are JSON, so unset filters are left out rather than sent as undefined.
  const filters = createMemo<AccountFilters>(() =>
    compact({
      text: one('text'),
      role: (ROLES as readonly string[]).includes(one('role') ?? '') ? one('role') : undefined,
      is_agent: one('type') === 'agents' ? true : one('type') === 'people' ? false : undefined,
      active: one('status') === 'active' ? true : one('status') === 'deactivated' ? false : undefined,
      cursor: one('cursor'),
    }),
  );
  const result = createMemo(() => getAccounts(filters()));
  const data = () => {
    const r = result();
    return r?.ok ? r.data : null;
  };

  // A search or a page change is answered once its rows are here: the count is announced, and after
  // a page change focus goes to the section heading, because the link that was followed may be gone.
  let asked: 'search' | 'page' | 'clear' | undefined;
  let searchBox: HTMLInputElement | undefined;
  let heading: HTMLHeadingElement | undefined;
  createEffect(
    () => result(),
    (r) => {
      const why = asked;
      asked = undefined;
      if (!why || !r?.ok) return;
      announce(summary(r.data));
      if (why === 'page') heading?.focus();
      // The Clear filters button has gone with the filters: on to the search box, for the next search.
      if (why === 'clear') searchBox?.focus();
    },
  );

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const next: Record<string, string | undefined> = { cursor: undefined };
    for (const f of FIELDS) next[f] = text(form, f) || undefined;
    const same = one('cursor') === undefined && FIELDS.every((f) => one(f) === next[f]);
    const now = data();
    // Nothing new to fetch: answer with what is already here.
    if (same) return void (now && announce(summary(now)));
    asked = 'search';
    setParams(next);
  };
  const filtering = () => FIELDS.some((f) => one(f) !== undefined);
  const clear = () => {
    asked = 'clear';
    setParams({ text: undefined, role: undefined, type: undefined, status: undefined, cursor: undefined });
  };
  const pageHref = (cursor: string) => {
    const q = new URLSearchParams();
    for (const f of FIELDS) if (one(f)) q.set(f, one(f)!);
    q.set('cursor', cursor);
    return `/people?${q}`;
  };

  // The accounts are asked for whoever is looking: that is what sends a signed-out visitor to sign in.
  return (
    <Show
      when={props.admin}
      fallback={<p class="mt-4 text-muted">Only admins can manage accounts, roles and project access. Ask an admin.</p>}
    >
      <section class="mt-6">
        <div class="flex items-center justify-between gap-4">
          <h2 ref={heading} tabindex="-1" class="text-lg font-semibold">
            Accounts
          </h2>
          <NewAccount />
        </div>

        <form class="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={submit}>
          <div class="sm:col-span-2">
            <label class="label" for="pf-text">
              Name, username or email
            </label>
            <input ref={searchBox} class="field" id="pf-text" name="text" type="search" maxlength="200" value={one('text') ?? ''} />
          </div>
          <div>
            <label class="label" for="pf-role">
              Role
            </label>
            <select class="field" id="pf-role" name="role" value={one('role') ?? ''}>
              <option value="">Any role</option>
              <For each={ROLES}>{(r) => <option value={r}>{r}</option>}</For>
            </select>
          </div>
          <div>
            <label class="label" for="pf-type">
              Type
            </label>
            <select class="field" id="pf-type" name="type" value={one('type') ?? ''}>
              <option value="">People and agents</option>
              <option value="people">People</option>
              <option value="agents">Agents</option>
            </select>
          </div>
          <div>
            <label class="label" for="pf-status">
              Status
            </label>
            <select class="field" id="pf-status" name="status" value={one('status') ?? ''}>
              <option value="">Active and deactivated</option>
              <option value="active">Active</option>
              <option value="deactivated">Deactivated</option>
            </select>
          </div>
          <div class="flex gap-2 sm:col-span-2 lg:col-span-5">
            <button class="btn" type="submit">
              Search
            </button>
            <Show when={filtering()}>
              <button class="btn" type="button" onClick={clear}>
                Clear filters
              </button>
            </Show>
          </div>
        </form>

        <Show
          when={data()}
          fallback={
            <p role="alert" class="mt-4 text-danger">
              {(() => {
                const r = result();
                return !r || r.ok ? '' : r.error.message;
              })()}
            </p>
          }
        >
          {(d) => (
            <>
              <p class="mt-4 text-sm text-muted">{summary(d())}</p>
              <Show when={d().accounts.length}>
                {/* Wide tables scroll sideways inside this box on a narrow screen. */}
                <div class="mt-2 overflow-x-auto">
                  <table class="w-full text-left text-sm">
                    <thead class="text-xs text-muted uppercase">
                      <tr>
                        <For each={['Name', 'Username', 'Role', 'Type', 'Status', 'Email']}>
                          {(h) => (
                            <th class="py-1 pr-4" scope="col">
                              {h}
                            </th>
                          )}
                        </For>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={d().accounts} keyed={(a) => a.username}>
                        {(a) => (
                          <tr class="border-t border-line">
                            <th class="py-2 pr-4 font-medium" scope="row">
                              <a class="text-accent underline" href={`/people/${a().username}`}>
                                {a().username === props.me ? `${a().name} (you)` : a().name}
                              </a>
                            </th>
                            <td class="py-2 pr-4">{a().username}</td>
                            <td class="py-2 pr-4">{a().role}</td>
                            <td class="py-2 pr-4">{a().is_agent ? 'Agent' : 'Person'}</td>
                            <td class="py-2 pr-4">{a().active ? 'Active' : 'Deactivated'}</td>
                            <td class="py-2">{a().email ?? ''}</td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
              <Show when={d().previous_cursor !== null || d().next_cursor !== null}>
                <ul class="mt-4 flex gap-4">
                  <Show when={d().previous_cursor}>
                    {(cursor) => (
                      <li>
                        <a class="btn" href={pageHref(cursor())} onClick={() => (asked = 'page')}>
                          Previous page
                        </a>
                      </li>
                    )}
                  </Show>
                  <Show when={d().next_cursor}>
                    {(cursor) => (
                      <li>
                        <a class="btn" href={pageHref(cursor())} onClick={() => (asked = 'page')}>
                          Next page
                        </a>
                      </li>
                    )}
                  </Show>
                </ul>
              </Show>
            </>
          )}
        </Show>
      </section>
    </Show>
  );
}

export default function People() {
  const session = createMemo(() => getSession());
  return (
    <main id="main" class="mx-auto w-full max-w-5xl p-6">
      <Title>People - Toralane</Title>
      <h1 class="text-2xl font-semibold">People</h1>
      <Accounts me={session().me?.username} admin={session().me?.can.manage_access === true} />
    </main>
  );
}
