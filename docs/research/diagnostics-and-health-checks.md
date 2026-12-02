# Diagnostics, health checks, and support bundle design

**Status:** Research/design proposal (Task Q, P0)  
**Repository baseline reviewed:** `main` as of 2026-12-02  
**Scope:** Documentation only. No runtime code, dependencies, logging, startup, or API source changed.

## Executive recommendation

Build diagnostics as a **read-only, layered health system** with separate liveness, readiness, and feature-capability results. A green HTTP response must never imply that model calls, the computer, viewer, integrations, or local Bot PCs are healthy.

Every check should return a stable machine-readable status, a safe user-facing explanation, evidence gathered, last-checked time, and a bounded recovery hint. The diagnostics UI should distinguish:

- **Healthy:** the component passed its relevant check.
- **Degraded:** the app can continue, but a capability is unavailable or limited.
- **Unavailable:** a required dependency or feature cannot currently be used.
- **Not configured:** the user has not configured an optional capability.
- **Unknown:** the check was skipped, timed out, or could not safely establish state.

Checks must be non-destructive, rate-limited, time-bounded, and safe to run offline. Do not trigger billable model calls, provision a VM, resume/suspend a computer, send app actions, or mutate user data merely to test health.

## 1. What the current repository actually checks

### Startup and process

- `server/src/index.ts` runs a DES self-test and throws before serving if it fails.
- It constructs the Hono app and registers `GET /api/health`, currently returning only `{ ok: true, model: env.xaiModel }`.
- The HTTP server binds to `env.host` and `env.port`; the default host is loopback and the default port is 8787.
- Scheduler initialization, idle watching, and memory consolidation start after the server is created.
- `server/src/env.ts` validates required environment variables during module initialization. Missing required values can prevent startup before the health endpoint exists.
- The Vite development frontend proxies API requests to port 8787 (documented in the README).

**Gap:** the current health route is process/HTTP liveness only. It does not verify SQLite, xAI, Orgo, Composio, the VM, the VNC relay, SSE delivery, or the scheduler.

### Computer / VM

- `server/src/computer.ts` stores one computer row per user and exposes states including absent, creating, starting, running, resuming, suspending, suspended, stopped, and error.
- `ensureComputer` provisions, starts, or resumes the user's Orgo computer and polls for running state. Startup can wait up to four minutes.
- Computer errors are saved as a message string in the database and emitted in computer-state events.
- A missing Orgo computer (404) clears its stored ID and screen leases so a later request can recreate it.
- `refreshComputer` queries Orgo when asked, but currently swallows non-404 refresh failures.
- Screens are leases on the shared computer, up to four; a screen lease is not an independent PC.

**Gap:** persisted status can be stale; a green API health response says nothing about the VM, its guest desktop, browser, or individual Bot screen. Diagnostics must also avoid describing the existing shared VM/screens as one independent PC per Bot.

### Orgo and viewer

- `server/src/orgo.ts` calls the Orgo HTTPS API with a bearer token and request timeouts. Non-2xx responses become `OrgoError` values containing status, code, message, and response body.
- `server/src/vnc.ts` authenticates the browser's WebSocket relay, obtains the computer's VNC password server-side, and logs a warning if the relay handshake fails.
- Viewer health is a session-level property: a successful API response does not prove the browser WebSocket, upstream Orgo WebSocket, VNC handshake, or frame flow is working.

**Gap:** no aggregate viewer readiness or sanitized, user-visible reason is exposed. Raw upstream errors/body must not be copied into a support bundle.

### Agent, model, events, and integrations

- `server/src/agent/loop.ts` maintains an in-memory serial queue per Bot. It logs failed turns and appends a notice to the Bot conversation; tool failures are represented in tool results.
- The model client is initialized with the configured xAI key and a long request timeout. No harmless startup check proves that a model request will succeed.
- `server/src/lib/hub.ts` is an in-process, per-user fan-out for SSE events. It is not a durable queue or cross-process broker.
- `GET /api/events` sends a hello event, emits queued events, and sends a ping after a 20-second idle interval.
- Composio provides hosted sign-in, catalog, sessions, connections, tools, and triggers. A missing optional app connection is not a server failure.
- Voice uses xAI endpoints; voice-list lookup has a static fallback when the remote list is unavailable.

