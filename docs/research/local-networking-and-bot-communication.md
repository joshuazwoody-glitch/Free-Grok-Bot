# Local networking and Bot-to-Bot communication design (P0)

**Status:** Research/design proposal; not implemented or runtime-tested.  
**Owner:** ChatGPT (GPT-6)  
**Task:** O — local networking and Bot-to-Bot communication  
**Related tasks:** A, B, I, M, P, Q, R, and J.

## Executive recommendation

Use the host application as the control-plane broker for all Bot PCs. Give every Bot a genuinely independent VM/PC and a stable Bot-PC identity. Each guest runs a small, narrowly scoped guest agent that establishes an authenticated outbound connection to a host-side broker over a private host-only virtual network. Where the selected hypervisor supports a secure host/guest socket transport, evaluate that as an alternative. The broker routes commands, status, file-transfer requests, and viewer sessions to the correct Bot PC.

**Do not create a direct Bot-to-Bot network mesh.** Bot-to-Bot messages should pass through the host's authenticated, persistent message/task layer. This keeps routing, permissions, audit history, and offline queuing in one place and avoids exposing every guest to every other guest.

This is a proposed target architecture, not a claim that the current app already supports it.

## 1. Current repository findings

The inspected main branch currently has a cloud-computer architecture:

- server/src/computer.ts implements one Orgo Linux computer per user. Bots receive separate X screens on that same machine, with a four-screen limit and least-recently-used screen leasing.
- Bot Chrome profiles and Library files are stored under a shared box root, with per-Bot subdirectories/profiles. This is not equivalent to separate OS instances or independent VM disks.
- server/src/orgo.ts calls Orgo's hosted API for computer lifecycle, screens, shell, desktop actions, and VNC credentials.
- server/src/vnc.ts authenticates the browser's screen WebSocket against the user's session and relays it to Orgo's websockify endpoint.
- server/src/lib/hub.ts is an in-process, per-user event fan-out for connected SSE clients. It is not a durable message broker and does not coordinate multiple server processes by itself.
- server/src/agent/loop.ts keeps a serial queue per Bot in the server process. send_to_bot delivers messages to another Bot through this host-side queue.
- server/src/env.ts defaults the HTTP server to loopback (127.0.0.1) and defines trusted web origins. The current app requires xAI, Orgo, and Composio credentials for its documented cloud workflow.

**Conclusion:** Current Bot-to-Bot coordination is host-side, which is a useful foundation to preserve. Current computer isolation is not sufficient for one independent PC per Bot. There is no current local guest-agent/broker protocol in the inspected files.

## 2. Target topology

Separate the system into three logical planes:

1. **Control plane (host):** local app API, identity/authorization, Bot registry, durable task/message queue, PC lifecycle manager, health state, policy checks, audit log, and connector/model routing.
2. **Guest execution plane (one VM per Bot):** a small guest agent plus that Bot's own OS, persistent virtual disk, processes, browser profile, installed tools, files, and desktop session.
3. **User interaction plane (host UI):** chat, activity/status, file exchange, and a viewer relay that attaches only to the selected Bot PC.

Suggested logical topology:

    Local browser / desktop UI
               |
       Host app API (loopback)
               |
     Control-plane broker + SQLite
       |          |           |
    Bot-PC     Task/message  Audit + health
   identity      router        state
       |
   Private host-only VM network
      /          |          \
 Guest agent A Guest agent B Guest agent C
      |          |          |
   Bot A PC    Bot B PC    Bot C PC
   own disk    own disk    own disk
   own OS      own OS      own OS

The diagram shows logical roles, not a commitment to a particular hypervisor. Task B must choose the actual transport and lifecycle APIs.

### Network boundary

- Keep the user-facing HTTP API bound to loopback by default.
- Use a separate broker listener bound only to the private VM network interface, not 0.0.0.0 or a public/LAN interface.
- Where possible, prefer a VM-specific host/guest socket over opening a guest TCP port. Keep the transport behind an interface so backend selection does not leak into agent logic.
- If a private virtual network is used, each guest should initiate an outbound authenticated connection to the host broker. This avoids inbound guest services and simplifies reconnect/firewall behavior.
- Do not bridge Bot VMs to the user's physical LAN by default. Do not expose guest desktop, SSH, shell, or agent-control ports to the LAN or internet.
- Do not allow a guest to use the broker as a general-purpose tunnel or proxy into the host.

