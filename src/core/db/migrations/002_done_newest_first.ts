import { sql, type Kysely } from 'kysely';

// Done columns now read most recent first: a task entering one goes to the top (see `rankIn`).
// Until now it went to the bottom, so the tasks already there are in the opposite order. Negating
// their positions turns each done column round once; nothing else about a task changes.
// Running it again turns them back, which is what `down` does.
const reverse = sql`
  update task set position = -position
  where column_id in (select id from board_column where category = 'done')
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await reverse.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await reverse.execute(db);
}