**Gap:** there is no unified status model for model credentials/quota/outage, Composio connection state, voice availability, Bot queue stalls, or SSE reconnection.

## 2. Health-check layers and inventory

| Layer | Safe check | What it proves | What it does not prove |
| --- | --- | --- | --- |
| Process liveness | In-process route responds | Node process and HTTP handler are alive | Database, model, VM, or tools work |
| Startup readiness | Required config parsed; self-tests passed; DB opened | Server can accept core requests | Optional cloud services are reachable |
| SQLite | Read-only query such as `SELECT 1`; report DB path category, WAL status, and free disk if available | Database can answer a small query | Future writes or disk durability |
| Agent runtime | Queue depth, oldest queued age, active-turn count, last turn outcome; no synthetic model call | Local orchestration is responsive | Model provider can answer |
| Model provider | Validate local configuration presence; optional explicit “Test connection” initiated by user | Key is configured, or an explicitly requested request succeeded | Quota availability beyond the response; future availability |
| Provider pool (future) | Per-provider circuit state, last error class, last successful request, quota metadata if provider supplies it | Router's observed state | Exact account quota unless provider API exposes it |
| Computer control plane | Read persisted status and timestamp; on explicit refresh, query known computer ID | Stored state or Orgo control-plane response | Guest OS, desktop, browser, independent Bot PC |
| Guest / per-Bot PC (future) | Authenticated guest-agent heartbeat with per-PC identity and monotonic sequence | Guest agent is reachable and reporting | Every guest application works |
| Local networking (future) | Host-only network route and authenticated guest heartbeat; report bound ports | Configured path is reachable | General internet access |
| Viewer | Track browser relay lifecycle and upstream handshake/frame timestamps | Viewer session reached each stage | User can see a healthy desktop unless frames arrive |
| SSE/events | Track client connection count, last hello/ping, disconnect/reconnect counts | Event stream is connected | Events are durable or delivered to offline clients |
| Composio | Show configured/connected state from stored session metadata; explicit user-triggered test | Connection metadata or test result | All toolkit actions are authorized/available |
| Voice | Configuration and last explicit session result | Voice setup state | Model text/chat health |
| Storage | Database and application-data directory writable check only when safe; disk free-space threshold | Local storage has headroom | User data is backed up |
| Scheduler | Last tick/run time, next scheduled job, last error, disabled/configured state | Scheduler loop is progressing | A specific external action will succeed |
| Skills/connectors (future) | Inventory, version, signature/trust state, and local-vs-hosted classification | Installed metadata is readable | Skill content is safe or every connector is online |

For the target Full Local Mode, the inventory must expand to each Bot's own VM/PC, persistent disk, guest agent, local model runtime, local browser, local connector/MCP processes, and per-PC viewer. Report each Bot PC separately; never collapse them into one “computer healthy” flag.

## 3. Status contract

Recommended normalized result:

```ts
type CheckStatus =
  | 'healthy'
  | 'degraded'
  | 'unavailable'
  | 'not_configured'
  | 'unknown';

interface DiagnosticCheck {
  id: string;                 // stable identifier, e.g. 'database.sqlite'
  component: string;          // user-facing component name
  status: CheckStatus;
  summary: string;            // short, sanitized explanation
  checkedAt: string;          // ISO timestamp
  durationMs?: number;
  errorCode?: string;         // stable internal taxonomy code
  evidence?: Record<string, string | number | boolean | null>;
  recovery?: string[];        // safe, actionable steps
  retryable?: boolean;
  scope?: { botId?: string; pcId?: string };
}
```

Rules:

