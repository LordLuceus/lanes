import { sql, type Kysely } from 'kysely';

// P1 core schema. Later phases add tables/columns in their own migrations
// (milestones, dependencies, reviewer, activity, attachments...).
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create extension if not exists citext;

    create table account (
      id uuid primary key default gen_random_uuid(),
      username citext not null unique,
      name text not null,
      email citext unique,
      role text not null check (role in ('admin', 'manager', 'member')),
      is_agent boolean not null default false,
      active boolean not null default true,
      auth_user_id text unique,
      created_at timestamptz not null default now()
    );

    create table project (
      id uuid primary key default gen_random_uuid(),
      key text not null unique check (key ~ '^[A-Z][A-Z0-9]{1,9}$'),
      name text not null,
      description text not null default '',
      settings jsonb not null default '{}',
      task_seq integer not null default 0,
      version integer not null default 1,
      created_by uuid not null references account(id),
      created_at timestamptz not null default now(),
      archived_at timestamptz
    );

    create table board_column (
      id uuid primary key default gen_random_uuid(),
      project_id uuid not null references project(id) on delete cascade,
      name citext not null,
      position double precision not null,
      category text not null check (category in
        ('backlog', 'ready', 'active', 'blocked', 'review', 'done', 'cancelled')),
      wip_limit integer check (wip_limit is null or wip_limit > 0),
      unique (project_id, name)
    );
    create index board_column_project on board_column (project_id, position);

    create table label (
      id uuid primary key default gen_random_uuid(),
      project_id uuid not null references project(id) on delete cascade,
      name citext not null,
      colour text not null,
      unique (project_id, name)
    );

    create table task (
      id uuid primary key default gen_random_uuid(),
      project_id uuid not null references project(id) on delete cascade,
      seq integer not null,
      title text not null check (char_length(title) between 1 and 200),
      description text not null default '',
      column_id uuid not null references board_column(id),
      position double precision not null,
      assignee_id uuid references account(id),
      priority text not null default 'none' check (priority in
        ('none', 'low', 'medium', 'high', 'urgent')),
      due_date date,
      blocked_reason text,
      version integer not null default 1,
      created_by uuid not null references account(id),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      archived_at timestamptz,
      search tsvector generated always as (
        setweight(to_tsvector('simple', title), 'A') ||
        setweight(to_tsvector('simple', description), 'B')
      ) stored,
      unique (project_id, seq)
    );
    create index task_column on task (column_id, position) where archived_at is null;
    create index task_assignee on task (assignee_id) where archived_at is null;
    create index task_updated on task (project_id, updated_at);
    create index task_search on task using gin (search);

    create table task_label (
      task_id uuid not null references task(id) on delete cascade,
      label_id uuid not null references label(id) on delete cascade,
      primary key (task_id, label_id)
    );

    create table comment (
      id uuid primary key default gen_random_uuid(),
      task_id uuid not null references task(id) on delete cascade,
      author_id uuid not null references account(id),
      body text not null,
      created_at timestamptz not null default now()
    );
    create index comment_task on comment (task_id, created_at);

    create table project_grant (
      account_id uuid not null references account(id) on delete cascade,
      project_id uuid not null references project(id) on delete cascade,
      level text not null check (level in ('read', 'write')),
      primary key (account_id, project_id)
    );

    create table access_token (
      id uuid primary key default gen_random_uuid(),
      account_id uuid not null references account(id) on delete cascade,
      name text not null,
      token_hash text not null unique,
      prefix text not null,
      created_by uuid not null references account(id),
      created_at timestamptz not null default now(),
      expires_at timestamptz,
      last_used_at timestamptz,
      revoked_at timestamptz
    );

    create table idempotency_key (
      account_id uuid not null references account(id) on delete cascade,
      operation text not null,
      key text not null,
      result jsonb not null,
      created_at timestamptz not null default now(),
      primary key (account_id, operation, key)
    );
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    drop table if exists idempotency_key, access_token, project_grant, comment,
      task_label, task, label, board_column, project, account cascade;
  `.execute(db);
}
