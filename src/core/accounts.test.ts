import { beforeEach, describe, expect, it } from 'vitest';

import { hashToken } from './operations/accounts';
import { expectError, fakeCredentials, makeWorld, type World } from '../../test/harness';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

describe('accounts and roles', () => {
  it("lists each account's project grants, so every surface can show who can reach what", async () => {
    const { accounts } = await w.run(w.admin, 'manage_access', { action: 'list_accounts' });
    const grants = Object.fromEntries(accounts.map((a: any) => [a.username, a.grants]));
    expect(grants.wes).toEqual([{ project: 'WEB', level: 'write' }]);
    expect(grants.rita).toEqual([{ project: 'WEB', level: 'read' }]);
    expect(grants.otto).toEqual([]);
    // Admins and managers reach every project by role, not by grant.
    expect(grants.ada).toEqual([]);
  });

  it('bootstrapAdmin only works on an empty instance', async () => {
    await expect(w.toralane.bootstrapAdmin({ username: 'eve', name: 'Eve' })).rejects.toMatchObject({
      code: 'permission_denied',
    });
  });

  it('creates agent accounts with the is_agent flag', async () => {
    const { account } = await w.run(w.admin, 'manage_access', {
      action: 'create_account',
      username: 'triage-bot',
      name: 'Triage bot',
      is_agent: true,
    });
    expect(account).toMatchObject({ username: 'triage-bot', role: 'member', is_agent: true, active: true });
  });

  it('rejects duplicate usernames and bad usernames', async () => {
    await expectError(w.run(w.admin, 'manage_access', { action: 'create_account', username: 'WES', name: 'dup' }), 'conflict');
    await expectError(w.run(w.admin, 'manage_access', { action: 'create_account', username: 'has space', name: 'x' }), 'validation_failed');
  });

  it('no account can change its own role', async () => {
    await expectError(
      w.run(w.admin, 'manage_access', { action: 'set_role', username: 'ada', role: 'member' }),
      'permission_denied',
      /own role/,
    );
  });

  it('an instance always keeps at least one active admin', async () => {
    await w.run(w.admin, 'manage_access', { action: 'set_role', username: 'maya', role: 'admin' });
    // maya (now admin) demotes ada: fine, maya remains.
    await w.run(w.manager, 'manage_access', { action: 'set_role', username: 'ada', role: 'member' });
    // maya is the last admin and cannot be deactivated by herself or demoted.
    await expectError(
      w.run(w.manager, 'manage_access', { action: 'deactivate_account', username: 'maya' }),
      'validation_failed',
      /at least one admin/,
    );
  });

  it('deactivated accounts cannot act', async () => {
    await w.run(w.admin, 'manage_access', { action: 'deactivate_account', username: 'wes' });
    await expectError(w.run(w.writer, 'whoami'), 'permission_denied', /deactivated/);
  });

  it('grants only apply to members and need an existing project', async () => {
    await expectError(
      w.run(w.admin, 'manage_access', { action: 'set_grant', username: 'wes', project: 'NOPE', level: 'read' }),
      'not_found',
    );
    await expectError(
      w.run(w.admin, 'manage_access', { action: 'set_grant', username: 'maya', project: 'WEB', level: 'read' }),
      'validation_failed',
      /manager/,
    );
  });

  it('get_project lists who holds access', async () => {
    const p = await w.run(w.reader, 'get_project', { project: 'WEB' });
    expect(p.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ username: 'wes', access: 'write' }),
        expect.objectContaining({ username: 'rita', access: 'read' }),
        expect.objectContaining({ username: 'maya', access: 'manage' }),
      ]),
    );
    expect(p.members.find((m: any) => m.username === 'otto')).toBeUndefined();
  });
});

