# Per-Bot PC backup, restore and migration design

**Status:** Research/design proposal (Task S, P1)  
**Repository baseline:** main, reviewed 2026-12-02  
**Related work:** Task L application data preservation (PR #29), Task M PC lifecycle (PR #30), Task I security model (PR #26), Task B VM backend comparison (PR #18), Task H Windows feasibility (PR #25).  
**Reference inspected:** local-grokbot branch feature/local-windows-runtime, including VMware snapshot helper and Windows updater.  
**Scope:** Design only. No VM, disk, snapshot, backup, restore or migration was performed; no runtime code changed.

## Executive recommendation

Treat every Bot PC as a durable, independently recoverable asset with its own VM identity, persistent disk, guest identity, browser profile, files and metadata. Backups must be **independent of the live VM disk**; a hypervisor snapshot is a short-term rollback point, not a backup.

The backup controller belongs in the host control plane and operates on one immutable PC ID at a time. It must coordinate with Task M's lifecycle controller, use Task O's authenticated host/guest channel for quiescing, and preserve Task I's isolation boundaries.

A restore must never attach one Bot's disk to another Bot by default. It must verify the backup manifest, disk ownership, guest identity, encryption and hashes before booting. Credential rotation/re-enrollment is required when restoring to a new host or replacing a guest identity.

## 1. Current state and reference audit

### Current Free-Grok-Bot main

- Current main has one user-scoped Orgo computer and per-Bot screen records; it has no per-Bot VM/disk registry.
- The database stores computer and screen references, but the guest disk/browser files are remote.
- No local per-Bot PC backup/restore/migration controller is present in the inspected main code.
- Task L (PR #29) covers the SQLite database, environment configuration, app-level chats/settings, hosted Library/browser data and safe application updates. This Task S design is specifically for each future Bot PC's guest disk and VM metadata.

### local-grokbot reference branch

- WSL2 desktop prototype stores Bot desktops as Linux users and directories inside one shared distro. It has no independently exportable VM disk per Bot; it does not satisfy the one-PC-per-Bot requirement.
- VMware helper creates one shared Debian VM and provides Status/Start/Stop/Restart/Snapshot commands. It explicitly states that app commands/viewer are not yet integrated with VMware and that the VM is shared.
- Snapshot command calls VMware's snapshot operation on the shared VM. It does not export an independent backup, verify a backup manifest, encrypt data, restore a Bot-specific disk, or migrate a VM.
- Windows updater stages new application code and keeps a code backup while excluding .env, data, local virtual environments, cache, logs, backups and updates from the code copy. That is a useful separation of application files from user data, but it is not a backup of WSL/VM disks or Bot PCs.

**Reuse decision:** adapt the lifecycle/snapshot command patterns only after there is a true one-VM-per-Bot backend. Do not reuse the shared WSL distro or shared VMware guest as a substitute for independent Bot PC backups.

## 2. Backup scope and manifest

Each PC backup is keyed by immutable PC ID and records:

| Asset | Required backup content | Notes |
| --- | --- | --- |
| Guest persistent disk | Full disk image or verified incremental chain | Includes OS, installed tools, user home, browser profile and Bot files. |
| VM definition | CPU/RAM/display/firmware/device configuration, virtual NIC model and disk attachment metadata | Store backend-neutral profile plus backend-specific config snapshot. |
| PC identity | PC ID, Bot ID, user ID, backend resource ID, guest identity ID and creation metadata | Do not silently reassign identity to another Bot. |
| Guest image provenance | Base image ID, version, checksum, package manifest and license metadata | Needed to reproduce or migrate guest. |
| Network config | Private network ID, assigned address metadata and egress policy | Never restore a stale address that conflicts with another PC. |
| Guest agent | Version, protocol version, enrollment state and public identity metadata | Private keys are separately encrypted or re-issued. |
| Browser state | Profile, cookies, extensions, downloads and browser config inside the guest disk | Sensitive; encrypted at rest. |
| Local workspace | Bot-owned files and installed skills/tool state on the guest disk | Must not include host-wide paths. |
| Snapshot chain | Snapshot IDs, parent IDs, timestamps and consistency status | Validate all parents before restore. |
| Backup integrity | Per-object size, checksum, encryption metadata and verification state | Detect truncation/tampering. |

A backup manifest must not contain raw API keys, OAuth tokens, session cookies, VNC passwords or guest private keys in plaintext. Secret references and recovery policy belong in the protected control-plane backup system (Task L), not the ordinary PC disk manifest.

### Manifest fields

Minimum fields:
- schemaVersion and backupFormatVersion;
- backupId, pcId, botId, userId;
- sourceBackend, sourceBackendVersion and host OS/hypervisor compatibility;
- disk format, logical size, allocated size, parent backup/snapshot IDs;
- guest image/version and guest-agent version;
- createdAt, consistency mode, quiesce result and source VM state;
- encryption algorithm/key reference (never the key itself);
- object list with relative path, size, checksum and storage type;
- manifest signature or authenticated integrity tag;
- restore compatibility hints and required conversion steps.

## 3. Consistency strategy

A live filesystem copy is not automatically a consistent guest backup. SQLite, browser databases, package managers and in-progress file writes may be active.

### Preferred sequence

1. Acquire the per-PC backup operation lease in the durable lifecycle queue.
2. Confirm PC ownership, disk identity, backend health and available backup storage.
3. Pause new computer tool execution for this Bot and wait for active guest writes/processes to reach a safe point.
4. Ask the guest agent to quiesce supported filesystems and flush application data; report which filesystems were successfully frozen.
5. Create a hypervisor snapshot or backend-native consistent disk checkpoint.
6. Release the guest freeze immediately after the snapshot boundary is established.
7. Export/copy the snapshot disk chain into a new backup staging directory/object.
8. Verify every object size and checksum; verify the snapshot chain is complete.
9. Write and sign the manifest; mark the backup verified only after all checks pass.
10. Release the operation lease and resume Bot work.

If guest quiescing is unsupported or fails, the controller must label the backup crash-consistent, warn the user and avoid claiming application-consistent recovery. Do not leave a guest frozen if snapshot creation fails; always run thaw in a finally/recovery path.

### Snapshot versus backup

| Mechanism | Purpose | Independent of live disk? | Suitable as only backup? |
| --- | --- | --- | --- |
| Hypervisor snapshot/checkpoint | Fast short-term rollback | Usually no; often depends on base disk and differencing chain | No |
| Full exported disk backup | Independent recovery copy | Yes, if copied and verified separately | Yes, with manifest and restore test |
| Incremental backup | Efficient recurring recovery | Depends on parent chain | Only while every parent is retained and verified |
| Guest file-level backup | Selective file recovery | Yes, if stored separately | Not enough to recreate a full Bot PC by itself |

Never delete a parent snapshot/disk while an incremental backup depends on it. A backup is not verified merely because the hypervisor returned exit code 0.

## 4. Backup storage and encryption

- Default to a user-selected local backup directory outside the application install folder and outside the live VM storage folder.
- Support external drive/NAS only when explicitly selected and validated.
- No automatic cloud upload; remote destinations require explicit user configuration and disclosure.
- Encrypt backup objects at rest using authenticated encryption (for example AES-256-GCM or an approved platform encryption facility).
- Use a user-controlled recovery key or OS-protected key store. The only decryption key must not be stored inside the backup itself.
- Support a recovery-key export with a clear warning and a separate secure storage instruction; never send it to logs or telemetry.
- Verify authentication tags and checksums before restore.
- Avoid custom cryptography; use maintained platform/library primitives and document key derivation/versioning.
- Use restrictive filesystem ACLs so only the app user and administrators can read backup data.
- Do not follow symlinks outside the PC disk staging root when packaging files.
- Avoid hardlinks to live disk blocks unless the backend/storage layer guarantees immutability and reference-count safety.

## 5. Full and incremental backup strategy

### First release

- Implement full independent backup first. It is easier to reason about and restore.
- Support a small user-visible retention policy (for example, keep the last N verified backups) but never delete the last known-good backup automatically.
- Show disk usage estimate and destination free space before starting.
- Allow pause/cancel only at safe chunk boundaries; incomplete staging artifacts are quarantined and cleaned after recovery.

### Later incremental backups

- Add block-level or changed-block tracking only after full backup/restore is reliable.
- Every incremental manifest records its exact parent backup and required chain.
- Periodically create a new full backup to bound restore time and chain length.
- Verify all parent objects before marking an incremental backup usable.
- Garbage collection computes reachability from retained verified restore points; it must never delete an object referenced by a retained chain.
- Deduplication must not cross user/PC security boundaries unless encryption and access controls are designed for it.

## 6. Restore workflow

Restore is destructive to the current writable disk if performed in place. Require a clear choice: restore into a new disk and keep the current disk, or explicitly replace the current disk after backup/confirmation.

### Safe restore sequence

1. Authenticate user and verify the selected PC belongs to the selected Bot.
2. Validate manifest signature, backup encryption, checksums, disk chain and compatibility.
3. Display the backup timestamp, source PC, disk size, guest version and any known limitations.
4. Acquire per-PC restore lease; stop the PC gracefully and wait for guest shutdown.
5. Snapshot or back up the current disk before replacement unless user explicitly chose not to retain it.
6. Restore into a new staging disk, never overwrite the only current disk.
7. Validate disk format, size, boot metadata and guest filesystem where possible.
8. Attach staging disk to the same PC identity in a non-running state.
9. Revoke old guest-agent/display credentials and issue a fresh guest enrollment identity.
10. Verify PC ID, Bot ownership, disk ID, guest-agent identity, network isolation and desktop health.
11. Boot with network egress restricted; run integrity and application health checks.
12. Promote the restored disk atomically only after checks pass; retain previous disk as rollback until user-defined retention allows deletion.
13. Record restore operation result and emit a safe event.

If any step fails, leave the last known-good disk untouched and return PC to a recoverable stopped/error state. Never boot a partially restored disk as healthy.

### Restore choices

- Restore same PC to previous point: preserves PC ID/Bot ownership, but rotates guest credentials and display sessions.
- Clone backup to a new Bot: requires explicit user confirmation, new PC ID, new disk ID and new guest identity; do not clone credentials or browser cookies by default.
- Export backup for migration: preserve source identity in manifest but require explicit ownership transfer and re-enrollment on destination.

## 7. Migration between hosts/backends

Migration includes more than copying a virtual disk. It must preserve Bot ownership while adapting VM configuration and network identity.

### Same backend, new host

- Export VM config and disk chain using backend-supported tools.
- Verify source VM is stopped or use a supported live-migration protocol; do not copy an actively changing disk.
- Copy backup to destination staging storage and verify checksums.
- Check destination CPU virtualization support, RAM/disk capacity, hypervisor version and guest compatibility.
- Create a new backend resource using the same immutable PC ID but a new backend resource ID.
- Recreate private network and firewall policy; do not reuse stale guest IP addresses.
- Re-enroll guest agent and rotate credentials.
- Boot, health-check and validate browser/files before declaring migration complete.

### Cross-backend migration

- Convert disk format using the source/destination hypervisor's supported conversion tool (e.g. VMDK/VHDX/VDI/qcow2); never rename file extensions as a conversion.
- Preserve partition table, bootloader, EFI/NVRAM requirements and virtual disk bus compatibility.
- Rebuild VM config from the backend-neutral resource profile; do not copy vendor-specific VMX/VirtualBox/Hyper-V config blindly.
- Reinstall/adjust guest drivers and guest tools where required.
- Keep the original source disk and backup immutable until destination boots and passes acceptance tests.
- Record conversion tool/version and pre/post checksums.
- Rollback by returning to source backend and source disk; never try to reverse a failed conversion in place.

## 8. Retention, deletion and ownership

- User controls retention count and destination; explain disk usage and last-known-good status.
- Never silently delete backups to make room; warn and block new backup if space is insufficient.
- A PC deletion flow must ask whether to keep/export/delete its backups and disk.
- Deleting a Bot must not silently delete its only backup.
- A backup clone cannot be assigned to another Bot without an explicit clone workflow and new identity.
- Keep a tombstone/manifest index after a PC is deleted so orphaned backup objects can be identified and cleaned intentionally.
- Account deletion needs a clear retention policy and a final confirmation before deleting backups.
- Expired backup cleanup is asynchronous, idempotent and auditable; partial deletion is reported and retried safely.

## 9. Resource planning and performance

Track:
- source disk logical/allocated size;
- estimated backup size and destination free space;
- snapshot chain length and age;
- read/write throughput and estimated duration;
- temporary staging disk space;
- host CPU/RAM load during compression/encryption;
- VM active state, current operation and guest quiesce duration.

Policy:
- Backup one PC independently; sibling PCs continue running unless the backend requires a broader pause.
- Limit concurrent full-disk exports to protect host I/O and memory.
- Stream large disks in bounded chunks; do not load a full disk into Node memory.
- Use resumable chunk uploads only when the destination supports integrity verification and cleanup of partial uploads.
- Do not suspend a PC mid-backup or allow update/migration to mutate the same disk.
- A snapshot is a short operation; exporting the disk may take much longer. Expose progress and cancellation semantics separately.

## 10. Failure and recovery matrix

| Failure | Required behavior |
| --- | --- |
| Host app crashes during guest quiesce | Recovery checks freeze state and thaws guest before returning it to service. |
| Snapshot creation fails | Thaw guest; keep original disk and existing snapshots unchanged. |
| Disk export is interrupted | Keep incomplete staging object quarantined; do not list it as a valid backup. |
| Backup destination fills | Stop safely, report required/free space, preserve live disk and previous backups. |
| Checksum mismatch | Mark backup corrupt/unverified; never offer restore as healthy. |
| Encryption key unavailable | Do not overwrite or delete backup; explain recovery-key requirement. |
| Incremental parent missing | Mark chain unusable; do not restore partial chain. |
| Restore fails before promotion | Keep current disk attached and bootable; discard staging disk only after diagnosis. |
| Restore fails after promotion | Reattach previous verified disk and restore previous PC state. |
| Guest agent identity mismatch | Keep network isolated; require re-enrollment; never trust mismatched guest. |
| Host migration loses network | Preserve source backup; reconfigure destination private network and re-enroll guest. |
| Cross-backend conversion fails | Retain original source disk and backup; do not replace source. |
| User deletes Bot during backup | Serialize lifecycle operations; cancel safely or finish verified backup before deletion policy applies. |
| Disk cleanup partially fails | Retain tombstone and orphan metadata; retry cleanup without touching sibling PCs. |

## 11. Security invariants

- Every backup/restore operation is authorized against user -> Bot -> immutable PC ownership.
- Backup object names and storage paths are generated from safe IDs; no user-provided path traversal.
- Backup data is encrypted and authenticated; manifest and every object are integrity-checked.
- No plaintext provider secrets, cookies or guest private keys in generic manifests/logs.
- Restore does not reuse stale guest credentials or network grants.
- No two Bots mount the same writable disk.
- Restore-to-new-Bot requires new PC/disk/guest identities.
- Guest-to-guest network remains blocked during restore validation.
- Hypervisor control credentials remain host-side.
- Support bundles contain only redacted backup metadata, never disk contents.

## 12. Acceptance tests

### Backup correctness
- Create three Bot PCs with unique marker files/browser profiles; back up each separately.
- Verify every backup manifest maps to one PC ID and one disk ID.
- Modify Bot A after backup; restore A and verify the earlier marker returns while B/C remain unchanged.
- Verify backup still restores after deleting/moving the original live VM directory.
- Run guest-quiesce and crash-consistency tests; manifest accurately reports the consistency mode.
- Corrupt one chunk; checksum/authentication fails and restore is blocked.
- Fill destination disk; live PC and previous verified backup remain intact.

### Restore and identity
- Restore same PC; verify PC ID/Bot ownership stable, disk restored and guest credentials rotated.
- Clone to new Bot; verify new PC/disk/guest IDs and no credential/browser-cookie copy by default.
- Interrupt restore at each phase; original disk remains recoverable.
- Attempt to restore Bot A's backup as Bot B without clone authorization; reject.
- Verify restored PC cannot access sibling PC or host folders.

### Migration
- Move a stopped PC to another host with same backend; validate boot, files, browser profile and guest agent.
- Convert a disk between two supported formats; verify filesystem, boot and data checks.
- Simulate destination failure; source remains bootable and backup intact.
- Verify network address is reallocated and guest re-enrollment required.

### Retention and cleanup
- Keep last known-good backup despite quota pressure.
- Delete Bot with keep-backup choice; backup remains recoverable.
- Delete Bot with delete-backup choice; verify only selected PC objects removed.
- Simulate partial object deletion; tombstone and retry cleanup correctly.

## 13. Related sources

- [Task L: application data preservation audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/29)
- [Task M: per-Bot PC lifecycle](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/30)
- [Task I: PC isolation security model](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/26)
- [Task B: local VM backend comparison](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/18)
- [Reference VMware lifecycle/snapshot helper](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/scripts/manage-vmware-bot-host.ps1)
- [Reference VMware backend status](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/docs/VMWARE_BOT_HOST.md)
- [Reference staged Windows updater](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/scripts/update-windows.ps1)

## Verification performed

- Reviewed Task L application-data inventory and Task M PC lifecycle/ownership model.
- Inspected the reference VMware snapshot helper and confirmed it operates on one shared VM and creates snapshots only; it is not a per-Bot backup/restore system.
- Inspected the reference updater's code/data exclusions; this is application-code rollback, not VM disk backup.
- No VM, snapshot, backup, restore or migration was executed; no runtime code or tests changed.
