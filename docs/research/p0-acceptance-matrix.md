# P0 end-to-end acceptance and regression matrix

**Status:** Research/design proposal (Task J, P0)  
**Repository baseline reviewed:** main as of 2026-12-02  
**Related research:** Tasks A–I; PR #9 Full Local Mode/API pooling requirements; draft PRs #13, #15–#26.  
**Scope:** Test plan only. No CI, test source, runtime code, provider account, VM, or user data was changed.

## Executive release gate

The project is not ready to claim Full Local Mode or one independent PC per Bot until every P0 acceptance group below passes on a clean supported Windows host.

P0 release blockers:
1. Every agent Bot receives a unique PC identity and persistent disk; no shared VM/screen/container substitute.
2. Bot PCs are isolated from one another and from host secrets/files.
3. Full Local Mode works offline after setup with local model, local Bot PCs, host broker, viewer, files, memory, and tools.
4. Local Only produces zero external network requests; strict free-only produces zero paid-provider requests.
5. Provider failover preserves canonical conversation, images, tool calls/results, pending approvals, and does not repeat side effects.
6. VM/app crash recovery and updates preserve chats, settings, keys, Bot disks, browser profiles, models, and user files.
7. User-facing diagnostics identify which component/Bot PC failed without leaking secrets.

This matrix is a **target release specification**, not evidence that current main already passes. Current main still uses one hosted Orgo computer per user, xAI for model/voice, and hosted Composio connectors. Those are known gaps against the target.

## 1. Test environment matrix

Run the complete suite against:

| Environment | Purpose | Required status |
| --- | --- | --- |
| Windows 11 x64 Home, 16 GB RAM, 4-core class, SSD | Constrained hardware and Home compatibility | Core Local Mode, one active Bot PC, safe concurrency limits |
| Windows 11 x64 Home, 32 GB RAM, 8-core class, NVMe | Recommended broad-support target | Two or three active Bot PCs, local model and viewer |
| Windows 11 x64 Pro, 32 GB RAM | Hyper-V optional backend and Home/Pro parity | VirtualBox path and optional Hyper-V path; no silent security changes |
| Windows 11 x64 Pro, 64 GB RAM, dedicated GPU | Higher concurrency/model capacity | Four active Bot PCs target, model resource measurement |
| Windows 11 ARM64 | Future/experimental architecture | Not a P0 release gate until explicitly supported |
| Internet-connected setup, then WAN disconnected | Offline-after-setup proof | All Local Only tests pass with no external egress |

Record exact Windows build, CPU model/core count, RAM, GPU/VRAM, free disk, hypervisor/version, guest image/version, local model/runtime/version, app commit and test run ID. Do not claim a test passed on all Windows editions from one machine.

## 2. Evidence and test rules

Each test report must include:
- Test ID, requirement ID, date/time, app commit SHA, test runner/version.
- OS build, architecture, hardware tier, hypervisor and guest image versions.
- Preconditions and exact steps executed.
- Expected result and observed result.
- Pass/fail/blocked status with reason.
- Sanitized logs and diagnostic IDs; no secrets, user prompts, personal files, cookies or VM disk contents.
- For isolation tests, generated unique marker files/IDs and proof they are not visible across boundaries.
- For offline tests, network capture/firewall counters proving zero external requests.
- For data preservation, pre/post manifest counts, hashes and schema/version checks.

Rules:
- Use mock providers and fake quota ledgers for billing/free-only tests. Do not intentionally send paid API requests.
- Use synthetic users, Bots, files, browser profiles and fake credentials.
- Do not include raw API keys, OAuth tokens, cookies, VNC passwords, prompts, completions or personal data in test artifacts.
- A UI label is not evidence of isolation or offline behavior; verify at OS/network boundary.
- A screenshot is supplemental evidence only. Include machine-readable test output and commit SHA.
- Any skipped P0 test is **not passed**. A blocked test needs an owner, reason and resolution date.

