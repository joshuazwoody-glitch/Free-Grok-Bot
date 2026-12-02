# Per-Bot PC architecture audit

**Status:** Research/design proposal (Task A, P0)  
**Repository baseline reviewed:** `main` as of 2026-12-02  
**Scope:** Documentation only. No computer runtime, agent loop, database schema, or UI source changed.

## Executive finding

The current application does **not** give every Bot its own PC. It provisions **one Orgo Linux computer per user** and leases separate X11 desktop screens to that user's Bots. Each Bot can have a distinct screen lease and Chrome profile directory on the shared computer, but those are not independent operating systems or machines.

This distinction is a hard architectural gap, not a naming issue:

- The `computers` table is keyed by `user_id`, not `bot_id`.
- The Orgo computer is created with a user-scoped idempotency key.
- The `screens` table maps each Bot to a screen on the user's shared computer.
- There is a hard maximum of four screens, with least-recently-used lease eviction.
- Bot files and browser profiles are directories under the shared guest filesystem.
- Subagents are Bot records with their own context and screen lease, not their own VM.
- Viewer and computer control first resolve the user's shared computer, then a Bot's screen.
- Deleting a Bot removes its screen lease and Bot database row; there is no Bot-owned PC disk or VM lifecycle to clean up.

**Target requirement:** every actual agent Bot (including hidden subagents) must own one independent, persistent PC/VM identity with its own guest OS, disk, processes, browser profile, installed tools, desktop, lifecycle, health, viewer session, and recovery boundary. A separate desktop, X server, browser profile, container process, or Unix user inside a shared VM does not satisfy this requirement.

Group-chat/room records are coordination surfaces rather than autonomous agent PCs; they should not silently receive a machine unless the product later defines them as executable agents.

## 1. Current architecture map

### Ownership and persistence

```text
User
 ├── Bots (many; bots.user_id)
 │    ├── conversation rows / LLM history
 │    ├── tasks, routines, memories, skills
 │    └── screens (bot_id -> screen_id)  ─────────────┐
 │                                                   │
 └── computers (one row keyed by user_id)             │
      └── orgo_id -> one shared Orgo Linux VM         │
           ├── default X11 screen                     │
           ├── screen-... X11 desktops                │
           ├── /root/teammates/profiles/<botId>        │
           └── /root/teammates/files                  │
                                                    │
Bot viewer / computer tools resolve user computer ───┘
```

Relevant schema in `server/src/db.ts`:

- `computers(user_id PRIMARY KEY, orgo_id, status, error, updated_at)`
- `screens(bot_id PRIMARY KEY, user_id, screen_id, last_used_at)`
- `bots(id PRIMARY KEY, user_id, ...)`
- Conversation, model-history, task, routine, memory, and skill tables are Bot-keyed.

The schema has no Bot-owned VM/PC record, per-PC disk identifier, guest-agent identity, PC lifecycle history, VM resource policy, or per-PC backup record.

### Provisioning and use sequence today

```mermaid
sequenceDiagram
  participant User
  participant API as Hono API
  participant DB as SQLite
  participant Agent as Bot agent loop
  participant Computer as computer.ts
  participant Orgo as Orgo API
  participant Guest as Shared Linux VM

  User->>API: Create Bot
  API->>DB: INSERT bots row
  Note over API,DB: No computer is provisioned here
  User->>Agent: Ask Bot to use its computer
  Agent->>Computer: screenFor(userId, botId)
  Computer->>DB: Read computers by user_id
  alt No shared computer exists
    Computer->>Orgo: Create one user-scoped computer
    Orgo-->>Computer: Shared computer UUID
    Computer->>DB: Save computers row
    Computer->>Guest: Prepare shared guest directories
  else Shared computer exists
    Computer->>Orgo: Get/start/resume shared computer
  end
  Computer->>DB: Reuse or allocate Bot screen lease
  Computer->>Guest: Prepare screen/browser profile
  Guest-->>Agent: Shared guest desktop
  Agent-->>User: Tool result / screenshot
```

### Bot creation

- `server/src/routes.ts` handles `POST /api/bots` by calling `createBot`.
- `createBot` inserts a Bot row and emits a roster event.
- It does not call `ensureComputer`, `screenFor`, or Orgo.
- The first computer action later triggers computer provisioning.
- A primary Bot is created when a user account is first created, but this also does not create a dedicated computer.

