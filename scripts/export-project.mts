// Exports one project as JSON, for moving it to another Toralane instance.
//
//   pnpm project:export LNS                 # writes ~/toralane-backups/LNS-<time>.json
//   pnpm project:export LNS ./lns.json      # writes the given file ("-" for stdout)
//
// The file holds the project, its columns, labels, tasks, comments and grants.
// People appear as usernames only: no passwords, tokens or email addresses.
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { createDb } from '../src/core/db/client';
import { ToralaneError } from '../src/core/errors';
import { exportProject } from '../src/core/transfer';

const [key, target] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!key || !url) {
  console.error('Usage: DATABASE_URL=... pnpm project:export <PROJECT-KEY> [file | -]');
  process.exit(2);
}

const { db } = createDb(url);
try {
  const data = await exportProject(db, key);
  const json = `${JSON.stringify(data, null, 2)}\n`;
  if (target === '-') {
    process.stdout.write(json);
  } else {
    const stamp = data.exported_at.replace(/[:.]/g, '-');
    const file = resolve(
      target ?? join(process.env.BACKUP_DIR ?? join(homedir(), 'toralane-backups'), `${data.project.key}-${stamp}.json`),
    );
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, json, { mode: 0o600 });
    console.error(
      `Exported ${data.project.key} to ${file}: ${data.tasks.length} tasks, ${data.comments.length} comments, ` +
        `${data.columns.length} columns, ${data.labels.length} labels. Accounts referred to: ${data.accounts.map((a) => a.username).join(', ')}.`,
    );
  }
} catch (e) {
  console.error(e instanceof ToralaneError ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
