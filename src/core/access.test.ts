// The permission matrix from SPEC §5.2, exercised through the service layer.
import { beforeEach, describe, expect, it } from 'vitest';

import type { Caller } from './index';
import { expectError, makeWorld, type World } from '../../test/harness';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
  await w.run(w.manager, 'create_task', { project: 'WEB', title: 'Seed task' }); // WEB-1
});

type Outcome = 'ok' | 'not_found' | 'permission_denied';
const who = ['outsider', 'reader', 'writer', 'manager', 'admin'] as const;

// [action, op, input, outcome per column of §5.2: none, read, write, manager, admin]
const matrix: [string, string, unknown, Outcome[]][] = [
  ['see the project', 'get_project', { project: 'WEB' }, ['not_found', 'ok', 'ok', 'ok', 'ok']],
  ['see a task', 'get_task', { task: 'WEB-1' }, ['not_found', 'ok', 'ok', 'ok', 'ok']],
  ['search tasks in the project', 'search_tasks', { project: 'WEB' }, ['not_found', 'ok', 'ok', 'ok', 'ok']],
  ['create a task', 'create_task', { project: 'WEB', title: 'New' }, ['not_found', 'permission_denied', 'ok', 'ok', 'ok']],
  ['edit a task', 'update_task', { task: 'WEB-1', title: 'Edited' }, ['not_found', 'permission_denied', 'ok', 'ok', 'ok']],
  ['move a task', 'move_task', { task: 'WEB-1', column: 'Todo' }, ['not_found', 'permission_denied', 'ok', 'ok', 'ok']],
  ['comment', 'add_comment', { task: 'WEB-1', body: 'hi' }, ['not_found', 'permission_denied', 'ok', 'ok', 'ok']],
  ['archive a task', 'archive_task', { task: 'WEB-1' }, ['not_found', 'permission_denied', 'ok', 'ok', 'ok']],
  ['restore a task', 'restore_task', { task: 'WEB-1' }, ['not_found', 'permission_denied', 'permission_denied', 'ok', 'ok']],
  [
    'configure columns',
    'manage_project',
    { action: 'add_column', project: 'WEB', name: 'QA', category: 'review' },
    ['not_found', 'permission_denied', 'permission_denied', 'ok', 'ok'],
  ],
  [
    'configure labels',
    'manage_project',
    { action: 'add_label', project: 'WEB', name: 'bug', colour: 'red' },
    ['not_found', 'permission_denied', 'permission_denied', 'ok', 'ok'],
  ],
  [
    'create a project',
    'manage_project',
    { action: 'create_project', key: 'OPS', name: 'Ops' },
    ['permission_denied', 'permission_denied', 'permission_denied', 'ok', 'ok'],
  ],
  [
    'archive a project',
    'manage_project',
    { action: 'archive_project', project: 'WEB' },
    ['not_found', 'permission_denied', 'permission_denied', 'ok', 'ok'],
  ],
  [
    'restore a project',
    'manage_project',
    { action: 'restore_project', project: 'WEB' },
    ['not_found', 'permission_denied', 'permission_denied', 'ok', 'ok'],
  ],
  [
    'manage accounts',
    'manage_access',
    { action: 'create_account', username: 'newbie', name: 'New' },
    ['permission_denied', 'permission_denied', 'permission_denied', 'permission_denied', 'ok'],
  ],
  [
    'manage grants',
    'manage_access',
    { action: 'set_grant', username: 'otto', project: 'WEB', level: 'read' },
    ['permission_denied', 'permission_denied', 'permission_denied', 'permission_denied', 'ok'],
  ],
  [
    'create a token for another account',
    'create_token',
    { name: 'ci', username: 'otto' },
    ['ok', 'permission_denied', 'permission_denied', 'permission_denied', 'ok'],
  ],
];

describe('permission matrix (SPEC §5.2)', () => {
  for (const [action, op, input, outcomes] of matrix) {
    who.forEach((name, i) => {
      const outcome = outcomes[i];
      it(`${name} → ${action}: ${outcome}`, async () => {
        const caller = w[name] as Caller;
        if (outcome === 'ok') await w.run(caller, op, input);
        else await expectError(w.run(caller, op, input), outcome);
      });
    });
  }
});

describe('enforcement rules (SPEC §5.3)', () => {
  it('permission_denied names the grant the caller would need', async () => {
    await expectError(w.run(w.reader, 'create_task', { project: 'WEB', title: 'x' }), 'permission_denied', /write grant on WEB/);
  });

  it('permission_denied names the role the caller would need', async () => {
    await expectError(
      w.run(w.writer, 'manage_project', { action: 'add_label', project: 'WEB', name: 'x', colour: 'red' }),
      'permission_denied',
      /manager or admin role/,
    );
    await expectError(w.run(w.manager, 'manage_access', { action: 'list_accounts' }), 'permission_denied', /admin role/);
  });

  it('inaccessible projects are indistinguishable from missing ones', async () => {
    const hidden = await expectError(w.run(w.outsider, 'get_project', { project: 'WEB' }), 'not_found');
    const missing = await expectError(w.run(w.outsider, 'get_project', { project: 'NOPE' }), 'not_found');
    expect(hidden.message.replace('WEB', 'X')).toBe(missing.message.replace('NOPE', 'X'));
  });

  it('search and project lists never include inaccessible projects', async () => {
    expect((await w.run(w.outsider, 'list_projects')).projects).toEqual([]);
    expect((await w.run(w.outsider, 'search_tasks')).tasks).toEqual([]);
    expect((await w.run(w.reader, 'search_tasks')).tasks).toHaveLength(1);
  });

  it('grant changes take effect on the next request', async () => {
    await w.run(w.admin, 'manage_access', { action: 'set_grant', username: 'rita', project: 'WEB', level: 'write' });
    await w.run(w.reader, 'create_task', { project: 'WEB', title: 'now allowed' });
    await w.run(w.admin, 'manage_access', { action: 'set_grant', username: 'rita', project: 'WEB', level: 'none' });
    await expectError(w.run(w.reader, 'get_project', { project: 'WEB' }), 'not_found');
  });

  it('a project created by a manager is invisible to members until granted', async () => {
    await w.run(w.manager, 'manage_project', { action: 'create_project', key: 'OPS', name: 'Ops' });
    await expectError(w.run(w.writer, 'get_project', { project: 'OPS' }), 'not_found');
  });

  it('a demoted manager keeps only explicit grants', async () => {
    await w.run(w.admin, 'manage_access', { action: 'set_role', username: 'maya', role: 'member' });
    await expectError(w.run(w.manager, 'get_project', { project: 'WEB' }), 'not_found');
  });

  it('whoami reports role and per-project access', async () => {
    const me = await w.run(w.reader, 'whoami');
    expect(me).toMatchObject({ username: 'rita', role: 'member', projects: [{ key: 'WEB', access: 'read' }] });
    const boss = await w.run(w.manager, 'whoami');
    expect(boss.projects).toEqual([{ key: 'WEB', name: 'Website', access: 'manage' }]);
  });
});
