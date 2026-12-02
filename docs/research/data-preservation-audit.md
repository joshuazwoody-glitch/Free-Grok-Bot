# Data preservation, backup, restore and update safety audit

**Status:** Research/design proposal (Task L, P1)  
**Repository baseline reviewed:** main as of 2026-12-02  
**Scope:** Documentation only. No updater, database, backup, credentials, VM, or runtime code was changed.

## Executive finding

The current main branch has local SQLite persistence but no complete application backup/restore or one-click update implementation in the inspected server routes and package scripts. The README describes a future update/recovery goal and documents a manual database rename for the project rebrand. The current computer, browser profiles and Library files live in a shared hosted Orgo guest, not in a local per-Bot disk.

The most important data-safety rule is:

**An application update must replace application binaries without overwriting the user's data, configuration, secrets, model files, Bot PCs, browser profiles, or files.**

The updater must not assume all user data is in SQLite. It must inventory and preserve every data location, create a verified backup before migration, verify the new app, and roll back binaries without deleting user data if anything fails.

## 1. Current data inventory

### A. Local SQLite database

The database is opened by server/src/db.ts using better-sqlite3 and WAL journal mode. The default path is data/teammates.db, with a legacy fallback to data/grokbot.db when the new file does not exist. DB_PATH overrides the default.

Current schema tables:

| Table | Data stored | Sensitivity / preservation |
| --- | --- | --- |
| users | User IDs, email, name, avatar URL, creation time | Personal account data |
| auth_sessions | Session tokens, user IDs, creation/expiry | **Highly sensitive authentication data** |
| login_attempts | Provisional user IDs, connected-account IDs, timestamps | Authentication flow state |
| computers | User-scoped Orgo computer ID, status and errors | Remote PC ownership/state reference |
| screens | Bot-to-screen mapping and last-used time | Viewer/desktop routing state |
| bots | Bot names, instructions, settings, avatar, mode, effort, voice, generation counters | Core user configuration |
| rows | Conversation/task/activity rows and serialized body content | **Private user conversation data** |
| llm_items | Serialized model history, tool calls/results and provider-specific items | **Private conversation/tool state** |
| pending_turns | Serialized pending agent turn state | Must survive restart/update to avoid losing in-flight work |
| approvals | Tool approval requests, IDs, tool names, status and timestamps | User authorization state |
| policies | Per-user tool policies and modes | Security configuration |
| routines | Scheduled prompts, schedules, timezone, enabled/last-run state | User automation state |
| tasks | Bot task titles, states, notes and timestamps | User work data |
| memories | Persistent Bot memory text | **Private user context** |
| skills | Bot skill names and skill bodies | User content and potentially executable instructions |
| composio_sessions | Hosted Composio session IDs | Sensitive integration/session reference |

SQLite is configured with WAL and foreign keys. A consistent backup must account for the WAL sidecar, not just the main database file.

### B. Environment configuration and secrets

Current env.ts requires:
- XAI_API_KEY
- COMPOSIO_API_KEY
- ORGO_API_KEY
- SESSION_SECRET

Other configuration includes:
- XAI_MODEL
- APP_URL, SERVER_URL, PORT and HOST
- ORGO_WORKSPACE_ID, ORGO_RAM_GB, ORGO_CPU and ORGO_RESOLUTION
- ALLOWED_EMAILS and DEV_LOGIN
- DB_PATH

The app supports TEAMMATES_ and legacy GROKBOT_ environment-variable prefixes for some settings.

The root .gitignore excludes .env, .env.* (except .env.example), data/, *.db and *.db-*; this prevents normal Git tracking but does not create a backup.

Rules:
- Preserve the user's .env/configuration during an app update.
- Never overwrite it with a fresh example file.
- Never place raw secrets in a generic support bundle or unencrypted backup.
- Preserve SESSION_SECRET so existing sessions/cookies remain valid where intended.
- Store future provider keys in an OS-protected secret store; back up key-store references and use a secure, user-controlled recovery/export method where supported.

### C. Computer, browser and Library data

