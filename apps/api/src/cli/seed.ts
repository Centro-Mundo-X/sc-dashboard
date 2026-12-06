/**
 * Prepares a local database: migrates, seeds the study config and the case
 * catalog, creates a dashboard user and ingests every sample session in
 * `fixtures/`.
 *
 * Usage:
 *   pnpm seed
 */
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadStudyConfig } from '@sc/db';
import { ingestSession } from '../services/ingest.ts';
import { buildServer, defaultMigrationsFolder } from '../http/server.ts';
import { createUser } from '../services/users.ts';

const dbPath = process.env.DATABASE_PATH ?? './data/data.sqlite';
const username = process.env.SEED_USER ?? 'demo';
const password = process.env.SEED_PASSWORD ?? 'demo-access-2024';

mkdirSync(dirname(dbPath), { recursive: true });

// buildServer migrates and seeds the config, so this reuses it instead of
// duplicating the steps.
const { app, db } = await buildServer({
  dbPath,
  deviceToken: 'seed-only',
  sessionSecret: 'seed-only-secret-at-least-32-characters-long',
  migrationsFolder: process.env.MIGRATIONS_FOLDER ?? defaultMigrationsFolder,
  logger: false,
});

try {
  await createUser(db, { username, password, displayName: 'Demo' });
  console.log(`Created user ${username}.`);
} catch {
  console.log(`User ${username} already existed.`);
}

// Sample sessions. They cover the states the dashboard has to render: a full
// run, an abandoned one, a case with missing criteria, a poor performance, a
// single-scene run and one with events the contract rejects.
const config = loadStudyConfig(db);
const fixtureDir = resolve('fixtures');
const fixtureFiles = readdirSync(fixtureDir)
  .filter((name) => /^session-.*\.jsonl$/.test(name))
  .sort();

for (const name of fixtureFiles) {
  const text = readFileSync(resolve(fixtureDir, name), 'utf8');
  const result = ingestSession(db, text, config.values, config.version, config.approved);

  if (result.status !== 'accepted') {
    console.log(`${name}: could not be loaded (${result.error})`);
  } else if (result.duplicate) {
    console.log(`${name}: already loaded.`);
  } else {
    console.log(`${name}: loaded (${result.eventsReceived} events).`);
  }
}

await app.close();

console.log('');
console.log(`Database ready at ${dbPath}.`);
console.log(`User: ${username} / ${password}`);