1. The API returns a top-level summary plus an array of independent checks. A failed optional provider must not make local chat/process liveness red.
2. Include `checkedAt`, freshness, and timeout/skip reason. Stale data must be labeled stale.
3. Keep raw exception objects, request headers, response bodies, URLs with query strings, and environment values out of the public response.
4. A check should have a strict deadline and concurrency limit. Slow cloud checks must not block the diagnostics page or liveness route.
5. Provide an explicit “Run connection test” action for any check that could consume quota, incur cost, provision infrastructure, or contact an external service. Show the provider and cost warning before running it.
6. Do not expose another user's Bot, VM, provider, or connection metadata. Enforce ownership at every diagnostic query.

## 4. Error taxonomy

Use stable codes independent of vendor message wording. Keep vendor status/code in restricted server-side telemetry only when safe and necessary.

| Code family | Examples | User-facing meaning | Suggested recovery |
| --- | --- | --- | --- |
| `STARTUP_*` | `STARTUP_MISSING_CONFIG`, `STARTUP_SELF_TEST_FAILED`, `STARTUP_PORT_IN_USE` | Server did not start or cannot bind | Check required settings; identify the process using the configured port; do not kill it automatically |
| `DATABASE_*` | `DATABASE_OPEN_FAILED`, `DATABASE_READ_FAILED`, `DATABASE_DISK_LOW` | Local data store unavailable or low on space | Stop safely, preserve database/WAL files, check disk and permissions, make a backup before repair |
| `MODEL_*` | `MODEL_NOT_CONFIGURED`, `MODEL_AUTH_FAILED`, `MODEL_RATE_LIMITED`, `MODEL_TIMEOUT`, `MODEL_UNAVAILABLE`, `MODEL_CAPABILITY_MISMATCH` | Selected model cannot complete the request | Check provider selection/key status, wait for reset, choose a compatible configured fallback, or use local model when configured |
| `COMPUTER_*` | `COMPUTER_NOT_CREATED`, `COMPUTER_START_TIMEOUT`, `COMPUTER_DELETED`, `COMPUTER_CONTROL_UNREACHABLE` | Computer control plane unavailable | Refresh status; retry once after backoff; inspect provider status; preserve PC disk before recreation |
| `GUEST_*` | `GUEST_AGENT_OFFLINE`, `GUEST_HEARTBEAT_STALE`, `GUEST_DISK_LOW` | A specific Bot PC is not reporting | Check that PC's lifecycle, private network, guest agent, and disk; do not reset other PCs |
| `NETWORK_*` | `NETWORK_PORT_CONFLICT`, `NETWORK_BIND_FAILED`, `NETWORK_DNS_FAILED`, `NETWORK_ROUTE_FAILED` | A local connection cannot be established | Show exact local port/process when available; suggest safe manual resolution |
| `VIEWER_*` | `VIEWER_AUTH_FAILED`, `VIEWER_UPSTREAM_CONNECT_FAILED`, `VIEWER_HANDSHAKE_FAILED`, `VIEWER_NO_FRAMES` | Desktop viewer failed at a known stage | Reconnect viewer; verify PC state; show stage and timestamp without VNC credentials |
| `EVENTS_*` | `EVENTS_STREAM_DISCONNECTED`, `EVENTS_RECONNECTING` | Live updates paused | Reconnect SSE; refresh current state from persisted data |
| `CONNECTOR_*` | `CONNECTOR_NOT_CONNECTED`, `CONNECTOR_AUTH_EXPIRED`, `CONNECTOR_RATE_LIMITED`, `CONNECTOR_UNAVAILABLE` | A named integration is unavailable | Reconnect that integration or continue without it |
| `VOICE_*` | `VOICE_NOT_CONFIGURED`, `VOICE_PROVIDER_UNAVAILABLE` | Voice is unavailable; text chat may still work | Continue in text or explicitly test voice provider |
| `STORAGE_*` | `STORAGE_PERMISSION_DENIED`, `STORAGE_DISK_LOW`, `STORAGE_BACKUP_STALE` | Files cannot be safely saved or backup is stale | Check permissions/free space; back up before cleanup |
| `SCHEDULER_*` | `SCHEDULER_DISABLED`, `SCHEDULER_STALLED`, `SCHEDULER_JOB_FAILED` | Scheduled work may not run | Check scheduler setting and last run; retry only the affected job |
| `INTERNAL_*` | `INTERNAL_UNEXPECTED` | Unexpected failure | Copy redacted support bundle and report diagnostic ID |