### Computer provisioning and lifecycle

In `server/src/computer.ts`:

- `rowFor(userId)` creates/reads the single computer row for the user.
- `ensureComputer(userId)` deduplicates concurrent provisioning by user ID using an in-memory `inflight` map.
- A missing computer is created via `orgo.createComputer`; the idempotency key is user-scoped (`teammates-box-<userId>`).
- Existing computers are queried, resumed, or started.
- `waitRunning` polls every three seconds for up to four minutes.
- The stored computer status is emitted to the user-level event hub.
- A 404 clears the user's Orgo ID and all that user's screen leases.
- `suspendComputer(userId)` suspends the shared user computer.
- `refreshComputer(userId)` refreshes the same user-scoped resource.
- Idle suspension in `server/src/idle.ts` evaluates all Bots for a user, then suspends the one shared computer when no Bot turn or viewer is active.

The lifecycle API is user-scoped, not Bot-scoped. One Bot's idle state cannot independently suspend or preserve only that Bot's PC.

### Screen assignment

- `screenFor(userId, botId)` first calls `ensureComputer(userId)`.
- It reuses the Bot's stored screen lease if the screen still exists.
- The primary Bot may use the shared computer's default screen.
- Other Bots use existing or newly created screens.
- `MAX_SCREENS = 4`.
- Once at capacity, the implementation evicts a least-recently-used screen lease (preferring idle non-default Bot screens), attempts to close the evicted Bot's Chrome process, and reuses that screen.
- Browser profiles are separated by directory: `/root/teammates/profiles/<botId>`.
- Library files are under `/root/teammates/files` on the shared guest.

This gives some application-level separation but not OS, kernel, disk, process, network, or administrator isolation.

### Agent and subagent assignment

- `server/src/agent/loop.ts` runs an in-process serial queue per Bot ID.
- Native computer tools in `server/src/agent/tools.ts` route through `screenFor(userId, botId)` / the shared computer abstraction.
- `send_to_bot` delivers messages to another Bot's queue; it does not create a machine-to-machine network.
- `server/src/agent/subagents.ts` creates hidden child Bot records with their own conversation/context and instructions. Its comment describes an “own computer screen”; the implementation does not provision a separate VM. Their computer tools resolve to a screen lease on the parent's user's shared computer.
- Subagents are capped at four active children per parent. Deleting a subagent removes its screen lease and Bot row, not a PC resource.

### Viewer and control path

- `server/src/routes.ts` exposes `GET /api/bots/:id/screenshot`; it finds the user's running computer row and the Bot's screen lease, then asks Orgo for a screenshot.
- The WebSocket route in `server/src/vnc.ts` authenticates the user session and Bot ownership, then calls `screenFor(userId, botId)`.
- The relay fetches the shared computer's VNC password and connects to Orgo websockify with the selected screen ID.
- Watch mode filters keyboard, pointer, and clipboard input.
- `server/src/idle.ts` counts viewers by user ID, so any Bot viewer keeps the shared computer awake.

The viewer is Bot-selected but computer-owned by the user.

### Deletion and cleanup

- `DELETE /api/bots/:id` unschedules the Bot's routines, deletes its screen mapping, and deletes the Bot row.
- Foreign-key cascades remove Bot-owned database rows.
- No independent machine is stopped, snapshotted, archived, or deleted because no Bot-owned machine exists.
- User deletion cascades the user computer row in SQLite, but cloud computer cleanup is not represented as a per-Bot lifecycle in this code path.

## 2. Requirement gap matrix

| Requirement | Current implementation | Meets one-PC-per-Bot? |
| --- | --- | --- |
| Independent guest OS per Bot | One Linux guest per user | **No** |
| Persistent disk per Bot | One shared VM disk | **No** |
| Independent kernel/process namespace | Shared guest OS and kernel | **No** |
| Per-Bot desktop | Separate X11 screen lease | Partial UI separation only |
| Per-Bot browser profile | Separate Chrome profile directory | Partial data separation only |
| Per-Bot installed tools/packages | Shared guest package environment | **No** |
| Per-Bot network identity/egress policy | Shared guest network | **No** |
| Per-Bot VM lifecycle | User-level create/start/resume/suspend | **No** |
| Per-Bot health/heartbeat | No guest agent or per-PC heartbeat contract | **No** |
| Per-Bot viewer | Bot-selected screen over shared VNC upstream | Partial |
| Per-Bot backup/restore | No Bot-owned PC disk/snapshot model | **No** |
| Per-Bot resource limits | Orgo resource sizing is per shared user VM | **No** |
| Per-Bot subagent computer | Subagent is another Bot row/screen lease | **No** |
| Concurrent Bot PCs beyond four | Screen leases evict/reuse at four | **No** |
| Host-mediated Bot messaging | In-process Bot queues / shared DB | Not a PC isolation feature |