describe('passwords', () => {
  const pw = 'first-password';
  const person = async () => {
    await w.run(w.admin, 'manage_access', {
      action: 'create_account',
      username: 'pia',
      name: 'Pia',
      email: 'pia@example.com',
      password: pw,
    });
    return w.toralane.callerFor('pia', { kind: 'web', name: 'web UI', session: 'this-browser' });
  };
  const auth = 'auth-pia@example.com';

  it('a person changes their own password with the current one, and other sessions are signed out', async () => {
    const pia = await person();
    expect(await w.run(pia, 'change_password', { current_password: pw, new_password: 'second-password' })).toEqual({ changed: true });
    expect(fakeCredentials.passwords.get(auth)).toBe('second-password');
    expect(fakeCredentials.signOuts).toEqual([{ user: auth, keepSession: 'this-browser' }]);
  });

  it('refuses a wrong current password, a short new one, and one that is the same', async () => {
    const pia = await person();
    await expectError(
      w.run(pia, 'change_password', { current_password: 'nope-nope', new_password: 'second-password' }),
      'permission_denied',
      /current password is not correct/,
    );
    await expectError(w.run(pia, 'change_password', { current_password: pw, new_password: 'short' }), 'validation_failed');
    await expectError(w.run(pia, 'change_password', { current_password: pw, new_password: pw }), 'validation_failed', /different/);
    expect(fakeCredentials.passwords.get(auth)).toBe(pw);
    expect(fakeCredentials.signOuts).toEqual([]);
  });

  it('an account without a password cannot change one', async () => {
    await expectError(
      w.run(w.writer, 'change_password', { current_password: 'whatever-1', new_password: 'second-password' }),
      'validation_failed',
      /no password.*admin/,
    );
  });

  it("an admin sets another person's password, signing them out everywhere", async () => {
    await person();
    const res = await w.run(w.admin, 'manage_access', { action: 'set_password', username: 'pia', password: 'set-by-admin' });
    expect(res.account).toMatchObject({ username: 'pia' });
    expect(JSON.stringify(res)).not.toContain('set-by-admin');
    expect(fakeCredentials.passwords.get(auth)).toBe('set-by-admin');
    expect(fakeCredentials.signOuts).toEqual([{ user: auth, keepSession: undefined }]);
  });

  it('setting a password on an account that has an email but no sign-in creates one', async () => {
    await w.run(w.admin, 'manage_access', { action: 'create_account', username: 'ed', name: 'Ed', email: 'ed@example.com' });
    await w.run(w.admin, 'manage_access', { action: 'set_password', username: 'ed', password: 'now-can-sign-in' });
    expect(fakeCredentials.passwords.get('auth-ed@example.com')).toBe('now-can-sign-in');
    expect((await w.toralane.callerForAuthUser('auth-ed@example.com', { kind: 'web', name: 'web UI' }))?.account.username).toBe('ed');
  });

  it('needs an email on the account, an existing account, a long enough password, and the admin role', async () => {
    const set = (who: typeof w.admin, username: string, password = 'long-enough-1') =>
      w.run(who, 'manage_access', { action: 'set_password', username, password });
    await expectError(set(w.admin, 'wes'), 'validation_failed', /no email/);
    await expectError(set(w.admin, 'nobody'), 'not_found');
    await person();
    await expectError(set(w.admin, 'pia', 'short'), 'validation_failed');
    await expectError(set(w.manager, 'pia'), 'permission_denied', /admin role/);
    expect(fakeCredentials.passwords.get(auth)).toBe(pw);
  });
});

describe('personal access tokens', () => {
  it('a token is shown once, stored hashed, and resolves to its account', async () => {
    const created = await w.run(w.writer, 'create_token', { name: 'Claude Code' });
    expect(created.token).toMatch(/^toralane_pat_/);
    const rows = await w.db.selectFrom('access_token').selectAll().execute();
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toContain(created.token.slice(10));
    const caller = await w.toralane.resolveToken(created.token);
    expect(caller).toMatchObject({
      account: { username: 'wes', role: 'member' },
      client: { kind: 'token', name: 'Claude Code' },
    });
    const listed = await w.run(w.writer, 'list_tokens');
    expect(listed.tokens[0]).not.toHaveProperty('token');
    expect(listed.tokens[0]).toMatchObject({ name: 'Claude Code' });
  });

  it('still accepts tokens issued under the old lanes_pat_ prefix', async () => {
    const created = await w.run(w.writer, 'create_token', { name: 'old' });
    const old = 'lanes_pat_' + created.token.slice('toralane_pat_'.length);
    await w.db
      .updateTable('access_token')
      .set({ token_hash: hashToken(old) })
      .where('id', '=', created.id)
      .execute();
    expect(await w.toralane.resolveToken(old)).toMatchObject({ account: { username: 'wes' } });
  });

  it('defaults to a 90-day expiry', async () => {
    const created = await w.run(w.writer, 'create_token', { name: 't' });
    const days = (new Date(created.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThan(90.1);
  });

  it('unknown, revoked and expired tokens do not resolve', async () => {
    expect(await w.toralane.resolveToken('toralane_pat_nope')).toBeNull();
    const a = await w.run(w.writer, 'create_token', { name: 'a' });
    await w.run(w.writer, 'revoke_token', { id: a.id });
    expect(await w.toralane.resolveToken(a.token)).toBeNull();
    const b = await w.run(w.writer, 'create_token', { name: 'b' });
    await w.db
      .updateTable('access_token')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where('id', '=', b.id)
      .execute();
    expect(await w.toralane.resolveToken(b.token)).toBeNull();
  });

  it('tokens of deactivated accounts do not resolve', async () => {
    const t = await w.run(w.writer, 'create_token', { name: 'a' });
    await w.run(w.admin, 'manage_access', { action: 'deactivate_account', username: 'wes' });
    expect(await w.toralane.resolveToken(t.token)).toBeNull();
  });

  it("only the owner or an admin can revoke or list an account's tokens", async () => {
    const t = await w.run(w.writer, 'create_token', { name: 'a' });
    await expectError(w.run(w.manager, 'revoke_token', { id: t.id }), 'not_found');
    await expectError(w.run(w.manager, 'list_tokens', { username: 'wes' }), 'permission_denied');
    expect((await w.run(w.admin, 'list_tokens', { username: 'wes' })).tokens).toHaveLength(1);
    await w.run(w.admin, 'revoke_token', { id: t.id });
  });

  it('warns when a token is created for a privileged role', async () => {
    const t = await w.run(w.manager, 'create_token', { name: 'a' });
    expect(t.warnings.join(' ')).toMatch(/manager/);
    expect((await w.run(w.writer, 'create_token', { name: 'a' })).warnings).toEqual([]);
  });
});