A provider's 401, 403, 429, timeout, DNS/TLS, 5xx, and capability mismatch should remain distinguishable. Do not label every provider failure “internet disconnected.”

## 5. User-facing diagnostic experience

The diagnostics screen should have:

- **Overall status** with separate “App”, “Local data”, “Models”, “Bot PCs”, “Network”, “Viewer”, “Connectors”, and “Voice” groups.
- A **per-Bot PC row** showing stable Bot name/ID, PC state, heartbeat age, guest-agent version, disk headroom, and viewer status once those components exist.
- **Last checked** and freshness indicators; a “Refresh local checks” button that performs only cheap read-only checks.
- An expandable explanation with error code, safe evidence, and recovery steps.
- A clear distinction between “not configured” and “broken”.
- A copy/export action for the redacted support bundle.
- A manual provider connection test with explicit cost/quota notice.
- A “Copy diagnostic ID” control so logs and user reports can be correlated.

Avoid a single green/red “system health” badge. A healthy server with a disconnected optional connector is degraded for that connector, not a broken app.

### Quick checklist for common user reports

**App will not open / server will not start**
1. Confirm Node version meets the repository's documented Node 22+ requirement.
2. Confirm dependencies were installed from the lockfile.
3. Check whether the configured host/port is already in use; report the port and owning process where the OS permits.
4. Check required environment variables by name only. Never print their values.
5. Show startup self-test and database-open result.
6. Preserve logs and database files before reinstalling or deleting anything.

**Chat fails**
1. Confirm the server and SQLite are ready.
2. Identify selected provider/model and whether credentials are configured (never reveal the key).
3. Classify authentication, quota/rate limit, timeout, network, provider outage, or unsupported capability.
4. If a fallback exists, show which provider/model would be selected and whether it is local/free/paid before switching.
5. Preserve the conversation and pending tool state when offering a retry or fallback.

**Bot computer or desktop does not connect**
1. Show persisted PC/computer state and when it was last refreshed.
2. Distinguish control-plane failure from guest heartbeat failure and viewer handshake/frame failure.
3. Identify the affected Bot PC only; do not reset every Bot's environment.
4. Check local port ownership and host-only network state without opening firewall ports automatically.
5. Preserve persistent disks, browser profiles, and files before any repair/recreate operation.

**Bot-to-Bot messages or live updates appear stuck**
1. Check both Bots' queue state and last activity.
2. Check host broker/message persistence and per-PC heartbeat separately.
3. Check SSE connection and last ping/reconnect.
4. Report queued, delivered, acknowledged, and failed states distinctly; do not imply delivery from a successful enqueue alone.

## 6. Logging, correlation, and retention

Recommended structured event fields:

- UTC timestamp, severity, stable error code, component, operation, duration, outcome.
- Request/trace ID; task/turn ID; Bot ID; PC ID; provider ID (never key); viewer/session ID where relevant.
- Retry count, timeout budget, safe HTTP status, and sanitized recovery category.
- App version, schema version, OS/platform, Node version, and diagnostic-check version.

Requirements:

1. Generate a random correlation ID at each inbound request and propagate it through agent turns, tool calls, VM lifecycle operations, guest RPC, provider attempts, and viewer setup.
2. Do not log full prompts, conversation content, tool arguments, screenshots, browser URLs, file paths containing personal names, OAuth tokens, cookies, API keys, VNC passwords, or provider response bodies by default.
3. Log event summaries and stable IDs, not message contents. If a user explicitly opts into richer diagnostics, explain what categories will be included and let them preview the bundle.
4. Set bounded local retention and size limits (proposed default: 7 days or 50 MiB, whichever comes first; configurable). Rotate logs and never let diagnostic logs consume unbounded disk.
5. Provide “clear diagnostic logs” separately from deleting chats, memories, files, or Bot PC disks.
6. Redact at source before writing logs, not only during export. Export redaction is a second safety layer.
7. Keep crash reports opt-in. Do not upload diagnostics automatically in Full Local Mode.

## 7. Redacted support bundle

A support bundle should be generated locally, previewed, and explicitly exported by the user. It should contain:

- App version/commit, OS, Node version, install mode, local/cloud mode, and timestamp.
- Sanitized configuration **presence** (for example, `XAI_API_KEY: configured`), never values.
- Port check results: port number, bind result, and process name/PID only if the user chooses to include process details.
- Recent structured logs within the selected retention window, already redacted.
- Health-check results and stable diagnostic IDs.
- Database schema version, file size, WAL/SHM presence, and disk-space category; never database contents.
- Per-Bot identifiers/names only after preview; per-PC lifecycle/heartbeat summary; no disk contents or browser profile data.
- Provider names, model IDs, safe error categories, timestamps, and request IDs; no prompts, completions, tokens, headers, keys, or account identifiers.
- Connector names and connection status; no OAuth state, tokens, email contents, or connected-app data.
- Viewer failure stage and timestamps; no screenshots, VNC secrets, cookies, or clipboard contents.
- A manifest listing every included file and its byte size.

Exclude by default:

- `.env`, API keys, passwords, session secrets, OAuth tokens, cookies, session databases, raw SQLite databases, WAL/SHM contents, chat history, memories, task payloads, browser profiles, downloads, user files, screenshots, recordings, clipboard, and VM disk images.
- Full request/response bodies, model prompts/outputs, HTTP authorization headers, signed URLs, and URLs containing query parameters.
- Exact user email, home directory, public IP, and account/workspace IDs.

Implementation safeguards for a future support-bundle feature:

- Build an allowlist of fields/files; never recursively zip the application's data directory.
- Redact known secret patterns and structured fields, then scan the archive contents before export.
- Reject symlinks and path traversal; use generated archive paths; enforce file-count and total-size caps.
- Write to a temporary file with restrictive permissions; clean up temporary files on cancellation/failure.
- Show the manifest and a human-readable preview before the user saves or shares it.
- Make “export locally” the default. Any upload/share flow must be a separate, explicit action with a destination and consent.
- Add tests containing fake secrets and assert that none survive in JSON, text, archive names, or metadata.

## 8. Local Mode and privacy behavior

Diagnostics must work without internet access:

- Local checks (process, database, ports, local model endpoint, guest-agent heartbeat, local viewer, local storage) run on-device/LAN.
- Cloud checks are marked **not checked offline** or **unavailable**, not silently retried through another provider.
- Do not contact xAI, Orgo, Composio, telemetry endpoints, or any remote diagnostics service unless the user explicitly asks for that specific connection test.
- The diagnostic panel must identify local vs remote checks and show the last known result for remote checks as stale.
- No telemetry or support bundle upload is required for Full Local Mode.

## 9. Test and acceptance plan

### Unit tests

- Normalize representative errors into stable taxonomy codes: missing config, malformed config, auth failure, 429/rate limit, timeout/abort, DNS/TLS, 5xx, 404/deleted resource, capability mismatch, disk low, and unexpected exception.
- Verify public diagnostic responses and support bundles redact API keys, bearer tokens, cookies, session secrets, VNC passwords, signed URLs, email addresses, and arbitrary response bodies.
- Verify unknown fields are omitted by the support-bundle allowlist.
- Verify check timeout becomes `unknown` or `unavailable` with a safe reason and does not hang the page.
- Verify one optional service failure does not mark unrelated core checks unavailable.
- Verify no check performs a model call, VM provision/resume, app action, or data mutation unless the user explicitly initiated the relevant test.