## 3. Target architecture

### Core ownership model

Introduce a durable PC registry keyed by Bot ID (or a stable PC ID with a unique Bot owner), not a user-level computer singleton.

```text
User
 ├── Bot A ── PC A
 │            ├── independent guest OS + kernel
 │            ├── persistent disk A
 │            ├── guest agent identity A
 │            ├── browser profile / files / tools A
 │            ├── private network identity A
 │            └── lifecycle, health, viewer, backups A
 ├── Bot B ── PC B
 │            └── same independent resource set
 └── Bot C ── PC C
              └── same independent resource set

Host control plane
 ├── Bot <-> PC ownership registry
 ├── per-PC lifecycle controller
 ├── authenticated host-only network / guest RPC
 ├── persistent Bot message/task broker
 ├── viewer relay and file-transfer policy
 └── diagnostics, quotas, backups, and recovery
```

A “PC” may be backed by a local hypervisor or an optional cloud VM provider, but the abstraction must preserve the same per-Bot ownership and isolation semantics. A container, X11 display, browser profile, or separate Unix account inside one shared VM is not an acceptable substitute.

### Minimum PC record

Conceptual schema (not a migration script):

```ts
interface BotPcRecord {
  pcId: string;
  ownerUserId: string;
  botId: string;                // unique: one active PC owner per agent Bot
  backend: 'local-hypervisor' | 'cloud';
  backendResourceId: string;
  state: 'provisioning' | 'starting' | 'running' | 'paused' |
         'stopping' | 'stopped' | 'recovering' | 'error' | 'deleting';
  guestIdentity: string;
  guestAgentVersion?: string;
  diskId: string;
  networkId: string;
  createdAt: number;
  updatedAt: number;
  lastHeartbeatAt?: number;
  lastErrorCode?: string;
}
```

Keep secrets (guest enrollment tokens, hypervisor credentials, disk encryption keys) out of this row and out of API responses. Store them in a protected host-side secret store, scoped to one PC.

### Per-PC invariants

1. A Bot can control only the PC whose immutable `botId` ownership record matches its own ID and user.
2. Every PC has its own persistent disk; destroying/recreating a VM must not implicitly destroy the disk.
3. OS, processes, browser profile, installed tools, and desktop state are isolated by VM boundary.
4. A PC can be started, paused, resumed, stopped, backed up, restored, and deleted without changing another Bot's PC.
5. PC identity survives app restarts and host reboots; it is not just an in-memory lease.
6. A guest reconnects using a unique, revocable identity; never trust a guest-supplied Bot ID alone.
7. The host mediates Bot-to-Bot communication and explicit file sharing. Do not give every guest unrestricted access to the others' networks or disks.
8. A missing/unhealthy guest agent must not be confused with a missing VM or unavailable host API.
9. Resource limits and idle policy are per PC, with user-level aggregate caps to protect the host.
10. A Bot deletion requires an explicit policy for its PC: archive/keep, export, or delete after confirmation. Never silently delete user data.
11. Hidden subagents are still autonomous agents and therefore receive independent PCs when they are provisioned to use computer tools.
12. Group chat/room records do not receive a PC unless they are deliberately promoted to an executable agent.

## 4. Lifecycle and ownership flow

Recommended lifecycle:

1. **Bot created:** create the Bot record and assign its unique PC identity and persistent disk immediately; the VM may remain powered off.
2. **PC requested:** control plane creates a durable PC intent with a stable idempotency key scoped to Bot ID.
3. **Provision:** allocate VM and persistent disk; apply safe resource defaults; attach private network; create guest identity.
4. **Enroll:** boot guest, verify guest agent identity and protocol version, register heartbeat.
5. **Ready:** only report ready when guest OS and agent are healthy; model availability is a separate capability.
6. **Use:** agent tools resolve Bot ID to PC ID, then call authenticated guest RPC; viewer resolves the same PC ID to its desktop stream.
7. **Idle:** suspend only that PC when its Bot has no active/queued work and no viewer; account for shared host resource caps.
8. **Recover:** restart guest agent or VM with bounded backoff; preserve disk; expose the exact failing lifecycle stage.
9. **Delete Bot:** ask user whether to keep/export/delete the PC; revoke guest credentials before final deletion.
10. **Delete user:** enumerate all owned PCs and clean them up through a durable deletion queue; report partial cleanup failures.