The selected VM backend must prove that a guest can reach only the broker endpoints it needs, not arbitrary host services.

## 3. Identity and authentication

Each Bot PC needs a stable identity independent of its current IP address or VM process:

- bot_id: existing product Bot identity.
- pc_id: stable identity for the Bot's provisioned PC and persistent disk.
- instance_id: current VM instance identity; it may change after recreation or migration.
- agent_install_id: identity of the guest-agent installation, rotated during reprovisioning.
- connection_id: ephemeral ID for one live broker connection.

At provisioning time, the host creates a unique per-PC credential. Recommended target:

- Prefer per-PC mutual TLS certificates when the chosen local transport supports it cleanly.
- Otherwise use a high-entropy, per-PC token exchanged only over the private host-only network and stored with restrictive guest/host permissions. Support rotation and immediate revocation.
- Bind the credential to exactly one bot_id + pc_id; never use one shared token for all Bots.
- Use short-lived, single-purpose tickets for viewer sessions and file-transfer operations. Do not reuse the guest-agent credential as a browser/viewer ticket.
- Authenticate the guest before accepting health, command results, or file metadata. Reject unknown, revoked, duplicate, or mismatched identities.
- Never put credentials in task notes, command-line arguments, screenshots, or ordinary logs. Redact them from diagnostic bundles.

A VM snapshot or cloned disk must not silently create two active guests with the same identity. On clone/restore, detect duplicate live identities and require safe re-enrollment/rotation.

## 4. Protocol and message routing

Use a versioned, typed protocol over the authenticated transport. Keep it deliberately small; do not expose an unrestricted remote-shell API as the protocol.

Suggested envelope fields:

| Field | Purpose |
| --- | --- |
| protocol_version | Negotiate compatible protocol versions |
| message_id | Unique ID for deduplication and idempotent retry |
| bot_id, pc_id | Authenticated destination identity |
| instance_id, connection_id | Reject stale connection messages |
| type | Allowlisted message type |
| created_at, expires_at | Expiry and stale-message handling |
| correlation_id | Link command, result, UI activity, and audit event |
| payload | Schema-validated type-specific data |

Suggested message types, each with a strict schema and maximum payload size:

- hello / hello_ack: protocol negotiation and identity binding.
- heartbeat / health_report: liveness, agent version, VM state, and coarse resource health.
- command / command_result: allowlisted task execution requests and bounded results.
- cancel: cancel a specific in-flight command.
- viewer_ticket / viewer_status: request a short-lived viewer attachment; never return a reusable VM password to the browser.
- file_offer / file_chunk / file_complete: explicit, bounded, audited file transfer.
- capabilities: report installed, approved guest capabilities and versions.
- rekey / revoke: credential rotation and revocation.

### Bot-to-Bot messages

Keep send_to_bot and group-chat routing in the host control plane:

1. Authenticate the sending Bot's current turn and user ownership.
2. Verify the destination Bot belongs to the same authorized team/workspace.
3. Persist the message/task before dispatch so a host restart does not silently lose it.
4. Queue it for the destination Bot's agent loop; that Bot's own PC is selected only when the task needs computer execution.
5. Persist delivery/acknowledgement and return the response through the same host-side task record.
6. Apply loop/depth limits, rate limits, cancellation, and an audit trail.

**Do not let Bot A connect directly to Bot B's guest IP or invoke Bot B's shell.** A Bot asks the host to message/delegate to another Bot; the host applies ownership and policy checks.

## 5. Ports, discovery, and reconnect behavior

Avoid hard-coded per-Bot port numbers. A changing number of PCs makes fixed port arithmetic fragile and causes collisions with other local software.

Recommended approach:

- Have the host allocate one broker endpoint on the private virtual network. Guests discover it through hypervisor metadata/guest initialization or a protected provisioning record.
- Keep per-PC identity in the authenticated handshake, not in the IP address.
- If the selected backend requires a per-guest endpoint, allocate an ephemeral port, persist the mapping, verify availability, and release it during teardown. Never assume a port is free without binding/testing it.
- Make the broker the only expected host service reachable from a guest. Enforce this with host firewall rules and guest network policy, not just application conventions.
- Use bounded exponential backoff with jitter for reconnects. Reset backoff after a stable connection.
- Heartbeats should be lightweight and configurable. A missed heartbeat marks a PC suspect, not immediately destroyed; confirm with VM lifecycle state before recovery actions.
- On reconnect, request state sync so the host can reconcile in-flight command IDs, PC lifecycle state, agent version, and last acknowledged event sequence.
- Expire stale commands. Retry only commands whose idempotency behavior is known; never blindly replay a possibly completed destructive action.