Current main:
- One Orgo computer is associated with each user, not one local PC per Bot.
- BOX_ROOT is /root/teammates on the hosted guest.
- Browser profiles live under /root/teammates/profiles/<botId>.
- Library/computer-created files live under /root/teammates/files.
- Older computers may have /root/grokbot linked to /root/teammates, so existing files and profiles remain in the legacy directory without being moved.
- Bot screen leases are stored locally in SQLite but the actual screen and guest data are remote.
- The app does not currently provide a complete local backup of the Orgo computer, browser profiles or Library files in the inspected code.

A future per-Bot PC architecture adds:
- One persistent VM disk per agent Bot.
- Per-Bot guest OS state, browser profile, cookies, downloads, local files and installed tools.
- Guest image/version metadata and guest-agent identity.
- Per-PC snapshots, backups, restore points and disk ownership.
- Local model weights and model metadata.
- Local MCP server packages, skills and connector configs.

These are separate data assets and must not be omitted from the update/backup manifest.

### D. Current update/backup implementation status

- Root package scripts provide dev, build, start and typecheck.
- Server package scripts provide dev, start, build and typecheck.
- The inspected server routes do not expose a complete backup, restore or app-update API.
- The README describes one-click updates, version display, backups and chat/settings preservation as product goals.
- The README's database rebrand instructions say to stop the server and rename data/grokbot.db plus any -wal and -shm sidecars to data/teammates.db; DB_PATH can override the default.
- No complete signed update package, staged updater, migration rollback manager, or backup verification workflow was found in the inspected main paths.

Do not describe the current main branch as having a verified data-safe updater until an end-to-end update/rollback test passes.

## 2. Data preservation inventory for future releases

Every release/update manifest should include a versioned list of all user data locations:

| Data category | Current location / status | Future target location | Update behavior |
| --- | --- | --- | --- |
| SQLite database | data/teammates.db or legacy data/grokbot.db; DB_PATH override | Stable app data directory | Preserve and migrate transactionally |
| SQLite WAL/SHM | Sidecars next to DB when active | Same DB directory | Use SQLite backup API; do not copy main DB alone while live |
| Environment config | Root .env or process environment | Stable protected config path | Preserve; never overwrite with defaults |
| API/provider secrets | Current .env; future OS secret store | Credential manager/Keychain/Secret Service | Preserve securely; never log/export plaintext |
| Chats/history | SQLite rows and llm_items | SQLite | Preserve all generations and tool results |
| Bot settings | bots table | SQLite | Preserve |
| Tasks/routines/memory/skills | SQLite | SQLite | Preserve |
| Pending approvals/turns | SQLite | SQLite | Preserve; recover safely after restart |
| Hosted computer IDs | computers/screens tables | Legacy adapter during migration | Preserve mapping until explicit migration/retirement |
| Library files | Current shared Orgo guest | Local shared Library and/or Bot-owned disk | Export, hash and verify before switching |
| Browser profiles | Current shared Orgo guest | One persistent directory/disk per Bot PC | Preserve cookies/history/downloads per Bot |
| Bot PC disks | Not present in current main; future feature | One independent disk per Bot | Never replace with blank disk during update |
| Guest images | Future local asset store | Versioned image cache | Update separately from app |
| Local model weights | Not present in current main; future feature | User-selected model directory | Preserve; no unnecessary re-download |
| MCP servers/skills | Mixed app records and future packages | Versioned local package store | Preserve user-installed versions/config |
| Logs/diagnostics | Process logs | Rotated local log directory | Preserve limited diagnostic history; redact |
| Backups | No complete built-in system confirmed | User-selected backup directory | Never overwrite last known-good backup |

## 3. SQLite backup safety

The current database uses WAL mode. In WAL mode, committed transactions may reside in the WAL file until checkpointed. The WAL is part of the database's persistent state; copying only the main database file while the app is running can omit committed transactions.

Preferred strategy:
1. Use SQLite's Online Backup API (the better-sqlite3 binding exposes a backup method) to create a consistent snapshot while the app is running, or quiesce/close the app and checkpoint safely before copying.
2. Write to a new temporary backup path, never overwrite the last known-good backup.
3. Verify the destination database opens.
4. Run PRAGMA integrity_check and PRAGMA foreign_key_check.
5. Compare schema version and expected table/row counts.
6. Hash the backup and write a manifest.
7. Atomically mark the new backup as verified only after all checks pass.