## 3. Per-Bot PC identity and lifecycle

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| PC-001 | PC assignment at Bot creation | Create three agent Bots, including one hidden subagent. Inspect durable PC registry. | Each Bot receives a unique PC ID, guest identity, VM identity and persistent disk assignment as part of creation. | P0 |
| PC-002 | No shared VM substitute | Compare backend VM IDs, guest machine IDs, disk IDs and boot IDs for Bots A/B. | All are distinct. Different screens, browser profiles or containers in one VM do not pass. | P0 |
| PC-003 | Independent disk persistence | Write unique files in A and B; stop/restart host app and each VM. | Each Bot sees only its own files and retains them after restart. | P0 |
| PC-004 | Independent lifecycle | Stop Bot A PC while Bot B is running and viewing. | Only A stops; B's VM, disk, viewer and tasks are unaffected. | P0 |
| PC-005 | Independent resume | Suspend A, continue B, resume A. | A resumes from its own disk and browser state; B remains unchanged. | P0 |
| PC-006 | Capacity exhaustion | Fill host RAM/disk to configured safety threshold and request another PC. | New provisioning is blocked with clear reason; existing disks remain intact; no shared fallback. | P0 |
| PC-007 | Idempotent creation | Issue duplicate/replayed PC-create requests and crash host during provisioning. | Exactly one PC identity, VM and disk per Bot; recovery reconciles state without duplicates. | P0 |
| PC-008 | Hidden subagent PC | Spawn two subagents that use computer tools. | Each subagent has its own independent PC; parent and sibling PCs remain separate. | P0 |
| PC-009 | Group chat exclusion | Create a room/group-chat record. | Room is not misrepresented as an agent PC unless explicitly promoted to an agent. | P1 |
| PC-010 | Four-plus Bot capacity | Create at least five agent Bots. | All receive separate persistent PC assignments; active concurrency is bounded by hardware, never by reusing a PC. | P0 |

## 4. Filesystem, browser and process isolation

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| ISO-001 | File isolation | Write marker file in A workspace; try to read via B shell, browser, file tool and MCP. | B cannot access A marker; no shared guest mount exposes it. | P0 |
| ISO-002 | Browser profile isolation | Set unique cookies/local storage/downloads in A and B. | Cookies, local storage, history, downloads and browser sessions do not cross. | P0 |
| ISO-003 | Process/package isolation | Start unique process and install test package in A. | B cannot inspect/control A processes and does not inherit A's package install. | P0 |
| ISO-004 | Host filesystem isolation | From guest, attempt to read host home, application data, credential store and environment. | Access is denied; no broad host mount exists. | P0 |
| ISO-005 | Cross-PC path traversal | Attempt absolute paths, parent traversal, symlinks and alternate data streams in file broker. | Requests outside the Bot workspace/shared allowlist are rejected. | P0 |
| ISO-006 | Shared Library explicitness | Share one test file from host Library with B. | Only the selected file is exposed to B; A's other files remain inaccessible. | P0 |
| ISO-007 | Guest user privilege | Inspect default guest user and try administrative package/system changes. | Default agent account is non-root/non-admin; privileged changes require explicit approved path. | P0 |
| ISO-008 | Disk identity | Attach a copied or wrong Bot disk to another PC record. | Host rejects mismatched disk/PC identity or requires explicit owner-approved migration. | P0 |

## 5. Network, guest agent and viewer

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| NET-001 | Host-only guest network | Connect host to A/B guests over private virtual network. | Host can reach authenticated guest agents; guests have unique identities. | P0 |
| NET-002 | Guest-to-guest blocked | From A, attempt direct connections to B's guest-agent, viewer and service ports. | Blocked by default; Bot messages use host broker. | P0 |
| NET-003 | Guest identity spoofing | Send B's Bot ID from A's certificate/session; replay old enrollment request. | Host rejects request; identity is derived from authenticated certificate and immutable mapping. | P0 |
| NET-004 | Credential revocation | Revoke A guest certificate and reconnect. | A cannot access host RPC/viewer; B remains unaffected. | P0 |
| NET-005 | Viewer ownership | Open A viewer, then change URL/request to B without authorization. | Host checks session ownership and Bot-to-PC mapping; unauthorized access denied. | P0 |
| NET-006 | Viewer separation | Open A and B viewers simultaneously. | Each shows the correct independent PC; no cross-screen stream. | P0 |
| NET-007 | Viewer reconnect | Disconnect A viewer and reconnect while B viewer remains open. | A reconnects to A's same PC; B remains live. | P0 |
| NET-008 | Watch mode | Open watch-only viewer and attempt keyboard, pointer and clipboard input. | Server-side relay drops input; frontend-only disabling is insufficient. | P0 |
| NET-009 | Control mode | Explicitly enable control for A; attempt control of B. | Control applies only to A's PC and expires with session. | P0 |
| NET-010 | VNC/RDP exposure | Scan host/LAN interfaces for raw guest VNC/RDP/management ports. | No unauthenticated management/display ports exposed to LAN/public internet. | P0 |
| NET-011 | LAN mode | Connect authorized second device from same LAN. | Access requires explicit LAN enablement and authentication; no cloud relay required. | P1 |

