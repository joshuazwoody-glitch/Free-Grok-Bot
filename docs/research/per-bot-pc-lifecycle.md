# Per-Bot PC lifecycle and control-plane design

**Status:** Research/design proposal (Task M, P0)  
**Repository baseline reviewed:** main as of 2026-12-02  
**Related research:** Task A architecture audit, Task B backend comparison, Task G offline matrix, Task H hardware feasibility, Task I security model, Task O local networking design, Task Q diagnostics.  
**Scope:** Documentation only. No runtime lifecycle, API, database, guest agent or UI code changed.

## Executive recommendation

The host app should be the durable **control plane** for every Bot PC. It owns the immutable Bot-to-PC mapping, lifecycle state, backend resource ID, persistent disk ID, guest identity, operation queue, health history, resource reservations and user authorization.

Every agent Bot receives a unique PC identity and persistent disk at Bot creation. The VM can remain powered off until needed, but lazy boot is not lazy ownership. If provisioning cannot complete because the host lacks capacity or the hypervisor is unavailable, the Bot must remain explicitly assigned to a PC in a blocked/error state; it must never borrow another Bot's VM or screen.

Lifecycle operations must be durable and idempotent. In-memory locks alone are not enough because the host process can restart while a VM is creating, starting, stopping, or restoring.

## 1. Current architecture and lifecycle gap

Current main:
- One computer record is keyed by user ID, with one Orgo computer ID.
- Bot screen leases are keyed by Bot ID but point to screens on that shared computer.
- Provisioning is user-scoped and deduplicated with an in-memory in-flight map.
- Computer state is stored as a user-level status.
- Idle suspension evaluates the user's Bots and suspends the one shared computer.
- VNC/screenshot/tool routes resolve a Bot's screen after resolving the shared user computer.
- There is no Bot-owned VM/disk registry, guest-agent heartbeat, per-PC operation history, per-PC backup/restore record or durable PC state machine.

The current in-memory provisioning/suspension maps can prevent duplicate work inside one running process, but they do not provide durable idempotency across process crashes or multiple app instances.

## 2. Target ownership model

```text
User
 ├── Bot A ── PC A (immutable ownership)
 │            ├── VM UUID A
 │            ├── persistent disk A
 │            ├── guest identity A
 │            ├── private network identity A
 │            └── lifecycle / health / snapshots / backups A
 ├── Bot B ── PC B
 │            └── independent resources
 └── Bot C ── PC C
              └── independent resources

Host control plane
 ├── durable Bot-to-PC registry
 ├── operation queue + idempotency
 ├── backend adapter (VirtualBox / VMware / Hyper-V / QEMU)
 ├── guest-agent enrollment and RPC
 ├── local network broker
 ├── viewer relay
 ├── quota/resource scheduler
 ├── health/diagnostics
 └── backup/restore/deletion controller
```

### Ownership invariants

1. Each agent Bot has exactly one active PC ownership record, identified by a stable PC ID.
2. A PC belongs to exactly one Bot and one user; the mapping is enforced server-side.
3. Each PC has a unique VM resource and persistent disk; no two Bots share a writable disk.
4. VM power state is independent per PC.
5. A PC ID and disk identity survive app restart, host reboot and VM recreation.
6. A guest can authenticate only as its own PC; it cannot choose another Bot ID.
7. Viewer, screenshot, shell, browser and file tools all resolve through the same Bot-to-PC ownership mapping.
8. A PC can be stopped, backed up, restored or deleted without affecting sibling PCs.
9. Group-chat/room records are not agent PCs unless deliberately promoted to executable Bots.
10. Resource exhaustion may block VM boot/provisioning, but never causes one Bot to reuse another Bot's PC.

## 3. Durable state model

### PC states