The host should treat VM lifecycle as an idempotent state machine. Repeated create/start/stop requests must converge to the requested state without duplicating VMs or disks.

## 5. Migration from the current shared-VM design

### Phase 0 — inventory and compatibility

- Record every user-scoped `computers.orgo_id` and all Bot-to-screen leases.
- Record per-Bot browser profile and Library file locations in the shared guest.
- Identify primary Bot, active Bots, hidden subagents, and stale screen leases.
- Define what “keep existing data” means for each Bot before any migration.

### Phase 1 — introduce PC abstraction

- Add Bot-owned PC records and a provider-neutral backend interface.
- Keep the legacy user computer/screen model behind an explicit legacy adapter.
- Add per-PC lifecycle state, idempotency, ownership checks, heartbeat, and diagnostics.
- Do not pretend legacy shared screens are independent PCs in the UI or API.

### Phase 2 — provision isolated PCs

- Assign a separate VM identity and persistent disk to every agent Bot at Bot creation; never wait until first computer use to give it a PC identity.
- The guest OS image can be installed and the VM booted in the background or on first use, but the durable PC assignment and disk must already exist.
- Start with one Bot PC booting at a time; enforce hardware-aware resource limits and a clear capacity warning. If disk/host capacity prevents assignment, show an explicit provisioning-blocked state; do not substitute a shared PC.
- Keep text chat functional if a PC cannot boot.
- Give hidden subagents the same independent-PC semantics if they need computer tools.

### Phase 3 — move Bot data safely

- Copy each Bot's browser profile and file area into that Bot's disk using a verified export/import process.
- Validate file counts, sizes, checksums, profile launch, and permissions.
- Keep the original shared VM snapshot untouched until the owner verifies the migrated Bot.
- Do not copy shared secrets or other Bots' profiles into a Bot disk.
- Handle legacy shared files that are not attributable to one Bot with an explicit shared Library migration policy.

### Phase 4 — switch tools and viewer

- Change computer tool resolution from `userId -> shared computer + screen` to `botId -> owned PC`.
- Change screenshot and VNC viewer resolution to the same Bot PC registry.
- Replace user-level idle suspension with per-PC idle policy.
- Keep Bot-to-Bot messages host-mediated; a Bot does not need direct network access to another Bot's PC.

### Phase 5 — retire shared VM path

- Only after every Bot PC is verified, allow the owner to archive or remove the old shared VM.
- Preserve rollback mapping and snapshots until acceptance checks pass.
- Remove the legacy adapter in a separate reviewed change, not as part of initial migration.

## 6. Failure modes and safeguards

| Failure | Required behavior |
| --- | --- |
| App restarts during provisioning | Reconcile durable PC intent with backend resource; idempotently resume, do not create a duplicate |
| VM exists but disk is missing | Mark PC error and preserve evidence; never create a blank disk over the existing identity |
| Guest agent offline, VM running | Show guest-agent failure separately; allow bounded reconnect/restart |
| VM deleted externally | Mark resource missing; retain disk/recovery metadata and ask before recreation |
| One Bot PC is full or stopped | Other Bot PCs remain usable |
| One Bot PC reaches resource limit | Throttle or stop that PC only; expose quota and recovery |
| Host-only network unavailable | Report host/guest network stage; do not open broad firewall access automatically |
| Guest credential revoked/expired | Re-enroll that PC through authenticated owner flow; reject stale identity |
| Viewer fails | Reconnect that PC's viewer; do not restart unrelated VMs |
| Bot deleted | Apply explicit keep/export/delete policy; revoke access before deletion |
| User deleted | Durable cleanup queue enumerates every PC and reports failures |
| Subagent stops | Stop/archive only its own PC; do not affect parent or sibling |
| Local host runs out of disk/RAM | Prevent new provisioning, retain existing disks, show actionable capacity diagnostics |

## 7. Acceptance tests