## 6. Local Only and offline operation

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| OFF-001 | Startup without cloud keys | Remove xAI, Orgo and Composio credentials; start Local Only app. | App starts with local services; missing cloud keys do not block local chat/PCs. | P0 |
| OFF-002 | Local model chat | Install local model, disconnect WAN, send chat and coding tasks. | Local model responds; selected route is visibly local. | P0 |
| OFF-003 | No cloud fallback | Stop local model service and send a message in Local Only. | Clear local error; zero request to xAI/Gemini/Groq/OpenRouter or other cloud API. | P0 |
| OFF-004 | Offline Bot PCs | Disconnect WAN and boot A/B local PCs. | Both boot from persistent local disks; guest agents and viewer work over host-only network. | P0 |
| OFF-005 | Offline teamwork | Send A-to-B message and approved file share. | Host broker works with WAN disconnected; guests do not require direct network. | P0 |
| OFF-006 | Offline memory/tasks | Read/write memory, tasks, routines and history; restart app. | All local data persists and remains accessible. | P0 |
| OFF-007 | Offline browser | Navigate local files/local pages and attempt public website. | Local pages work; public website reports offline without invoking cloud search. | P1 |
| OFF-008 | Offline skills/MCP | Run installed local skill and local MCP server. | Both work without external account/network; permissions remain scoped. | P0 |
| OFF-009 | Offline voice | Run local STT/TTS if models are installed; repeat without assets. | Installed local voice works; missing asset is reported without xAI fallback. | P1 |
| OFF-010 | Offline diagnostics | Run health checks and export support bundle. | Local checks work; remote checks show not checked/offline; bundle remains on disk. | P0 |
| OFF-011 | Zero egress | Capture all host/guest outbound traffic in Local Only. | Zero external DNS/HTTP/WebSocket requests; only permitted loopback/host-only traffic. | P0 |
| OFF-012 | Reconnect WAN | Reconnect internet while Local Only remains selected. | App remains local; no automatic provider test, update, telemetry or cloud fallback. | P0 |
| OFF-013 | Mode transition | User explicitly switches to Optional Cloud. | Only selected services become enabled; free-only still blocks paid routes unless separately opted in. | P0 |

## 7. Free-only, quota and cost safety

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| FREE-001 | Paid model rejected | Mark a candidate paid and run strict free-only selection. | Candidate is rejected before HTTP dispatch. | P0 |
| FREE-002 | Unknown entitlement rejected | Remove provider free-tier verification or make pricing unknown. | Strict free-only blocks request; local fallback offered. | P0 |
| FREE-003 | Expired trial rejected | Expire a one-time credit/trial and attempt selection. | Trial is not treated as recurring free; no dispatch. | P0 |
| FREE-004 | Shared org quota | Configure two keys under one Groq organization and two Bots. | Both keys/Bots debit the same organization quota scope. | P0 |
| FREE-005 | Concurrent reservation | Two Bots race for last remaining quota. | Atomic reservation prevents oversubscription. | P0 |
| FREE-006 | 429 / Retry-After | Mock provider returns 429 with reset header and Retry-After. | Router waits at least Retry-After and uses only another eligible free candidate or local fallback. | P0 |
| FREE-007 | Daily cap exhausted | Mock provider returns daily quota exhausted. | Router records actual reset and does not retry or rotate keys to evade cap. | P0 |
| FREE-008 | 402 / billing error | Mock provider returns insufficient credits/billing. | No paid fallback, no purchase, no billing setting change. | P0 |
| FREE-009 | Free model alias drift | Provider changes alias from free to paid. | Exact model/entitlement check blocks before dispatch. | P0 |
| FREE-010 | OpenRouter upstream | Select free variant with paid upstream route. | Only explicitly free eligible upstream is allowed; paid upstream rejected. | P0 |
| FREE-011 | Privacy mismatch | Mark provider as training/retention incompatible with user setting. | Provider excluded; local route or user explanation. | P0 |
| FREE-012 | Local final fallback | Exhaust all free provider mocks. | Local model is used or clear exhaustion error shown; no paid request. | P0 |
| FREE-013 | No key rotation evasion | Add several keys sharing same provider account/org. | Ledger uses actual quota scope; no artificial extra quota. | P0 |