| State | Meaning | Allowed next states |
| --- | --- | --- |
| assigned | Bot has a durable PC ID and disk reservation; VM may not yet exist. | provisioning, blocked, deleting |
| provisioning | VM definition, disk, private network and guest image are being prepared. | stopped, starting, blocked, error, deleting |
| blocked | PC assignment exists, but a prerequisite/capacity condition prevents provisioning or start. | provisioning, starting, deleting |
| stopped | VM exists and persistent disk is attached; guest is powered off. | starting, restoring, backing_up, deleting |
| starting | Backend start requested; VM/guest is booting. | running, recovering, error, stopping |
| running | Guest OS and guest agent are healthy. | idle, suspending, stopping, recovering, error |
| idle | No active turn/process/viewer; eligible for per-PC idle policy. | running, suspending, stopping |
| suspending | Guest is being suspended or shut down safely. | suspended, running, recovering, error |
| suspended | PC state/disk persists; guest is paused or safely stopped according to backend policy. | starting, running, restoring, deleting |
| stopping | Graceful shutdown requested. | stopped, recovering, error |
| backing_up | Consistent per-PC backup/snapshot operation is running. | previous state, error |
| restoring | A selected backup/snapshot is being restored and validated. | stopped, starting, error |
| recovering | Controller is reconciling backend resource, disk and guest-agent state. | running, stopped, blocked, error |
| error | A failure needs user/system recovery. | recovering, provisioning, starting, deleting |
| deleting | User-approved deletion is in progress; credentials/network are being revoked. | deleted, error |
| deleted | VM and selected disk deletion completed; tombstone retained for audit. | terminal |

Do not use one generic “computer status” for all aspects. VM power state, guest-agent health, desktop readiness, model-service health, viewer status and network status are separate dimensions.

### Separate health dimensions

- **Backend health:** hypervisor/API responds; VM resource exists.
- **VM power:** running, stopped, paused, unknown.
- **Guest OS health:** boot ID, uptime, disk space, process health.
- **Guest-agent health:** authenticated heartbeat and protocol version.
- **Desktop readiness:** display server and streaming endpoint are ready.
- **Network health:** host-only connection and allowed egress status.
- **Model health:** host/local model runtime available; not a guest-VM readiness prerequisite.
- **Viewer health:** active browser relay/session; not a PC lifecycle state.

A VM may be running while the guest agent is offline. A guest agent may be healthy while the model service is unavailable. Diagnostics must report these separately.

## 4. Durable data model

Conceptual schema (not a migration):

```ts
interface BotPc {
  pcId: string;
  userId: string;
  botId: string;                  // unique owner
  backend: 'virtualbox' | 'vmware' | 'hyperv' | 'qemu' | 'cloud';
  backendResourceId?: string;
  diskId: string;
  guestImageId: string;
  guestIdentityId: string;
  networkId: string;
  state: PcState;
  vmPowerState: 'running' | 'stopped' | 'paused' | 'unknown';
  guestAgentState: 'online' | 'offline' | 'unknown';
  desktopState: 'ready' | 'not_ready' | 'unknown';
  resourceProfileId: string;
  createdAt: number;
  updatedAt: number;
  lastHeartbeatAt?: number;
  lastStartedAt?: number;
  lastStoppedAt?: number;
  lastErrorCode?: string;
  lastErrorAt?: number;
}
```

Additional durable tables/records:
- **pc_operations:** operation ID, PC ID, user ID, action, idempotency key, state, attempt, timestamps, progress, result code and safe error details.
- **pc_events:** append-only state transition/event history with correlation ID.
- **pc_health:** periodic health snapshots with bounded retention.
- **pc_snapshots:** backend snapshot ID, disk ID, label, consistency state, creation time and metadata.
- **pc_backups:** backup ID, manifest, destination, encryption metadata, hashes, verification state and restore status.
- **pc_credentials:** opaque secret-store reference and guest certificate status; never raw credential values.
- **pc_networks:** private network ID, guest identity, assigned address and policy reference.

Use foreign keys/unique constraints for one active PC owner per Bot and immutable ownership. Deletion should retain a tombstone/audit record rather than erasing all lifecycle evidence.

## 5. Lifecycle operation contract

Every operation must:
- Authenticate the user and verify Bot ownership.
- Resolve Bot ID to PC ID on the host; ignore client-supplied backend resource IDs.
- Validate the current PC state and policy.
- Create a durable operation record before calling the hypervisor.
- Use an idempotency key scoped to PC ID + action + request identity.
- Acquire a durable per-PC operation lease/lock.
- Perform the backend operation through a provider-neutral adapter.
- Reconcile backend state after timeouts; do not assume a timeout means the operation failed.
- Persist final state and an event before acknowledging success.
- Release the operation lease safely on success, failure or recovery.
- Emit progress/health events without secrets.

