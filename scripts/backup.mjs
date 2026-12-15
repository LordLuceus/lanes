// Dumps the database in DATABASE_URL to a timestamped file outside the
// repository, and keeps the newest 30. Runs before every migration.
//
//   pnpm db:backup
//   Restore: pg_restore --clean --if-exists -d "$DATABASE_URL" <file>
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const KEEP = 30;
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const name = new URL(url).pathname.slice(1);
const dir = process.env.BACKUP_DIR ?? join(homedir(), 'toralane-backups');

// pg_dump is often not on PATH (Debian keeps it under /usr/lib/postgresql/<version>/bin).
function findPgDump() {
  if (spawnSync('pg_dump', ['--version']).status === 0) return 'pg_dump';
  const root = '/usr/lib/postgresql';
  if (!existsSync(root)) return null;
  const versions = readdirSync(root).sort((a, b) => Number(b) - Number(a));
  return versions.map((v) => join(root, v, 'bin', 'pg_dump')).find(existsSync) ?? null;
}

const pgDump = findPgDump();
if (!pgDump) {
  console.error('pg_dump was not found, so no backup was made. Install the PostgreSQL client tools.');
  process.exit(1);
}

mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(dir, `${name}-${stamp}.dump`);
const dump = spawnSync(pgDump, ['--format=custom', `--file=${file}`, url], { stdio: 'inherit' });
if (dump.status !== 0) {
  console.error('Backup failed.');
  process.exit(1);
}
console.log(`Backed up ${name} to ${file} (${statSync(file).size} bytes).`);

// Prune old backups of this database only.
const backups = readdirSync(dir)
  .filter((f) => f.startsWith(`${name}-`) && f.endsWith('.dump'))
  .sort();
for (const f of backups.slice(0, -KEEP)) unlinkSync(join(dir, f));