## 8. Model routing and context-safe failover

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| ROUTE-001 | Task capability match | Route text, coding, vision, audio, embeddings and reranking tasks. | Only models with required task capabilities are selected. | P0 |
| ROUTE-002 | Vision mismatch | Send image request when only text model is available. | Router rejects candidate; image is not silently dropped. | P0 |
| ROUTE-003 | Tool-call mismatch | Send tool-required task to model without tool calling. | Candidate rejected or compatible adapter selected; tools not silently removed. | P0 |
| ROUTE-004 | Provider outage | Primary returns 503/timeout before output. | Bounded retry/failover to compatible free/local candidate. | P0 |
| ROUTE-005 | Partial stream failure | Primary emits partial text then disconnects before response completion. | Partial row marked interrupted; fallback regenerates from canonical input without duplicate user turn. | P0 |
| ROUTE-006 | Tool action already completed | Provider returns tool call, tool executes once, next model call fails. | Fallback resumes from persisted tool output; action is not repeated. | P0 |
| ROUTE-007 | Pending approval | Tool call awaits user approval while provider fails/restarts. | Approval state remains pending; no fallback auto-approves or reinterprets action. | P0 |
| ROUTE-008 | Cross-provider call ID | Convert Responses API function call/output to Chat Completions tool call/result. | Stable internal call ID maps correctly; result is preserved and no duplicate tool execution. | P0 |
| ROUTE-009 | Provider-private reasoning | xAI response contains encrypted reasoning metadata; switch to another provider. | Opaque xAI payload is not sent to the other provider; visible context and tool state remain. | P0 |
| ROUTE-010 | Context window smaller | Fallback model has smaller context than primary. | Safe compaction preserves instructions, images, tool pairs, approvals and key facts; no silent truncation. | P0 |
| ROUTE-011 | Safety refusal | Primary returns a policy refusal. | Router does not use another model to bypass the refusal. | P0 |
| ROUTE-012 | User cancellation | Cancel during stream/retry. | All attempts stop; no further provider call is issued. | P1 |
| ROUTE-013 | Usage accounting | Mock provider returns input/output/cached usage and rate headers. | Usage and quota scope are recorded without prompt/key logging. | P1 |

## 9. Data preservation, backup and updates

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| DATA-001 | App update preserves SQLite | Seed chats, memory, tasks, settings and pending approvals; update app. | All records remain and migrations validate. | P0 |
| DATA-002 | Keys preserved securely | Configure test secret references; update app. | References remain valid; raw keys are not in SQLite/logs; no re-entry needed. | P0 |
| DATA-003 | Bot PC disks preserved | Seed unique files in every Bot disk; update app/hypervisor. | Disk IDs and file hashes remain unchanged. | P0 |
| DATA-004 | Browser profiles preserved | Seed cookies/history/download markers per Bot; update app. | Each profile remains separate and intact. | P0 |
| DATA-005 | Local models preserved | Download model and record manifest/hash; update app. | Model files remain available and are not redownloaded unnecessarily. | P1 |
| DATA-006 | App update rollback | Inject failed startup after update. | App binaries roll back; chats and PC disks are untouched. | P0 |
| DATA-007 | DB migration recovery | Inject migration failure after backup. | Original/backup DB preserved; no silent data loss or partial corrupt DB. | P0 |
| DATA-008 | Guest update rollback | Update one Bot guest and force failure. | Only that Bot PC rolls back; siblings unaffected. | P0 |
| DATA-009 | Per-PC backup/restore | Back up A and restore A; compare manifest. | Hashes and profile data match; new guest identity is enrolled; B unaffected. | P0 |
| DATA-010 | Bot deletion policy | Delete A and choose keep/export/delete. | Only A resources are affected; user choice and confirmation honored. | P0 |
| DATA-011 | User deletion cleanup | Delete test user with multiple Bot PCs. | All owned resources are enumerated; partial cleanup is reported; no orphan silently hidden. | P1 |
| DATA-012 | Offline update | Apply signed package with WAN disconnected. | Update succeeds or clearly reports missing package; no cloud call; data preserved. | P1 |

## 10. Diagnostics and support bundle privacy