### Conceptual API surface

| Operation | Purpose | Idempotency behavior |
| --- | --- | --- |
| Ensure PC | Verify assignment and create missing VM/disk for the existing PC identity. | Repeated calls return the same PC; never create duplicates. |
| Get PC | Return state, health, resource profile and safe diagnostics. | Read-only. |
| Start PC | Boot this Bot's VM and wait for guest-agent readiness. | If already running, return current operation/state. |
| Stop PC | Graceful guest shutdown, then backend stop if timeout policy permits. | If already stopped, return stopped. |
| Suspend PC | Save/suspend only this PC after checking active work/viewers. | If already suspended, return suspended. |
| Resume PC | Resume the same VM and disk. | If already running, return running. |
| Snapshot PC | Create a labeled point-in-time snapshot if backend supports it. | Stable operation ID; never overwrite another snapshot. |
| Backup PC | Create a verified independent backup of the disk and metadata. | Unique backup ID; retries reconcile partial artifacts. |
| Restore PC | Restore selected backup/snapshot after user confirmation and credential re-enrollment. | Never mount duplicate writable disks. |
| Delete PC | Apply keep/export/delete policy, revoke identity and remove selected resources. | Repeated deletion returns tombstone/final state. |

API names are conceptual; final route names should be aligned with existing Hono route conventions.

## 6. State transition rules

### Assign and provision

1. Bot creation transaction creates Bot record plus PC ID, disk ID and provisioning intent.
2. A durable operation is queued with idempotency key.
3. Controller reserves disk and resource budget.
4. Backend creates VM definition and attaches the unique persistent disk.
5. Guest image is installed/imported and private network attached.
6. Guest enrollment credential is created and stored in host secret store.
7. Guest agent enrolls; host verifies identity and protocol version.
8. PC becomes stopped/ready for first boot or starts if user requested it.

If disk capacity is insufficient, retain the PC assignment and report blocked. Do not silently omit the PC or use a shared resource.

### Start

1. Verify user/Bot ownership and resource budget.
2. Acquire per-PC lifecycle lease.
3. Reconcile backend resource and disk identity.
4. Start VM if stopped/suspended.
5. Wait for guest agent heartbeat and OS readiness.
6. Verify desktop readiness if computer tools/viewer require it.
7. Mark running only after the required readiness checks pass.
8. Return the exact PC ID and operation ID.

A running VM without a guest agent is not fully ready for computer tools.

### Stop and suspend

- Graceful guest shutdown first.
- Wait for active tool processes and file writes to finish.
- If timeout occurs, expose a force-stop action with data-loss warning; never force-stop silently.
- Suspend only when the backend supports safe state preservation and the disk is consistent.
- A PC with an active turn, active viewer control session, guest process, pending file write or uncommitted tool action must not be suspended automatically.
- A pending approval may permit suspend only after the operation has durably paused and its state is stored.

### Snapshot and backup

- Snapshot is a rollback point, not a backup.
- Use guest filesystem freeze/quiesce where supported before a consistent snapshot.
- Record the disk identity, guest image version, PC ID and timestamp.
- Backups must be independent of the live VM disk and verified.
- Do not delete old snapshots/backups automatically to free space.

### Restore

- Verify backup manifest and checksums.
- Stop the PC and ensure no duplicate writable disk is attached.
- Restore into the same PC identity or an explicitly approved new identity.
- Revoke old guest credentials and issue a new guest identity if required.
- Verify guest-agent identity, disk and ownership before marking ready.
- Do not alter sibling Bot PCs.

### Delete

- Require explicit keep/export/delete policy for the disk and user data.
- Stop PC, revoke guest identity, close viewer sessions, remove network authorization.
- Delete only backend resources whose immutable ownership record matches the PC.
- Keep a tombstone and cleanup result.
- If deletion partially fails, report orphaned resource IDs safely and retry cleanup; never hide the failure.

## 7. Durable operations and idempotency

The current in-memory inflight/suspending maps are process-local. Target lifecycle operations need database-backed recovery.