For a manual cold copy, stop all app/database processes cleanly and keep the database plus any required WAL/SHM sidecars together. Do not delete sidecars while a connection is open. Do not copy a live main DB file alone.

The app's database migration logic currently adds columns idempotently. Future migrations need an explicit schema version table and a tested rollback/restore plan; do not rely only on ad hoc PRAGMA table_info checks.

## 4. Backup design

### Backup types

- **Application backup:** SQLite snapshot, settings/config metadata, skills, task/routine/memory data, local files and a manifest.
- **Per-Bot PC backup:** each VM disk, guest metadata, browser profile, local workspace and installed guest tools.
- **Model backup:** model file manifest, model IDs, runtime version, license/provenance metadata; model weights may be large and can be excluded only with the user's explicit choice.
- **Secrets backup:** separate encrypted export/recovery flow for user-owned keys where supported; never include raw keys in a general archive.
- **Full recovery bundle:** application backup plus all selected Bot PC backups and required local assets.

### Backup behavior

- Default destination is local and user-selected.
- Optional external/NAS/USB destinations are explicit; no automatic cloud upload.
- Encrypt backups at rest with a user-controlled recovery key or OS-backed encryption.
- Do not store the only decryption key inside the backup itself.
- Use a manifest with app version, schema version, DB path, data categories, file counts, sizes, hashes, Bot IDs/PC IDs, guest image versions, model IDs, and timestamps.
- Back up each Bot PC independently so one restore does not overwrite siblings.
- Use incremental/deduplicated disk backups where safe, but preserve a restorable full baseline.
- Snapshots are rollback points, not backups; store backups separately from the live VM disk.
- Provide retention settings and show estimated disk use before deleting old backups.
- Never automatically delete the last known-good backup to make room.
- Support a “verify backup” action that checks archive integrity and sample/full restore.
- Do not include chat text, cookies, screenshots, or user files in diagnostic bundles unless the user explicitly selects those files.

### Exclusions by default

- Temporary build output, node_modules and disposable caches may be recreated.
- Raw API keys and OAuth refresh tokens are excluded from generic support bundles.
- Logs are redacted and rotated.
- Browser cache may be excluded only if cookies, profile settings, downloads and user-selected data are preserved.
- Model weights may be excluded from a compact backup only with a clear warning that they must be re-downloaded.
- VM snapshots must not be silently pruned; the user sees which restore points would be removed.

## 5. Restore and migration design

### Restore scopes

1. **Whole app restore:** database, configuration references, files and selected model/PC assets.
2. **Single Bot restore:** one Bot's settings/history/memory and its own PC disk/profile; sibling Bots remain unchanged.
3. **Single PC restore:** guest disk/profile only, with host-side PC ownership and guest identity revalidation.
4. **Settings-only restore:** non-secret app settings; no chats, disks or credentials.
5. **Cross-device migration:** export manifest and data; restore on a new host; re-enroll guest identities and revalidate hypervisor/runtime versions.

### Restore sequence

1. Verify backup signature/hash, manifest and encryption key.
2. Confirm target app/schema/hypervisor compatibility and available disk space.
3. Create a pre-restore backup of current state.
4. Quiesce the app and relevant Bot PC.
5. Restore the selected SQLite snapshot and files to staging.
6. Run integrity/foreign-key checks and validate ownership mappings.
7. Restore selected Bot PC disks without mounting duplicate writable copies.
8. Re-enroll guest-agent credentials where required; revoke stale identities.
9. Verify browser profile and local model metadata.
10. Start app and one Bot PC at a time; run health checks.
11. Show the user a restore report and any missing optional assets.
12. Keep the pre-restore backup until the user confirms success.

Never restore Bot A's disk under Bot B's identity. Never restore a guest disk with a stale credential and reconnect it to the host without re-enrollment.

## 6. Safe application update design

### Update package

