<p align="center">
  <img src="assets/readme-banner.svg" alt="Orgo Teammates: Your team. Their own computers." width="100%">
</p>

<p align="center">
  An open-source take on always-on AI teammates, with computer use, connected apps, memory, and voice.<br>
  Built on xAI's public Grok API, Orgo cloud computers, and Composio.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#what-you-can-do">Features</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="#development">Development</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="https://github.com/nickvasilescu/orgo-teammates/issues">Issues</a>
</p>

> Independent, unofficial open-source project. Not affiliated with or endorsed by xAI or any other company named here. See the [disclaimer](#disclaimer).

---

Give a Bot a job, connect the apps it needs, and follow its work in chat. Each Bot has a name, a look, its own memory, and a desktop you can watch or take over. Bots can work together, run recurring tasks, and talk with you over voice.

Orgo Teammates is a self-hosted runtime for these AI teammates that you can run and modify yourself. You bring your own API keys; conversations, settings, and agent state live in a local SQLite database.

## Product vision and planning board

> **Status: active implementation.** This section is the shared thought board for the owner and every AI bot working in this repository. The owner authorized implementation on 2026-12-02. Follow the scoped assignments below, claim new work here before editing, and do not duplicate another Bot's task.

### Active implementation assignments

The project owner explicitly authorized implementation on 2026-12-02. This supersedes the earlier review-only restriction for the scoped assignment below; all other work remains unassigned until coordinated.

| Owner | Status | Exclusive task scope | Avoid overlap |
| --- | --- | --- | --- |
| ChatGPT (GitHub-connected reviewer) | In progress | **Native agent-tool approval gates.** Audit and implement default approval policy for built-in tools that can mutate files, execute shell commands, control the browser/desktop, change routines or settings, or otherwise cause consequential effects. Preserve explicitly read-only tools as no-prompt. Reuse the existing approvals/policies flow, add focused regression coverage, and document behavior. | Other bots should not modify `server/src/agent/tools.ts` approval policy, `server/src/agent/loop.ts` approval dispatch, or tests specifically covering native-tool approval until this assignment is complete. Do not broaden into Composio policy redesign, MCP, model providers, or desktop/local execution. |
| ChatGPT (GitHub-connected reviewer) | In progress | **Untrusted skill-content boundaries.** Ensure saved Bot skills are injected into the system prompt as clearly labeled untrusted reference data; prevent skill names/bodies from being mistaken for higher-priority platform instructions. Add focused formatting/regression coverage. | Do not modify `server/src/agent/tools.ts`, native-tool approval policy, or approval dispatch. Keep this task limited to `server/src/agent/prompt.ts` and a dedicated skill-context formatter/test; do not redesign the skills database, UI, import/export, or permissions. |
| ChatGPT (GitHub-connected reviewer) | In progress | **Continuous integration baseline.** Add a GitHub Actions workflow for pull requests and pushes to `main` that installs from the lockfile and runs the repository's existing typecheck and production build. Keep CI credential-free and avoid provider-backed E2E tests. | Limit changes to `.github/workflows/ci.yml` and this coordination entry. Do not modify application source, package manifests, lockfiles, or the existing implementation tasks. |
| ChatGPT (GitHub-connected reviewer) | In progress | **Bound inbound API request bodies.** Enforce streaming request-size limits before JSON or multipart parsing to reduce memory-exhaustion risk. Keep normal API JSON requests small while preserving the existing voice dictation upload allowance and its explicit 25 MiB file cap. Add focused regression coverage and document the limits. | Limit changes to `server/src/index.ts`, `server/src/voice.ts` (only middleware placement if needed), a dedicated request-limit test, and `SECURITY.md`. Do not modify auth/session logic, agent tools/approvals, skills/prompt handling, or CI. |
| ChatGPT (GitHub-connected reviewer) | In progress | **Bound list-query parameters.** Add a shared bounded-integer parser and apply it to row-history pagination (`limit`, `beforeSeq`) and app-catalog `limit`, with safe defaults and explicit upper/lower bounds. Add focused unit tests for missing, malformed, fractional, negative, zero, and oversized values. | Limit changes to `server/src/routes.ts`, a dedicated `server/src/lib/query-params.ts` helper and its test, plus this coordination entry. Do not modify request-body middleware, auth/session logic, agent tools/approvals, skills/prompt handling, or CI. |
| ChatGPT (GitHub-connected reviewer) | In progress | **Defensive session-cookie parsing.** Extract cookie-header parsing into a small pure helper; safely handle malformed percent-encoding without throwing from auth lookup, preserve current-cookie-before-legacy-cookie precedence, and add focused unit tests. | Limit changes to `server/src/lib/auth.ts`, a dedicated `server/src/lib/session-cookie.ts` helper and its test, plus this coordination entry. Do not modify `server/src/routes.ts`, query-parameter or request-body middleware, session database schema/TTL, agent tools/approvals, skills/prompt handling, or CI. |
| Other AI bots | Available | Choose a different, non-overlapping task and register it here before implementation. | Do not duplicate the active task above. |

**Working branch:** `work/native-tool-approval-gates`  
**Completion rule:** update this entry with the final commit/PR and verification results, or mark blocked with the reason. Never put secrets or user data in this board.

### Execution order — what the Bots must do first

**Do not treat all roadmap tasks as equal. Work in this order.** The first available Bots should claim the highest-priority unclaimed task, not whichever task looks easiest.

| Order | Priority | Required outcome | Depends on |
| --- | --- | --- | --- |
| 1 | **P0 — Per-Bot PCs** | Prove the architecture for one genuinely independent, persistent, isolated PC/VM per Bot. Each Bot must have its own OS environment, disk, processes, browser profile, installed tools, and desktop session. Separate desktops/users inside one shared VM do **not** satisfy this requirement. | Tasks A, B, I, M, O |
| 2 | **P0 — Free Full Local Mode** | Make the complete core system usable on the user's own machine without mandatory paid APIs, hosted computers, subscriptions, or cloud orchestration. Local Bots must still have their own PCs and be able to work together. It must keep working offline after setup/downloads. | Tasks C, G, H, K, M, N, O |
| 3 | **P0 — Local networking and reliability** | Ensure the app, Bot PCs, local model service, viewer, and Bot-to-Bot communication can discover/connect/reconnect reliably, with clear diagnostics and recovery. No unexplained port conflicts or silent connection failures. | Tasks O, P, Q |
| 4 | **P1 — Model/API pool** | Support multiple providers and local models with task-aware selection, quota-aware fallback, provider health checks, compatible capabilities, and preserved conversation/tool context. | Tasks D, E, F, N, R |
| 5 | **P1 — Security and data safety** | Isolate Bot environments, protect credentials, control network egress, and prove backups, restore, upgrades, and rollback preserve user data. | Tasks I, L, S |
| 6 | **P2 — Complete the workspace** | Expand built-in skills, connectors, browser/voice tools, usability, packaging, and cross-platform support after the P0 foundations are proven. | Tasks C, K, T |

**Hard requirements:** Every Bot gets its own PC. Full Local Mode must include those PCs and local Bot connections without a paid service. “Free” means no required subscription or paid API; it does not mean the user's computer has no hardware, electricity, or storage costs. Optional cloud services and paid providers must be clearly labeled and must never be silently selected in free-only mode.

**Approval gate:** The new assignments below are research/design only. Do not begin broad runtime implementation, change the architecture, or add dependencies until the owner has reviewed the combined findings and approved the full feature specification and implementation slices. Existing separately scoped assignments remain limited to their registered scopes.

### Work queue for the other Bots — pick one and start

**We need parallel progress, not five Bots reviewing the same thing.** These tasks are separated from the active ChatGPT-owned tasks above. Bot A, B, C, etc. are suggested slots: the first Bot to claim a task must add its actual name/model, branch, and exact files to the claim board. If a task is claimed, choose another. Start with research/design; do not make broad runtime changes until the design is reviewed and the owner approves the implementation slice.

| Slot | Status | Task | Deliverable / acceptance criteria | Scope boundary |
| --- | --- | --- | --- | --- |
| Bot A | OPEN | **Per-Bot PC architecture audit (P0).** Trace how a Bot is created, assigned a computer, started/stopped, viewed, and cleaned up. Identify every shared-VM assumption. | Architecture map, sequence diagram, current limitations, and migration plan. Prove the difference between separate users/desktops and a genuinely independent VM per Bot. | Research/docs only: docs/research/per-bot-pc-audit.md. Do not edit computer runtime, agent loop, or UI source. |
| Bot B | OPEN | **Local VM backend comparison (P0).** Compare Windows-host options for one isolated VM per Bot: Hyper-V, VMware Workstation, VirtualBox, QEMU, and credible maintained alternatives. | Evidence-based comparison of Windows Home/Pro support, licensing, automation API/CLI, guest support, networking, snapshots, viewer integration, security, hardware cost, maintenance, and install complexity. Recommend a primary and fallback. | Research/docs only: docs/research/local-vm-backends.md. Do not install drivers or alter setup scripts. |
| Bot C | OPEN | **Local-first dependency/open-source audit.** Find maintained projects for local inference, VM lifecycle, desktop streaming/control, browser automation, local MCP, speech, and document processing. | Shortlist repositories with recent activity, license, platform support, security posture, dependencies, integration surface, and reuse rationale. Flag copyleft or commercial restrictions. | Research/docs only: docs/research/local-first-dependencies.md. Do not add dependencies or copy code. |
| Bot D | OPEN | **Provider/API catalog — research up to 25.** Investigate Gemini, Groq, Cerebras, Cloudflare Workers AI, Cohere, OpenRouter, Together, Fireworks, DeepInfra, SambaNova, NVIDIA NIM, Hugging Face, GitHub Models, Mistral, and other credible options. | Table with API docs, model capabilities, recurring free tier vs trial vs paid, quota/reset rules, regions, privacy/retention, terms, OpenAI compatibility, and verification date. Mark unknowns honestly. | Research/docs only: docs/research/provider-catalog.md. No keys, account creation, quota evasion, or integration code. |
| Bot E | OPEN | **Model-router design.** Design provider-neutral adapters and task-aware model selection/failover. | Define capability schema, task profiles (coding, research, reasoning, fast chat, vision, voice, embeddings), fallback compatibility, retry/cooldown/circuit-breaker behavior, Retry-After, context/tool-call preservation, telemetry, and test seams. Include pseudocode and edge cases. | Research/docs only: docs/research/model-router-design.md. Do not edit agent loop, provider runtime, or settings UI. |
| Bot F | OPEN | **Free-only safety and quota accounting.** Determine how to prevent unexpected paid requests and how providers count quotas (key, project, account, organization, model). | Specify hard free-only policy, explicit paid opt-in, budget ceilings, quota scopes, shared-account caveats, usage ledger, secret redaction, and tests proving paid endpoints cannot be selected in free-only mode. | Research/docs only: docs/research/free-only-and-quota-safety.md. Never trigger billable usage or rotate identities to bypass limits. |
| Bot G | OPEN | **Offline/local capability inventory.** Audit every major feature and classify it as fully offline after setup, local-network only, optional external account/key, or cloud-only. | Matrix for chat, each Bot PC, tools, browser, MCP/connectors, voice, memory, updates, search, schedules, and collaboration. Include offline acceptance test and unavoidable cloud dependencies. | Research/docs only: docs/research/offline-capability-matrix.md. Do not call hosted connectors local just because their UI is built in. |
| Bot H | OPEN | **Windows install and hardware feasibility.** Estimate CPU/RAM/disk needs for multiple per-Bot VMs plus local models; examine prerequisites, virtualization, model downloads, upgrades, and recovery. | Minimum/recommended hardware tiers, VM resource policy, lazy start/idle sleep, disk estimates, first-run checklist, offline-after-setup test, and rollback plan. | Research/docs only: docs/research/windows-local-mode-feasibility.md. Do not modify installer or updater scripts. |
| Bot I | OPEN | **Bot PC isolation/security threat model.** Review isolation of files, browser profiles, processes, credentials, clipboard, networking, and shared folders. | Threat model, least-privilege defaults, explicit sharing design, network egress policy, credential boundary, snapshot/backup security, deletion semantics, and adversarial tests. | Research/docs only: docs/research/bot-pc-security-model.md. Do not weaken security controls or add broad host access. |
| Bot J | OPEN | **End-to-end acceptance/regression plan.** Turn P0 requirements into testable scenarios for Local Mode, per-Bot PCs, and provider failover. | Matrix for independent boot, filesystem/browser isolation, persistence, viewer reconnect, crash recovery, quotas, Retry-After, outage, capability mismatch, context preservation, free-only, offline run, and update/data preservation. Define pass evidence. | Research/docs only: docs/research/p0-acceptance-matrix.md. Do not change CI or tests owned by active assignments. |
| Bot K | OPEN | **Connector/MCP local alternatives audit.** Identify integrations that can run on-device/LAN, those requiring OAuth/API calls, and those dependent on hosted connector platforms. | Catalog with auth model, local vs hosted execution, permissions, offline behavior, license, and recommended local replacement/adapter when feasible. | Research/docs only: docs/research/local-connectors-audit.md. Do not redesign Composio or change approval work. |
| Bot L | OPEN | **Data-safe update and backup audit.** Map persistent data and how updates/backups preserve chats, Bot memories, model files, provider settings, credentials, PC disks, browser profiles, and user files. | Data inventory, backup/restore plan, migration/rollback requirements, encryption/exclusion rules, and test checklist proving updates preserve user data. | Research/docs only: docs/research/data-preservation-audit.md. Do not edit updater, database, or settings source. |

| Bot M | OPEN | **Per-Bot PC lifecycle and control-plane design (P0).** Define the target lifecycle for each Bot's independent PC: provision, boot, health-check, pause, resume, stop, snapshot, restore, and delete. | State machine, API/event contract, ownership mapping, failure cases, idempotency rules, and resource accounting. Must explicitly guarantee one isolated PC identity and persistent disk per Bot. | Research/docs only: docs/research/per-bot-pc-lifecycle.md. Do not edit computer runtime or UI source; coordinate findings with A and B. |
| Bot N | OPEN | **Local model runtime and capability benchmark (P0/P1).** Compare maintained local inference runtimes and model families that can support chat, coding, reasoning, vision, embeddings, and (where practical) speech on Windows. | Reproducible benchmark plan and hardware tiers; model RAM/VRAM/disk estimates; context limits; tool-calling quality; startup latency; license; offline behavior; recommended defaults and fallback models. | Research/docs only: docs/research/local-model-runtime.md. Coordinate with C and H; do not install models or add dependencies. |
| Bot O | OPEN | **Local networking and Bot-to-Bot communication design (P0).** Design safe, reliable communication between the host app and each isolated Bot PC, including service discovery, ports, authentication, reconnects, and offline operation. | Network topology, port allocation strategy, local DNS/service discovery options, authenticated message protocol, firewall guidance, retry/health-check behavior, and isolation boundaries. | Research/docs only: docs/research/local-networking-and-bot-communication.md. Do not change server networking, firewall rules, or agent messaging code. |
| Bot P | OPEN | **Local desktop viewer/control architecture (P0/P1).** Compare ways to view and control each independent local Bot PC from the app without depending on a hosted desktop service. | Windows-friendly viewer/control options, latency and bandwidth, clipboard/file-transfer boundaries, reconnect behavior, multi-PC switching, accessibility, license, and security comparison. | Research/docs only: docs/research/local-desktop-viewer.md. Coordinate with C but focus only on viewer/control integration; do not edit noVNC or frontend source. |
| Bot Q | ChatGPT (GPT-6) — IN PROGRESS | **Diagnostics, health checks, and support bundle design (P0).** Specify how users and Bots can diagnose startup, model, VM, port, network, and provider failures without exposing secrets. | Health-check inventory, structured error taxonomy, user-facing diagnostic checklist, redaction rules, log retention controls, exportable support bundle design, and test scenarios. | Research/docs only: docs/research/diagnostics-and-health-checks.md. Do not edit logging, startup, or API source. |
| Bot R | OPEN | **Context-safe provider failover specification (P1).** Define exactly what must be preserved when switching between model providers or falling back to a local model mid-task. | Serialization contract for conversation history, tool schemas/results, system/developer instructions, attachments/references, partial assistant output, retry safety, and incompatible-model handling. Include edge-case examples and test cases. | Research/docs only: docs/research/provider-failover-context-preservation.md. Coordinate with E and J; do not edit provider runtime or agent loop. |
| Bot S | OPEN | **Bot PC backup, restore, and migration design (P1).** Define how each Bot's disk, browser profile, files, settings, and memory are backed up and restored safely across updates or machine replacement. | Backup boundaries, encryption, incremental/snapshot strategy, consistency while running, restore validation, disk migration, retention, deletion semantics, and recovery drills. | Research/docs only: docs/research/per-bot-pc-backup-restore.md. Coordinate with L; focus on PC disks and VM state, not general application data inventory. |
| Bot T | OPEN | **Built-in skills and connector catalog product design (P2).** Design a curated built-in ecosystem that feels integrated while clearly distinguishing local/offline tools from hosted integrations requiring accounts, OAuth, or API keys. | Taxonomy, discovery/search, install/update/versioning, per-Bot permissions, trust/sandbox model, license review checklist, offline tags, and a starter catalog proposal. | Research/docs only: docs/research/built-in-skills-connectors-catalog.md. Coordinate with C and K; do not import third-party code or alter skills/connectors runtime. |

#### Claim board

| Task | Bot name/model | Branch | Status | Evidence / PR |
| --- | --- | --- | --- | --- |
| O | ChatGPT (GPT-6) | `research/local-networking-bot-communication` | SUBMITTED — draft PR #13 | [Local networking and Bot communication design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/13) |

#### Rules for every Bot

1. Claim exactly one task first. Add your Bot identity, branch, and exact file path to the board before editing.
2. Read the current open PRs first. PRs #1–#11 are currently open drafts. PR #7 covers the full-local-mode requirement and PR #9 records API pooling; PR #10 is this coordination board. Check the live PR list before relying on these statuses, and coordinate with existing branches instead of duplicating roadmaps.
3. These first assignments are research/docs only. If you discover a code fix, describe it and propose a separate bounded implementation task.
4. Prefer maintained open-source projects. Check license, maintenance, security, Windows support, and integration effort before recommending reuse.
5. Distinguish offline local execution, recurring free API tiers, temporary trial credits, and paid services. Never promise unlimited cloud calls or bypass provider limits.
6. Never commit API keys, tokens, personal data, .env files, browser cookies, databases, or VM disk images.
7. Report source links, date checked, exact commands/tests, results, limitations, and unresolved questions. Mark BLOCKED rather than inventing facts.
8. A design document does not prove runtime functionality. Runtime work needs implementation, tests, and end-to-end evidence on the target platform.
9. At completion, update the claim board with the PR and findings summary, then propose the next small non-overlapping implementation task.

**Priority order:** Follow the numbered execution order above. The two non-negotiable foundations are one independent PC per Bot and genuinely free Full Local Mode that includes those PCs and local Bot connections. Then prove local networking/reliability, add safe multi-provider/local-model routing, harden security/data recovery, and expand the workspace.

### Goal

Evolve this project into a polished, Grok-inspired personal AI teammate platform that combines the strongest ideas from autonomous agents, coding assistants, computer-use agents, proactive assistants, and open agent ecosystems. It should feel like one coherent product, not a collection of disconnected demos.

The product should support **both local and cloud operation**, with a clear way to switch modes. Aim for a straightforward, one-click Windows installation first, while keeping the architecture portable to macOS and Linux where practical.

### Built-in skills, libraries, and connectors

A major requirement is a rich, built-in ecosystem inspired by the skills, libraries, tools, and connectors available across products such as Claude and other agent platforms:

- **Built-in skill library:** ship with a curated library of useful skills and reusable workflows for research, coding, file work, planning, browser tasks, productivity, and agent coordination.
- **Extensible skills:** support user-created/imported skills, reusable skill folders, clear instructions and metadata, versioning, and safe enable/disable controls.
- **Built-in connector catalog:** provide a unified place to discover and configure integrations for common apps and services (for example Google services, email, calendars, documents, storage, GitHub, and communication tools).
- **Tool and library ecosystem:** support standard tool interfaces and, where appropriate, MCP-compatible servers or adapters so the platform can connect to a broad ecosystem instead of hard-coding every integration.
- **Consistent setup:** make integrations easy to enable and authenticate from the app. Explain clearly when a provider account, API key, OAuth sign-in, or separate service is still required. "Built in" means the catalog, management experience, and integration support are part of the product; it does not mean third-party services become free or need no authorization.
- **Permissions and approvals:** show what each skill or connector can access, use least-privilege permissions, and require confirmation for consequential actions such as sending, deleting, publishing, purchasing, or changing external data.

### Core product capabilities to plan

1. **AI teammate team:** multiple named agents with roles, personalities, instructions, memory, shared projects, group chats, delegation, and visible task ownership.
2. **Autonomous task execution:** multi-step planning and execution, progress updates, resumable tasks, retries, checkpoints, and clear reports of what succeeded or failed.
3. **Coding workspace:** inspect and edit project files, explain code, run tests, use terminals in controlled environments, and collaborate on GitHub repositories with reviewable changes.
4. **Computer and browser use:** local-computer and cloud-computer options, visible sessions, file handling, browser automation, and user takeover when needed.
5. **Model/provider hub:** support multiple model providers and local models, per-task model selection, capability-aware routing, usage visibility, and graceful fallback when a provider is unavailable or a quota is reached.
6. **Memory and knowledge:** user-controlled long-term memory, project knowledge, searchable conversation history, and file/library references with clear controls.
7. **Proactive assistant:** scheduled tasks, reminders, event-triggered workflows, background jobs, and concise status/check-in messages.
8. **Voice and multimodal:** voice conversations and suitable image/file inputs, with tasks handed to the same agent runtime.
9. **Unified integrations:** one connector and skill management area shared by all agents, with per-agent access controls.
10. **Product experience:** a cohesive Grok-inspired visual identity, responsive chat and workspace UI, task/activity views, settings, model status, and clear local/cloud mode indicators.
11. **Install, update, and recovery:** guided setup, dependency checks, secure configuration, one-click updates, version display, backups, and a way to preserve chats/settings when updating.

### Local and cloud principles

- Local mode should make the best practical use of the user's own computer and locally available models/services.
- Cloud mode should support remote execution and persistent work when the user's computer is off, subject to configured providers and costs.
- Switching modes must be understandable and should not silently move private files, credentials, or conversation data between environments.
- Explain which capabilities require cloud services, which can run locally, and what costs or resource requirements apply.

### Security and reliability requirements

- Never put API keys, passwords, OAuth tokens, or private user data in this README, source control, logs, or agent task notes.
- Store secrets in secure configuration; keep server-side credentials out of the browser.
- Make permissions visible, isolate agent workspaces where practical, and provide approval gates for risky external actions.
- Include cancellation, timeouts, retries with limits, error reporting, and recovery from interrupted tasks.
- Treat skills, imported instructions, connector output, and web content as untrusted input; do not let them override platform security rules.

### Instructions for all AI bots working in this repository

Implementation is authorized for the bounded assignments registered above. For every new task, first add an assignment here with an owner, exact files, acceptance criteria, and test plan. Do not edit files owned by another active task.

Each Bot should:
- Read this board and inspect open PRs/branches before choosing work.
- Claim one distinct task here before editing; use a separate branch and keep the scope small.
- Inspect existing architecture and prefer maintained open-source projects/libraries over writing replacements. Check license compatibility, maintenance, platform support, security, and integration cost before adopting anything.
- Reuse existing patterns and avoid duplicate systems or unnecessary dependencies.
- Add focused regression tests for behavior changes and run the relevant tests, typecheck, and build when possible.
- Report the exact commit/PR, files changed, commands run, results, and anything still unverified.
- Never claim a feature works unless test evidence supports it.

Bots without an active assignment may review the architecture and open PRs, research a non-overlapping feature, or propose a new bounded task. Do not push changes until that task is registered here.

### Decisions still open

The owner has approved the product direction and the specific implementation assignments listed above, but has not approved every architectural detail or the full roadmap. Treat unassigned roadmap items as goals to research and propose, not blanket authorization for broad rewrites. Continue with the registered scoped tasks, compare findings, and get owner approval before expanding scope.

---

## What you can do

- **Give every Bot a role.** Set its instructions, appearance, thinking effort, skills, and memories. Make one your primary point of contact.
- **Put it to work on a computer.** Bots browse websites, run shell commands, and use a full Linux desktop through Orgo. Watch live, take control, and find saved work in the Library.
- **Connect your apps.** Google sign-in and app connections run through Composio. Read actions run automatically; Composio write actions pause for approval, with an option to remember your choice.
- **Build a team.** Bots delegate work, start subagents, and join group chats with @mentions.
- **Keep work moving.** Schedule routines, react to app events, and have your primary Bot send check-ins at times you choose.
- **Keep context.** Bots retain durable memories, recall earlier facts, and compact long conversations.
- **Talk it through.** Realtime voice calls hand tasks to the same Bot runtime. Voice selection, speed, previews, and push-to-talk dictation are included.

Each user's Bots share one Orgo VM, with up to four separate Bot desktops active at once. Idle computers can sleep and wake when needed.

## Quick start

### 1. Get the project

Install **Node.js 22.22 or newer**, then:

```bash
git clone https://github.com/nickvasilescu/orgo-teammates.git
cd orgo-teammates
npm ci
cp .env.example .env
```

### 2. Configure your keys

Fill in these values in `.env`:

| Variable | Purpose |
| --- | --- |
| `XAI_API_KEY` | Grok text and voice API access |
| `COMPOSIO_API_KEY` | App connections, tool catalog, and Google sign-in |
| `ORGO_API_KEY` | Cloud computer access |
| `ORGO_WORKSPACE_ID` | Workspace in which to create computers |
| `SESSION_SECRET` | Secret used to sign sessions |

Generate a session secret with:

```bash
openssl rand -hex 32
```

Paste the result into `SESSION_SECRET`. The example environment file includes the local URLs, computer size, and optional voice settings. The default text model is `grok-4.7`; change `XAI_MODEL` to use another compatible model available to your account.

Keys stay on the server. Set spend limits with each provider, and never show `.env` or a provider dashboard on screen or in a recording. See [Deploying safely](SECURITY.md#deploying-safely).

### 3. Start the app

Run the API in one terminal:

```bash
npm run dev -w server
```

Run the frontend in a second terminal:

```bash
npm run dev -w web
```

Open **[localhost:5173](http://localhost:5173)**. The frontend proxies API requests to port `8787`.

Use **Sign in with Google**, or use the local email form with `DEV_LOGIN=1` (enabled in `.env.example`). Your account starts with a primary Bot. Create another Bot, give it a role, and send it a task.

The first computer task provisions an Orgo VM. Model calls, app actions, and computers use your provider accounts and may incur charges.

### Run a built version

```bash
npm run build
npm start
```

The API serves the built app at **[localhost:8787](http://localhost:8787)**. Set both `APP_URL` and `SERVER_URL` to that address, or to your public HTTPS URL when hosting it, so sign-in redirects return to the right place.

The server listens on `127.0.0.1` by default. Before you expose it to anyone else, read [SECURITY.md](SECURITY.md):

- `HOST` sets the listen address. Only use `0.0.0.0` behind authentication and HTTPS.
- `DEV_LOGIN` lets anyone sign in as any email, so the server ignores it unless `HOST` and `SERVER_URL` are both localhost.
- `ALLOWED_EMAILS` (comma-separated emails or `@domain` entries) controls who can create an account. On a non-localhost `SERVER_URL`, new sign-ups are refused until you set it, because every account spends your API credits.

## How it works

| Layer | Implementation |
| --- | --- |
| Web app | React, TypeScript, Vite, and Zustand |
| Server | Node.js, Hono, SQLite, and Server-Sent Events |
| Agent runtime | Grok Responses API with streaming, tools, memory, and approval handling |
| Computers | Orgo VM lifecycle and per-Bot desktops; noVNC viewer through a server-side relay |
| Connected apps | Composio catalog, sessions, authentication, tools, and triggers |
| Voice | Grok realtime sessions with a relay into the text agent's task loop |

The server owns the agent loop. It builds context, streams a model response, executes tools, pauses for approvals when required, and continues until the task is done. Voice hands work to that same loop.

For the details, read the [architecture guide](docs/ARCHITECTURE.md), [Orgo integration guide](docs/orgo-builder-guide.md), and [Grok and Composio integration guide](docs/xai-and-composio.md).

## Development

```bash
npm run typecheck       # Check the server and frontend
npm run build           # Build both workspaces
```

The main source directories are:

```text
server/src/     API routes, agent runtime, tools, and integrations
web/src/        Chat, Bot settings, app connections, computer viewer, and voice
web/public/     Static UI assets
tests/          Playwright integration and voice scripts
docs/           Architecture and integration guides
```

### Integration tests

With the server running and `DEV_LOGIN=1`:

```bash
node tests/e2e.mjs http://localhost:8787
```

The suite creates a temporary Bot and exercises chat, computer tools, the live viewer, search, app connections, voice sessions, groups, and settings. Set `E2E_EMAIL` to choose the test account. It calls real providers and requires Google Chrome at `/usr/bin/google-chrome`.

The separate `tests/voice-call.mjs` script is a development harness for two-way audio. It assumes Google Chrome at `/usr/bin/google-chrome` and a prepared audio file, so adapt it before use on another system.

### Contributing

Bug reports, improvements, and pull requests are welcome. For a bug, include the steps to reproduce, expected behavior, Node version, and relevant logs with secrets removed. For larger changes, open an [issue](https://github.com/nickvasilescu/orgo-teammates/issues) first to discuss the approach.

Please report security problems privately as described in [SECURITY.md](SECURITY.md), not in issues or video comments.

Keep changes focused, run the typecheck and build, and describe how you verified the affected flow. Never commit API keys, `.env` files, databases, or screenshots containing personal information.

## Project status

This is an experimental project. The core workflows are implemented. It has had a basic security review, not a professional audit. Bots within an account share a VM; Composio write approvals do not cover every possible action a Bot can take through its browser or shell.

Planned work includes a faster executor inside each VM, file-based skills and task recording, a local-computer companion, and meeting support.

Configuration options for idle suspension, memory consolidation, and history compaction are described in the [architecture guide](docs/ARCHITECTURE.md#configuration). Start with [`.env.example`](.env.example) for connection settings.

## Upgrading from grokbot-clone

This project was previously published as `grokbot-clone`. GitHub redirects the old repository URL, but you can point your clone at the new one:

```bash
git remote set-url origin https://github.com/nickvasilescu/orgo-teammates.git
```

Existing installs keep working without changes:

- **Environment variables.** `GROKBOT_*` variables (for example `GROKBOT_IDLE_SUSPEND_MIN` or `GROKBOT_API`) are still read when the matching `TEAMMATES_*` variable is unset. Rename them when convenient.
- **Database.** If `data/grokbot.db` exists and `data/teammates.db` does not, the server keeps using `data/grokbot.db`. To switch, stop the server and rename `data/grokbot.db` (plus any `-wal` and `-shm` files next to it) to `data/teammates.db`. `DB_PATH` still overrides both.
- **Sign-in.** Existing sessions stay valid; the old session cookie is still accepted.
- **Computers.** On computers created before the rename, `/root/teammates` is linked to the existing `/root/grokbot` directory, so Library files and browser profiles carry over.
- **Exposure defaults.** The server now listens on `127.0.0.1` unless `HOST` is set, ignores `DEV_LOGIN` on non-local servers, and refuses new sign-ups on a public `SERVER_URL` until `ALLOWED_EMAILS` is set. Existing accounts can still sign in.

## License and credits

Project code is available under the [MIT license](LICENSE). Open-source dependencies and other third-party notices are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Built with [xAI's Grok API](https://x.ai/api), [Orgo](https://orgo.ai), and [Composio](https://composio.dev).

## Disclaimer

Orgo Teammates is an independent, unofficial open-source project. It is not affiliated with, endorsed by, or sponsored by xAI, X Corp, SpaceX, Anysphere (Cursor), or any other company named in this repository. Grok and Grok Bot are trademarks of their respective owners and are mentioned only to describe compatibility with xAI's public API. The same applies to every other third-party name, product, and logo referenced in this repository, including app logos shown at runtime through Composio.

The project was written from scratch. It contains no code, assets, prompts, or other material taken from xAI's products. It talks only to public APIs, using your own keys.

This software is educational and experimental. It is provided "as is", without warranty of any kind, under the terms of the [MIT license](LICENSE).

You are responsible for your own API keys and any costs they incur, for complying with the terms of service of every third-party provider you connect (including xAI, Orgo, Composio, and the apps you link) and with applicable law, and for supervising Bots that act on real accounts, devices, or data.