Suggested operation states:
- queued
- claimed
- running
- waiting_for_backend
- waiting_for_guest
- completed
- failed_retryable
- failed_terminal
- cancelled
- needs_user_action

Rules:
- A unique idempotency key prevents duplicate create/start/stop/restore operations.
- The controller records intent before external backend calls.
- On timeout, query backend state before retrying.
- If the VM exists but the database update failed, reconcile and attach it to the original PC record; do not create a second VM.
- If the database says running but backend says missing, mark recovering/error and preserve disk metadata.
- If the worker crashes, operation lease expires and another worker can resume safely.
- State transitions use compare-and-swap/version numbers to prevent stale workers overwriting newer state.
- Emit state events through a durable outbox so an app crash between DB commit and SSE publish does not lose the event.
- Do not keep long-lived backend operations only in an in-memory Promise.

## 8. Resource accounting and scheduling

Track per PC:
- Configured and actual vCPU.
- Configured and actual RAM.
- Disk maximum, allocated and free space.
- Snapshot/backup size.
- VM power state and idle time.
- Guest agent and desktop readiness.
- Active turns, running tool processes and viewer sessions.
- Network policy and egress mode.

Track user/host aggregate:
- Total physical RAM and available RAM.
- Host reserve.
- Local model runtime memory.
- Running VM memory and CPU.
- Free disk and reserved disk for every Bot PC.
- Concurrent VM cap.
- Pending provision/start queue.

Policy:
- Every Bot keeps its own persistent PC/disk, even if stopped.
- Only the number of VMs the host can safely support may run simultaneously.
- A start request may queue or be blocked with a reason; it must never reuse another Bot's VM.
- Model runtime can be a host-local shared service to avoid duplicating model weights, but each request and conversation remains Bot-scoped.
- Idle policy is per PC, not per user.
- Local-only mode has no cloud computer fallback.

## 9. Health, diagnostics and events

### Health check cadence

Provisional starting values for POC:
- Guest agent heartbeat every 15 seconds while VM is running.
- Mark guest agent stale after 45 seconds without heartbeat.
- Mark disconnected after a bounded additional grace period and backend inspection.
- Do not mark the VM failed solely because the guest agent missed one heartbeat.
- Use backend inspection to distinguish VM stopped, host network issue, guest boot failure and guest-agent failure.

These timings must be tuned from measured startup and network behavior.

### Event contract

Suggested events:
- pc.assigned
- pc.provisioning.started
- pc.provisioning.progress
- pc.state.changed
- pc.health.changed
- pc.guest_agent.connected
- pc.guest_agent.disconnected
- pc.viewer.connected
- pc.viewer.disconnected
- pc.operation.progress
- pc.operation.completed
- pc.operation.failed
- pc.backup.completed
- pc.restore.completed
- pc.deletion.completed

Each event includes:
- event ID and correlation ID;
- user ID and Bot ID;
- PC ID;
- operation ID if relevant;
- state/health version;
- timestamp;
- safe error code and actionable detail.

Never include API keys, guest certificates, VNC passwords, full command output or private user data in events.

## 10. Failure and recovery matrix

| Failure | Required controller behavior |
| --- | --- |
| Host app crashes during PC creation | Reconcile durable intent with backend; attach existing VM/disk to same PC ID or continue provisioning. |
| Duplicate create/start request | Return existing operation/state; do not create another VM. |
| Hypervisor unavailable | Keep PC assigned, state blocked; no cloud fallback in Local Only. |
| VM exists but disk missing | Mark error; preserve metadata; never create a blank disk over an existing identity. |
| Disk exists but VM definition missing | Offer recovery/recreate VM definition while reusing verified disk; do not format disk. |
| Guest agent offline, VM running | Report guest-agent failure separately; attempt bounded reconnect; keep disk. |
| Guest agent certificate revoked | Reject RPC/viewer; require re-enrollment. |
| Host-only network unavailable | Report network/guest stage; do not open broad firewall ports automatically. |
| Host runs out of RAM | Stop new starts; preserve stopped PC identities and disks; do not evict/reassign. |
| Host runs out of disk | Block new disk growth/provisioning; preserve current data and last known-good backups. |
| VM deleted externally | Mark missing; retain disk/backup metadata; ask before recreating. |
| Snapshot fails | Keep live PC unchanged; report failure; do not delete existing snapshots. |
| Restore interrupted | Keep restore operation recoverable; never boot a partially restored disk as healthy. |
| One Bot PC crashes | Recover that PC only; siblings continue. |
| User deletes Bot | Follow explicit disk policy; revoke credentials and close only that Bot's sessions. |
| User deletes account | Durable cleanup enumerates every PC and reports partial failures. |

