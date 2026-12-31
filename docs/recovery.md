# Local database recovery

The launcher manages the embedded PostgreSQL demo on port 55488. These commands target that instance regardless of the shell's DATABASE_URL. The tests have separate databases on ports 55489 and 55490.

## When backups run

| Class | When | Kept |
| --- | --- | --- |
| Daily | First check of each UTC day | 7 |
| Weekly | First check of each UTC week starting Monday | 4 |
| Pre-migration | Before a batch of pending migrations against existing application tables, including first adoption of Prisma Migrate | 3 |

The launcher checks at startup after seeding and every five minutes while running. When the computer or the launcher is off, the next start takes any missing current-day and current-week backups. It cannot recreate snapshots of days spent offline. There is no OS service or paid infrastructure. A fresh database has no pre-migration application data.

Each snapshot is a repeatable-read export of the application's public tables. PostgreSQL writes CSV with headers and an explicit column order. The export includes uploaded covers, account data, duties, registrations, gate logs and queued jobs. The manifest records row counts, SHA-256 hashes, the schema fingerprint and migration history. A check database replays the matching versioned SQL, imports the rows in foreign-key order and re-exports them for comparison. Only successful snapshots become visible to retention. A failed automatic check retries in five minutes. A failed pre-migration check stops the upgrade.

## Check or recover a backup

Start the demo with `npm run local`. In another terminal, run `npm run db:backup` to process any due backups and list IDs. Use a complete ID from that list in place of BACKUP_ID.

```sh
npm run db:verify -- BACKUP_ID
npm run db:restore -- BACKUP_ID
```

Verification removes its temporary database. Restore keeps a separate database named `recovered_<id>` on the same embedded server and prints its name. The running app continues using the original database. Inspect the recovered copy first. Switching the application over or replacing live data is a separate, deliberate operation. Recovered copies are outside retention.

## Making schema changes

Keep existing migration files unchanged. To prepare the next change, update the Prisma schema and use Prisma Migrate's create-only workflow on a disposable development database. Review generated SQL and add custom SQL such as partial indexes to the new migration. Use a sortable numeric prefix and lowercase snake_case. Commit the Prisma schema, SQL and lock file together. Validate a clean install and an upgrade with `npm run test:reliability` and run `npm run test:local` after building.

Restart the demo to apply pending migrations before the server and worker start. The `npm run db:migrate` command uses the same backup gate against an already running demo. Avoid schema changes during active use. Direct Prisma commands bypass the launcher. An unexpected schema, modified migration or failed upgrade needs investigation before retrying. Keep the last verified pre-migration copy.

## Scope and limits

Keep `.local` private. Snapshots contain sensitive data in unencrypted files. Hashes detect accidental corruption. A disk failure can destroy both the database and its local backups. Keep a separate protected copy along with the matching source revision if the data matters. Snapshot files do not contain PostgreSQL roles, configuration or the launcher's credentials. The current schema uses primary keys and acyclic dependencies. Adding sequences, cyclic references or database extensions requires updating the recovery procedure and tests. This workflow uses the embedded database's local filesystem access and is for development only.

## Local media recovery

From migration 0005 each snapshot also copies committed files under its own media directory. The verifier checks the length and SHA-256 recorded in MediaAsset for each required object. Legacy database bytes remain recoverable during conversion. Incomplete uploads expire and unfinished image jobs can regenerate derivatives from their masters.

A kept restore writes a private sibling directory named after the recovered database. When inspecting a recovered copy, select that database and set MEDIA_RECOVERY_DIR to its exact recovered name. Keep APP_ENV consistent with the original binding. The demo launcher always resets the recovery override. Snapshots can keep older copies beyond the live file deletion window. Account for snapshot disk space separately.

These scripts cover local embedded PostgreSQL and local media. Hosted databases and buckets require separate backup, retention and restore validation before production use.