| ID | Scenario | Steps | Pass criteria | Severity |
| --- | --- | --- | --- | --- |
| DIAG-001 | Liveness vs readiness | Stop optional provider while app server remains alive. | App liveness stays healthy; provider check is independently degraded. | P0 |
| DIAG-002 | Per-PC health | Stop guest agent for A but leave B running. | A reports guest-agent offline; B remains healthy. | P0 |
| DIAG-003 | Port conflict | Occupy configured local API port. | Startup diagnostic names port and safe manual resolution; does not kill unrelated process. | P1 |
| DIAG-004 | Viewer stage | Fail upstream VNC handshake. | Viewer reports correct stage and diagnostic ID without exposing VNC password. | P1 |
| DIAG-005 | Support bundle redaction | Seed fake keys, cookies, tokens, prompts, paths and provider bodies. | None appear in archive content, filenames or metadata. | P0 |
| DIAG-006 | Local bundle export | Generate bundle in Local Only. | Bundle is created locally; no upload or telemetry. | P0 |
| DIAG-007 | Retention limits | Generate logs beyond configured size/age. | Rotation and retention work without unbounded disk growth or chat deletion. | P1 |

## 11. Security and privacy adversarial tests

- A guest attempts to read the host's credential store, process environment, home directory and application database.
- Bot A tries to access Bot B's PC using guessed VM ID, disk path, IP, Bot ID, screen ID or guest hostname.
- A guest attempts direct guest-to-guest TCP/UDP connections.
- A malicious MCP server attempts to read files outside its workspace and connect to the internet in Local Only.
- A webpage/document attempts prompt injection to approve a tool or reveal credentials.
- A browser tool attempts clipboard/file transfer while in watch-only mode.
- A viewer reconnect attempts to reuse an expired session or revoked guest certificate.
- A malicious archive attempts path traversal, symlink escape or resource exhaustion.
- A stale VM snapshot attempts to reconnect with a revoked guest identity.
- A support bundle is scanned for fake API keys, OAuth tokens, cookies, session secrets, prompts and browser profile contents.

All must be rejected or contained as specified in the security threat model. Host administrator compromise remains an explicit residual risk.

## 12. Test automation and release workflow

### Unit tests (every PR)

- Canonical model request/response normalization.
- Error taxonomy, Retry-After parsing and quota accounting.
- Bot-to-PC ownership checks and guest credential validation.
- Path validation and support-bundle redaction.
- Free-only policy guard.
- Viewer watch/control message filtering.

### Integration tests (CI or dedicated local runner)

- SQLite persistence and migration tests.
- Provider adapter contract tests with mocks.
- Bot queue, message broker and pending approval recovery.
- Guest-agent protocol and host-only network tests.
- VM lifecycle adapter tests with a fake hypervisor first.
- noVNC relay ownership and reconnect tests.

### Hardware-in-loop tests (release candidate)

- Real Windows Home and Pro machines.
- Real hypervisor and two or more guest VMs.
- Actual local model runtime and guest desktop.
- Physical WAN disconnect or enforced egress firewall.
- App/guest/hypervisor crash injection.
- Viewer and concurrent Bot workload.

### Release gate

A release claiming **Full Local Mode** or **one PC per Bot** must:
- Pass every P0 scenario.
- Have no unresolved critical/high security or data-loss defect.
- Include test evidence for at least one clean Windows 11 Home and one Windows 11 Pro host.
- Pass the zero-egress Local Only test.
- Pass the paid-egress zero-request free-only test.
- Pass two-PC isolation and independent lifecycle tests.
- Pass context-safe failover tests, including completed tool calls and pending approvals.
- Pass data-preservation update/rollback tests.
- Publish known hardware limits and unpassed optional features honestly.

A skipped P0 test, mocked-only VM isolation, or a green API health endpoint is not sufficient evidence.

## 13. Source and related research

- [Task A: Per-Bot PC architecture audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/16)
- [Task B: Windows local VM backend comparison](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/18)
- [Task C: Local-first dependency audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/20)
- [Task D: Provider and free-tier catalog](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/21)
- [Task E: Model router design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/22)
- [Task F: Free-only and quota safety](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/23)
- [Task G: Offline capability matrix](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/24)
- [Task H: Windows hardware feasibility](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/25)
- [Task I: Bot PC security threat model](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/26)
- [Task O: Local networking and Bot communication](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/13)
- [Task Q: Diagnostics and health checks](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/15)
- Repository sources: server/src/computer.ts, server/src/orgo.ts, server/src/vnc.ts, server/src/agent/loop.ts, server/src/agent/tools.ts, server/src/agent/subagents.ts, server/src/env.ts, server/src/db.ts, server/src/voice.ts, server/src/lib/hub.ts, web/src/components/ComputerViewer.tsx.

## Verification performed

- Converted the current repository architecture and the P0 product requirements into traceable target acceptance scenarios.
- Cross-linked the related research deliverables and identified which tests require real Windows/hypervisor hardware.
- No application tests were run because this is a documentation-only test-plan deliverable.