## 11. Security invariants

- Guest identity is unique, revocable and validated on every RPC.
- Host-only network; guest-to-guest blocked by default.
- No raw VNC/RDP/management sockets exposed to LAN/public internet.
- Provider keys remain in host secret store.
- No host home-directory/shared-folder mounts by default.
- Viewer ownership resolves from authenticated session to Bot to PC; client-supplied PC IDs are not trusted.
- Bot A cannot stop, snapshot, restore or delete Bot B's PC.
- A guest cannot invoke hypervisor lifecycle operations.
- Every state-changing operation checks user authorization and policy.
- Restore triggers guest credential revalidation.
- Deletion requires explicit data-retention choice.
- Local Only blocks all external egress; no hosted VM fallback.

See Task I security threat model for the full trust boundary and adversarial test matrix.

## 12. Acceptance tests

### Ownership and assignment

- Create multiple Bots; verify each receives unique PC ID, VM identity, disk ID and guest identity.
- Verify PC assignment occurs at Bot creation; VM boot may be lazy but PC ownership/disk is not.
- Create a subagent that uses computer tools; verify it receives its own PC.
- Create a group-chat room; verify it is not treated as an agent PC unless promoted.

### Lifecycle independence

- Start A and B; stop A; verify B remains running.
- Suspend A; resume A; verify its disk and browser state persist.
- Stop all VMs and restart host app; verify each PC is reconciled to the same ID/disk.
- Crash host during provisioning/start/stop/restore; verify idempotent recovery.
- Delete A with keep-disk policy; verify B is unchanged and A disk is not accessible until explicit reassignment.

### Health and events

- Stop guest agent while VM remains running; health reports guest-agent offline, not VM missing.
- Stop viewer; PC remains running if active work exists.
- Lose host-only network; health identifies network failure and does not enable broad egress.
- Verify state event outbox publishes after restart if host crashed after DB commit.
- Verify stale worker cannot overwrite a newer lifecycle state.

### Resource management

- Fill host memory/disk to thresholds; new start/provision is blocked with exact reason.
- Verify per-PC idle policy suspends only the idle PC.
- Verify active turn/viewer/process prevents automatic suspend.
- Verify PC count can exceed active VM concurrency without sharing a VM.

### Local mode

- Disconnect WAN; provision/start/stop local Bot PCs through local hypervisor.
- Verify no Orgo/hosted computer API is called.
- Verify Bot messaging and viewer work over host-only network.
- Verify Local Only never falls back to cloud computer.

## 13. Related source files and research

- server/src/db.ts — current computers/screens tables and SQLite persistence.
- server/src/computer.ts — user-scoped computer provisioning, in-memory inflight/suspend maps, screen leasing, shared VM lifecycle.
- server/src/orgo.ts — backend operations.
- server/src/idle.ts — user-level idle and viewer accounting.
- server/src/vnc.ts — viewer relay and PC/screen lookup.
- server/src/agent/loop.ts — per-Bot work queue and pending turns.
- server/src/agent/subagents.ts — hidden child Bot lifecycle.
- server/src/types.ts — current ComputerState type.
- server/src/lib/hub.ts — current in-process event fan-out.
- [Task A architecture audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/16)
- [Task B VM backend comparison](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/18)
- [Task I security model](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/26)
- [Task O local networking design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/13)
- [Task Q diagnostics design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/15)

## Verification performed

- Compared the current user-scoped computer/screen lifecycle with the per-Bot ownership requirement.
- Defined a durable state machine, operation contracts, event model, idempotency and recovery behavior.
- No runtime code, schema, API routes, guest agent, hypervisor, UI or tests were changed or run.