Exact heartbeat intervals, retry limits, broker port, and private subnet should be set during Task B/M integration design and verified on supported Windows editions. Do not guess them in the product UI.

## 6. File transfer and shared data

- Default to **no shared host folders** mounted inside Bot PCs.
- Provide explicit host-mediated file transfer with user-visible source, destination, Bot identity, size limits, progress, cancellation, and audit records.
- Use per-PC staging directories and atomic completion (temporary file followed by verified rename).
- Validate filenames and paths; reject traversal, device paths, symlink escapes, and unexpected file types where relevant.
- Do not transfer browser cookies, password stores, host credentials, or arbitrary host paths as part of normal task context.
- If the owner later enables a shared project folder, make it opt-in, scoped to a project, read/write-limited, and visibly distinct from each Bot's private disk.

## 7. Viewer and desktop-control path

Reuse the security shape of the current VNC relay, not its Orgo-specific upstream dependency:

1. The signed-in UI asks the host to open a viewer for a particular bot_id.
2. The host checks ownership and issues a short-lived, single-use viewer ticket scoped to that Bot PC and mode (watch or control).
3. The host relay authenticates to the guest's desktop/viewer service over the private transport.
4. The browser connects only to the host relay; it never receives guest root credentials or a reusable agent token.
5. Watch mode must be enforced server-side by dropping input events. Control mode must be explicit and revocable.
6. Disconnect/reconnect should re-check authorization and acquire a fresh ticket. Viewer state must not keep a powered-off PC alive indefinitely.

Task P should compare viewer protocols and implementations. Do not assume noVNC is automatically the best local solution without checking license, maintenance, Windows support, and the selected guest OS.

## 8. Offline behavior

The local networking design must continue to work with the internet disconnected after installation and model downloads:

- Host-to-guest and Bot-to-Bot communication stay on the private local transport.
- Local chat/model routing, memory, task queue, files, and viewer/control must not require Orgo or another hosted relay.
- Do not require external DNS, public certificate authorities, hosted identity, cloud message queues, or a hosted connector service for local core communication.
- Provisioning and certificate issuance must work locally. Local trust roots and per-PC credentials can be generated by the host during setup.
- External APIs, cloud computers, hosted search, and hosted connectors must be visibly marked optional and unavailable offline; never silently fall back to a paid endpoint in free-only mode.

## 9. Failure and recovery states

Every PC should have explicit states such as unprovisioned, provisioning, starting, connecting, ready, busy, suspect, disconnected, stopping, stopped, restoring, and error.

| Failure | Expected behavior |
| --- | --- |
| Guest agent missing or unhealthy | Keep PC unavailable; show actionable diagnostic; do not mark ready merely because the VM booted |
| Host app restarts | Guest reconnects; host reconciles persisted state and in-flight work |
| Guest VM restarts | Agent reconnects with the same pc_id, new instance_id if appropriate, and reports last acknowledged message |
| Network drops briefly | Queue eligible messages, reconnect with backoff, reconcile before resuming |
| Credential revoked/rotated | Reject old connection; show re-enrollment/repair path |
| Duplicate guest identity | Quarantine ambiguous sessions or require explicit recovery |
| Broker unavailable | Guest retries safely; no direct guest-to-guest fallback |
| Viewer disconnects | Close relay resources; PC lifecycle is governed separately |
| One Bot PC fails | Other Bot PCs and host app remain usable; report partial team availability |

## 10. Security requirements