- Versioned, signed update manifest.
- Authenticated source and verified signature/checksum.
- Exact supported app/DB/hypervisor/guest compatibility.
- Separate application binaries, guest images, model assets and hypervisor updates.
- No executable code downloaded from model output, connector output or untrusted URLs.
- User-visible release notes and data migration notes.

### Update state machine

1. **Check:** explicit user action or an allowed scheduled check; Local Only mode performs no network check.
2. **Download:** stage package to a temporary update directory; verify signature/hash before execution.
3. **Preflight:** verify OS/app version, disk space, active tasks, running Bot PCs, backup destination and required permissions.
4. **Quiesce:** pause new tasks; let active turns/tools finish or offer a clear cancel/wait choice; safely suspend/stop relevant PCs.
5. **Backup:** create and verify DB snapshot plus required data/PC backups.
6. **Stage:** install new binaries into a separate versioned directory; do not overwrite data directories.
7. **Migrate:** run schema migrations transactionally against a staged/backup-protected DB.
8. **Start:** launch updated app and verify liveness, readiness, DB integrity, local model and guest-agent compatibility.
9. **Canary:** start one Bot PC and verify viewer/files/tool execution; then resume remaining PCs.
10. **Commit:** mark new version active only after all critical health checks pass.
11. **Rollback:** if startup/health checks fail, switch back to previous app binaries and restore the pre-migration DB only if required; never delete or overwrite Bot disks.
12. **Report:** show installed version, previous version, result, backup location, migration status and any action required.

### Critical update rules

- Never overwrite the data directory with the new release archive.
- Never replace .env with .env.example.
- Never delete or regenerate SQLite database, WAL, SHM, chats, memories, tasks, skills or approvals.
- Never delete/recreate Bot PC disks to fix an application startup failure.
- Never update the hypervisor, guest image, local model runtime and app all in one opaque operation.
- Guest image updates are separate per-PC maintenance operations with their own backup/rollback.
- Hypervisor updates are separate and require compatibility checks.
- Do not auto-update while a Bot has an active computer task or an uncommitted file write.
- Keep at least one previous application version and one verified pre-update database backup until the new version is confirmed healthy.
- A rollback must not roll back user data to an older state without an explicit restore decision.
- The update UI should show current version, latest available version, update status, last successful update, and backup/rollback status.

## 7. Data-safe handling of the current legacy migration

The current README documents a database rename from data/grokbot.db to data/teammates.db and says to rename any -wal and -shm sidecars too.

A safer supported migration flow should:
- Detect both paths and report which DB is active.
- Stop/quiesce the app and confirm no database process is open.
- Create and verify a backup before renaming.
- Preserve the main DB and all sidecars as a consistent set, or use SQLite's backup API to create a new database file.
- Verify row counts, schema, foreign keys, chats, memories, tasks, Bot settings and session behavior.
- Keep the old database as a rollback copy until the new path is verified.
- Never overwrite an existing new DB with the legacy DB without explicit reconciliation.
- Respect DB_PATH and report the actual resolved path in diagnostics.

## 8. Secrets and security

- Backups containing session tokens, user emails, chat history or Bot disks are sensitive and must be encrypted.
- Keep secret backup separate from ordinary data backup; use OS-protected storage and a user-controlled recovery method.
- Never write raw secrets to update logs, diagnostics, README, GitHub issues or support bundles.
- The updater must not execute with broad administrator privileges unless the specific installer operation requires it.
- Verify update packages before execution; do not trust a server response body or manifest without signature validation.
- Keep backups outside the live data directory so app updates and cleanup cannot overwrite them.
- Restrict backup directories to the user account; use restrictive ACLs.
- On shared Windows machines, do not expose another OS user's app data or backup directory.
- On restore, revalidate Bot ownership and guest identity before starting any VM.
- If the host is compromised, local backups may also be exposed; full-disk encryption and secure host account practices remain necessary.

## 9. Acceptance tests

### Database