### Isolation

- Create two Bots and verify they receive different VM IDs, guest identities, OS boot IDs, disk IDs, and desktop endpoints.
- Write a unique test file in Bot A's guest; verify Bot B cannot read it through guest filesystem, browser download, or shared mount.
- Create browser sessions in both PCs; verify cookies, local storage, downloads, and extensions are not shared.
- Install a test package in Bot A; verify it is not present in Bot B.
- Verify process lists and guest users are independent.
- Verify network policy prevents direct guest-to-guest access by default.

### Lifecycle and persistence

- Stop/restart the host app and confirm each Bot resolves to its original PC and disk.
- Pause/resume Bot A and confirm Bot B remains running.
- Delete/recreate Bot A's VM while retaining its persistent disk; verify Bot A's data survives.
- Simulate host crash during provisioning and verify idempotent recovery without duplicate resources.
- Test per-PC backup/restore and checksum validation.
- Test deletion policies (keep/export/delete) and confirm no silent data loss.

### Viewer and agent routing

- Open Bot A and Bot B viewers simultaneously; verify each displays the correct independent guest.
- Disconnect/reconnect one viewer; verify the other viewer and PC are unaffected.
- Run computer tools from both Bots concurrently and verify each tool reaches only its assigned PC.
- Verify a hidden subagent gets its own PC when it uses computer tools.
- Verify host-routed Bot messaging works when direct guest-to-guest networking is blocked.

### Local Full Mode

- Provision each Bot PC locally without Orgo, cloud credentials, or a paid service.
- Restart the host computer and verify persistent PCs/disk data recover.
- Disconnect internet after setup; verify local PCs, host broker, local models, viewer, and Bot messaging continue on the local network.
- Verify no guest can silently access cloud APIs or another Bot's secrets in free-only/offline mode.

## 8. Design decisions still required

1. Which Windows-host backend is primary and which is fallback? Coordinate with Task B.
2. Is the default local backend Hyper-V, QEMU, VirtualBox, or a maintained alternative? Account for Windows Home/Pro constraints.
3. What is the minimum/recommended resource profile per PC, and how many concurrent PCs can be supported on a given host? Coordinate with Task H.
4. What guest OS image and update strategy will be supported?
5. How will host-only networking, guest enrollment, and revocation work? Coordinate with Task O.
6. Which viewer/streaming stack is fully local and supports multiple PCs? Coordinate with Task P.
7. How will per-PC disk snapshots, backup, restore, and migration work? Coordinate with Tasks L and S.
8. What should happen to legacy shared-VM data that is not clearly attributable to one Bot?
9. Should PC provisioning be lazy on first computer use, explicit at Bot creation, or configurable? Recommendation: lazy by default, with an explicit “Create PC now” action and clear status.
10. What capacity policy applies when the user has more Bots than the host can run simultaneously? Recommendation: preserve one persistent disk/VM identity per Bot but allow bounded concurrency with explicit pause/queue state; never reuse one Bot's VM for another Bot.

## Source files inspected

- `server/src/db.ts` — current user-scoped computer and Bot/screen schema.
- `server/src/routes.ts` — Bot creation/deletion, computer endpoints, screenshots, ownership checks.
- `server/src/computer.ts` — shared VM provisioning, screen leasing, four-screen cap, lifecycle and idle state.
- `server/src/orgo.ts` — Orgo computer/screen APIs and remote control operations.
- `server/src/vnc.ts` — Bot-selected viewer relay to shared computer/screen.
- `server/src/agent/loop.ts` — per-Bot in-process serial queues.
- `server/src/agent/tools.ts` — computer tools and Bot messaging routing.
- `server/src/agent/subagents.ts` — hidden child Bot records and cleanup.
- `server/src/idle.ts` — user-level idle suspension and viewer tracking.
- `server/src/store.ts` — Bot persistence and in-memory live state.
- `server/src/types.ts` — current ComputerState contract.
- `docs/ARCHITECTURE.md` — documented current system boundaries.
- `README.md` — product requirements, current limitations, and setup.

## Verification performed

- Read the source files listed above on `main`.
- Traced Bot creation, computer provisioning, screen allocation, agent tool use, viewer routing, idle suspension, subagent creation, and Bot deletion.
- No runtime code, schema, tests, or dependencies changed.
- No application tests were run because this is a documentation-only architecture audit.