### Integration tests

- Server liveness succeeds while an optional provider is offline; provider status is independently degraded.
- Missing required configuration is reported as a startup diagnostic where possible, while no secret value is emitted.
- SQLite unavailable/read-only/disk-low conditions produce safe, actionable diagnostics.
- Port already occupied reports the configured port and a safe resolution path without terminating the existing process.
- Orgo 401, 404, 429, 5xx, network failure, and start timeout map to distinct computer/provider states.
- A deleted computer is reported as deleted/recoverable; diagnostics do not silently erase persistent local PC data.
- Guest agent offline is distinguished from host API offline and viewer offline.
- VNC upstream connection failure, auth failure, handshake failure, and no-frame timeout are distinguishable.
- SSE disconnect/reconnect is visible and does not lose persisted conversation/task state.
- Two Bots' checks remain isolated; one Bot cannot read another user's or Bot's diagnostic detail.
- Exported support bundle contains only allowlisted data and passes a fake-secret leak test.
- Offline Local Mode completes all local checks without attempting remote calls.

### Release acceptance

- Every check has an owner, deadline, freshness window, status semantics, and safe recovery text.
- Liveness remains fast and does not depend on third-party APIs.
- Diagnostics are useful when the model provider, computer provider, or internet is unavailable.
- The user can identify which Bot PC failed without restarting or affecting other Bot PCs.
- The support bundle is local-first, previewable, redacted, size-bounded, and opt-in.
- No diagnostics feature silently uploads telemetry or initiates billable activity.

## 10. Recommended implementation slices (after owner review)

1. **Foundation:** typed diagnostic contract, stable error codes, correlation IDs, sanitized logger, cheap liveness/readiness checks.
2. **Current architecture adapters:** SQLite, agent queue, Orgo control plane, SSE, viewer, Composio metadata, voice configuration.
3. **Local Full Mode adapters:** per-Bot PC registry, guest-agent heartbeat, host-only networking, local model runtime, local viewer, per-PC storage.
4. **UI:** diagnostics page/panel, per-Bot status, recovery hints, explicit external connection tests.
5. **Support export:** allowlisted local archive, preview, redaction tests, retention controls.
6. **Acceptance:** offline tests, fault injection, privacy/redaction tests, Windows port-conflict/startup tests, per-PC isolation tests.

Do not add a diagnostics dependency until the implementation slice is approved. Prefer Node's built-in process, filesystem, networking, and timing APIs plus existing application abstractions where they are sufficient.

## Source files inspected

- `server/src/index.ts` — startup, DES self-test, current `/api/health`, server bind, scheduler/background initialization.
- `server/src/env.ts` — required environment configuration, host/port defaults, database path.
- `server/src/routes.ts` — authenticated API, SSE event stream, current health route integration.
- `server/src/computer.ts` — computer lifecycle, persisted state, timeouts, screen leases, refresh behavior.
- `server/src/orgo.ts` — Orgo HTTP wrapper, bearer authentication, request timeout, typed provider errors.
- `server/src/vnc.ts` — WebSocket/VNC relay, authentication, handshake, failure logging.
- `server/src/lib/hub.ts` — in-process SSE event fan-out.
- `server/src/agent/loop.ts` — per-Bot queues, model/tool execution, turn failure handling.
- `server/src/voice.ts` — voice provider calls and static voice-list fallback.
- `docs/ARCHITECTURE.md` — current component map and external-service dependencies.
- `README.md`, `package.json`, `server/package.json` — current setup, ports, Node version, scripts, and dependencies.

## Verification performed

- Read the source files listed above on `main`.
- Compared documented behavior against implementation where described.
- No source code, tests, dependencies, or runtime behavior were changed.
- No application tests were run because this is a documentation-only research deliverable.