- Seed every current table with synthetic data, including auth sessions, rows, llm_items, pending turns, approvals, policies, routines, tasks, memories, skills and Composio session references.
- Run live backup while the database is in WAL mode and concurrent writes are occurring.
- Restore backup to a separate path and run integrity_check and foreign_key_check.
- Verify chats, tool outputs, pending approvals, settings and Bot state are identical to the backup snapshot.
- Simulate abrupt process termination and verify recovery uses the DB plus its WAL state safely.
- Test legacy DB rename and DB_PATH override without losing data.

### Files and Bot PCs

- Create unique Library files and browser-profile markers for multiple Bots.
- Back up and restore Bot A only; verify Bot B's files/profile/disk remain unchanged.
- Restore a PC disk and verify new guest identity enrollment; old credential is revoked.
- Verify model weights are preserved when included and clearly reported missing when excluded.
- Verify backup/restore never attaches one writable disk to two VMs simultaneously.

### Update

- Update with an existing .env, SQLite DB, WAL activity, chats, memories, pending approval, browser profiles, local models and Bot PC disks.
- Inject a failure during download, signature verification, preflight, staging, DB migration, app startup and guest health check.
- For every failure, verify the previous app version can be restored and all user data remains intact.
- Verify an update cannot overwrite .env or delete data/ or Bot PC disks.
- Verify Local Only can apply a signed offline update package without contacting the internet.
- Verify update UI displays current version and exact failure stage.
- Verify a second update can run after a failed/rolled-back attempt without corrupting state.

### Backup integrity and privacy

- Corrupt a backup file; restore must be blocked with a clear error.
- Use wrong encryption key; no partial restore or overwrite occurs.
- Scan generic support bundle for fake keys, session tokens, cookies, prompts, screenshots and browser profile data; none should be present.
- Verify backup manifest hashes and restore verification.
- Fill backup disk; app must stop safely and preserve last known-good backup.

## 10. Implementation priorities after owner approval

1. Stable app-data directory and explicit data inventory manifest.
2. SQLite online backup and verification (WAL-aware).
3. Per-Bot PC and file backup/restore adapters.
4. Encrypted local backup format and restore manifest.
5. Signed staged updater with data-directory exclusion and pre-update backup.
6. Transactional schema migrations and rollback manager.
7. Per-PC guest image update flow, separate from app/hypervisor updates.
8. Settings UI with current version, update state, backup status and recovery actions.
9. Hardware-in-loop tests for app crash, DB migration failure, VM disk persistence and restore.

## 11. Official sources and repository files

Repository:
- server/src/db.ts — SQLite path, WAL mode, foreign keys, current schema and idempotent column migrations.
- server/src/env.ts — DB_PATH, legacy database fallback, required secrets and environment configuration.
- server/src/routes.ts — current API routes; no complete update/backup/restore API found in the inspected file.
- server/src/computer.ts — hosted computer, browser profile and Library file paths.
- server/src/orgo.ts — remote computer API.
- server/src/agent/memory.ts — conversation history and compaction state.
- server/src/agent/loop.ts — pending turns and tool execution flow.
- server/src/composio.ts — hosted connector sessions.
- package.json and server/package.json — current scripts; no dedicated updater or backup script listed.
- .gitignore — .env, data, *.db and *.db-* are excluded from Git.
- README.md — manual legacy database rename and Orgo directory symlink notes; update/backup listed as product goals.

Official SQLite documentation:
- [SQLite Online Backup API](https://www.sqlite.org/backup.html) — consistent snapshots of a live database.
- [SQLite WAL documentation](https://www.sqlite.org/wal.html) — WAL sidecar is part of persistent database state; copying only the main file can lose committed transactions.
- [SQLite backup API C reference](https://www.sqlite.org/c3ref/backup_finish.html) — backup API behavior and concurrent use.

## Verification performed

- Inspected current SQLite schema, WAL configuration, DB path selection, environment variables, Git ignore rules, package scripts, server routes and README migration notes.
- Traced current hosted computer/browser/Library paths and identified data that is not in the local SQLite database.
- Confirmed the inspected main routes/package scripts do not contain a complete updater/backup/restore workflow.
- No backups, restores, migrations, update operations, credentials, VMs or user data were created or modified; no runtime tests were run.
