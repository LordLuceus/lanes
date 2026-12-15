// Imports a project exported by export-project.mts into this instance.
//
//   pnpm project:import ./lns.json
//   pnpm project:import ./lns.json --create-accounts
//   ... | pnpm project:import -              # read the file from standard input
//
// Nothing is overwritten: the project key must be free. The people the
// project refers to must already have accounts with the same usernames;
// --create-accounts adds the missing ones as deactivated placeholders.
// Run the migrations first so the tables exist.
import { readFileSync } from 'node:fs';

import { createDb } from '../src/core/db/client';
import { ToralaneError } from '../src/core/errors';
import { importProject } from '../src/core/transfer';

const args = process.argv.slice(2);
const createAccounts = args.includes('--create-accounts');
const [file] = args.filter((a) => a !== '--create-accounts');
const url = process.env.DATABASE_URL;
if (!file || !url) {
  console.error('Usage: DATABASE_URL=... pnpm project:import <file | -> [--create-accounts]');
  process.exit(2);
}

const { db } = createDb(url);
try {
  const data: unknown = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  const result = await importProject(db, data, { createAccounts });
  console.error(
    `Imported ${result.project}: ${result.tasks} tasks and ${result.comments} comments.` +
      (result.created_accounts.length
        ? ` Created deactivated placeholder accounts: ${result.created_accounts.join(', ')}. Reactivate them and give them a password or token on the People page.`
        : ''),
  );
} catch (e) {
  console.error(e instanceof SyntaxError ? 'That file is not valid JSON.' : e instanceof ToralaneError ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