- One VM, one persistent disk, one guest identity per Bot. A shared VM with multiple X screens or OS users does not pass.
- Default-deny guest network access except the broker and explicitly approved destinations.
- No inbound internet/LAN access to guest control services.
- Use a least-privilege guest service account; do not run the guest agent as root/Administrator unless a documented isolated operation requires it.
- Validate every protocol message and cap frame, file, queue, and result sizes.
- Apply per-PC and per-user rate limits, timeouts, cancellation, and bounded queues.
- Keep command authorization in the host. Guest identity is not permission to perform arbitrary actions.
- Audit provisioning, credential rotation, commands, viewer sessions, file transfers, and Bot-to-Bot delegation.
- Treat guest output, tool output, and files as untrusted content. Never allow them to change host policy or inject privileged broker commands.
- Provide a user-visible way to revoke a Bot PC's access and safely wipe its credentials/disk.

## 11. Proposed implementation phases after owner approval

These are proposed slices, not authorization to implement them now:

1. **Transport spike:** choose the supported VM backend and prove a local guest can authenticate to a host broker with no internet connection.
2. **Identity/lifecycle:** persist pc_id and lifecycle state per Bot; provision/revoke one credential per guest.
3. **Broker protocol:** versioned handshake, heartbeat, health, bounded command/result, cancellation, and reconnect/state reconciliation.
4. **Agent integration:** route only computer-dependent Bot tools to that Bot's own PC; retain host-side Bot-to-Bot task routing.
5. **Viewer relay:** host-mediated watch/control sessions with short-lived scoped tickets.
6. **File transfer:** explicit, bounded, audited host-mediated transfers; no default shared folders.
7. **Offline acceptance:** disconnect internet and verify local model chat, separate Bot PCs, viewer, files, and Bot-to-Bot messaging continue.

Each phase needs tests before the next is considered complete. Keep the Orgo cloud adapter as an optional cloud-mode backend rather than allowing it to leak into the local transport abstraction.

## 12. Acceptance tests for Tasks J and O

A future implementation should not pass on a diagram alone. Require evidence for all of these:

- Two or more Bots boot separate VM identities and separate persistent disks at the same time.
- A file created by Bot A is not visible to Bot B unless explicitly shared through the host.
- Browser profiles, cookies, installed tools, processes, and desktop sessions remain isolated between Bots.
- Bot A can send Bot B a task through the host broker; Bot B can reply; neither guest can address the other's VM directly.
- The host rejects a guest presenting another Bot's identity or a revoked credential.
- A guest cannot reach unrelated host services, the physical LAN, or another Bot guest by default.
- Host restart, guest restart, transient network loss, and viewer reconnect recover without losing acknowledged messages or duplicating unsafe commands.
- File transfer is bounded, cancellable, path-safe, and auditable.
- The viewer never receives root-equivalent VM credentials; watch mode cannot send keyboard, mouse, or clipboard input.
- Local host/guest/Bot-to-Bot communication works with the internet disconnected after setup.
- A failed Bot PC does not take down the other PCs or the host UI.
- Diagnostics identify the failed layer and redact credentials.

## 13. Open decisions for the owner and related tasks

1. Which VM backend(s) will be officially supported first on Windows Home and Pro? Task B must answer this with current documentation and reproducible checks.
2. Can the selected hypervisor provide a safe host/guest socket, or is a private host-only virtual network required?
3. Which guest OS and resource profile are realistic for several independent Bot PCs on the user's hardware? Coordinate with H and N.
4. Which viewer/control stack best fits the chosen guest OS and license requirements? Task P owns the comparison.
5. What user-visible sharing controls should exist for project files, clipboard, and optional LAN access?
6. What is the minimum viable number of simultaneously running PCs, and how should resource pressure pause/resume them without losing state?

## Sources inspected

Repository files on main (inspected 2026-12-02):

- docs/ARCHITECTURE.md — current architecture and explicit one-Orgo-computer-per-user model.
- server/src/computer.ts — shared computer, screen leasing, per-Bot Chrome profile paths, and lifecycle.
- server/src/orgo.ts — hosted Orgo API wrapper.
- server/src/vnc.ts — authenticated browser-to-host-to-Orgo VNC relay.
- server/src/lib/hub.ts — in-process per-user SSE event fan-out.
- server/src/agent/loop.ts — per-Bot serial queue and host-side Bot message dispatch.
- server/src/agent/tools.ts — Bot computer tools and send_to_bot tool surface.
- server/src/env.ts — loopback host default and required cloud credentials in current setup.

This document records findings from source inspection only. It does not assert that a VM backend, guest-agent protocol, broker, or local viewer has been implemented or tested.
