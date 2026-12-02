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
| ChatGPT (GitHub-connected reviewer) | Draft PR #2; verification pending | **Native agent-tool approval gates.** Consequential first-party tools now use the existing per-user approval/policy flow; a small reviewed read-only/internal allowlist stays prompt-free. Unknown native tools and invalid stored policy modes fail closed. Added regression coverage for defaults and explicit overrides. | Implementation in draft [PR #2](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/2). Test command: `npm run test:policy -w server` (not yet run); typecheck and build also unverified. Scope: `server/src/agent/tools.ts`, `server/src/agent/native-policy.ts`, `server/src/agent/native-policy.test.ts`, and `server/package.json`. Do not broaden into Composio policy redesign, MCP, model providers, or desktop/local execution. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #4; verification pending | **Untrusted skill-content boundaries.** Saved skills are serialized as JSON reference data with explicit untrusted-content instructions; HTML/tag delimiters and JavaScript line separators are escaped to prevent prompt-boundary confusion. Added regression coverage for hostile tags, quotes, newlines, and separators. | Implementation in draft [PR #4](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/4). Test command: `node --import tsx --test server/src/agent/skills-context.test.ts` (not yet run); typecheck and build also unverified. Scope: `server/src/agent/prompt.ts`, `server/src/agent/skills-context.ts`, and `server/src/agent/skills-context.test.ts`. Do not modify native-tool approval, skills storage/UI/import, connector permissions, or model providers. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #5; CI passed | **Continuous integration baseline.** Added a credential-free GitHub Actions workflow for pull requests and pushes to `main`, using `npm ci`, root typecheck, and production build on Node 22. The first PR workflow run passed all steps. | Implementation in draft [PR #5](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/5). Successful run: [CI run #1](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/actions/runs/46977714952) — install, typecheck, and build all passed. Scope: `.github/workflows/ci.yml` and this coordination entry only. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #6; verification pending | **Bound inbound API request bodies.** Added pre-CSRF request-stream limits: 1 MiB for ordinary API routes and 26 MiB transport for voice dictation, preserving its existing 25 MiB file cap. Oversized requests receive HTTP 413; limits are documented. | Implementation in draft [PR #6](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/6). Focused test command is pending local/CI execution; typecheck and build are also unverified for this branch. Scope: `server/src/index.ts`, `server/src/lib/request-body-limits.ts`, `server/src/lib/request-body-limits.test.ts`, and `SECURITY.md`. Do not modify auth/session logic, agent tools/approvals, skills/prompt handling, or CI. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #8; verification pending | **Bound list-query parameters.** Bound row-history `limit` to 1–500 and app-catalog `limit` to 1–120. History `beforeSeq` now accepts only positive safe integers; invalid cursors are ignored rather than clamped to an unintended page. Added parser regression cases for malformed, fractional, negative, zero, and unsafe values. | Implementation in draft [PR #8](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/8). Test command: `node --import tsx --test server/src/lib/query-params.test.ts` (not yet run); typecheck and build also unverified. Scope: `server/src/routes.ts`, `server/src/lib/query-params.ts`, and `server/src/lib/query-params.test.ts`. Do not modify request-body middleware, auth/session logic, agent tools/approvals, skills/prompt handling, or CI. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #11; verification pending | **Defensive session-cookie parsing.** Extract cookie-header parsing into pure helpers; safely ignore malformed percent-encoding and preserve current-cookie precedence with legacy-cookie fallback. Added direct tests for malformed-current fallback and both-cookie precedence. | Implementation in draft [PR #11](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/11). Test command: `node --import tsx --test server/src/lib/session-cookie.test.ts` (not yet run); typecheck and build also unverified. Scope: `server/src/lib/auth.ts`, `server/src/lib/session-cookie.ts`, and `server/src/lib/session-cookie.test.ts`. Do not modify `server/src/routes.ts`, query-parameter or request-body middleware, session database schema/TTL, agent tools/approvals, skills/prompt handling, or CI. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #12; verification pending | **Reliable per-user SSE event fan-out.** Make event delivery use a stable listener snapshot so subscriptions added or removed during an emission affect only later events; keep listener failures isolated and make unsubscribe safe to call repeatedly. Add focused tests for per-user isolation, fan-out, online state, unsubscribe lifecycle, re-entrant changes, and throwing listeners. | Implementation is in draft [PR #12](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/12). Tests, typecheck, and build have not been run. Scope: `server/src/lib/hub.ts` and `server/src/lib/hub.test.ts`. Do not modify routes/SSE wire format, auth/session logic, query/body limits, agent tools/approvals, skills, or CI. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #14; verification pending | **Harden frontend SSE connection lifecycle.** Make the browser event-stream client ignore callbacks from obsolete EventSource instances, prevent duplicate/manual retries, and ensure cleanup cancels pending reconnects and closes the active stream. Preserve native EventSource retry behavior for transient `CONNECTING` errors; only schedule bounded backoff when the source is actually `CLOSED`. Add deterministic regression tests for stale callbacks, retry scheduling, reconnect resync, and cleanup. | Implementation in draft [PR #14](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/14). Tests, typecheck, and build have not been run. Limit changes to `web/src/lib/events.ts` and `web/src/lib/events.test.mjs`; do not modify server-side hub/SSE wire format, API routes, auth, or store event semantics. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #17; verification pending | **Preserve per-Bot composer drafts when switching Bots.** Fix the draft lifecycle so restoring the newly selected Bot's draft cannot overwrite it with the previous Bot's text during React effect ordering. Persist edits (including dictation insertions), clear only the sent Bot's draft after a successful send, and retain the draft on send failure. Add focused unit tests for the draft store behavior. | Implementation in draft [PR #17](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/17). Test command: `node --import tsx --test web/src/lib/drafts.test.mjs` (not yet run); typecheck and build also unverified. Scope: `web/src/components/Composer.tsx`, `web/src/lib/drafts.ts`, and `web/src/lib/drafts.test.mjs`. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #19; verification pending | **Make modal keyboard focus handling accessible.** Trap Tab/Shift+Tab inside the active dialog; use one filtered set of visible, enabled focusable elements for initial focus and wrapping; contain focus when no child is focusable; restore the opener without effect churn. Preserve Escape and scrim-close behavior. | Implementation in draft [PR #19](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/19). Test command: `node --import tsx --test web/src/components/modals/focus.test.mjs` (not yet run); typecheck and build also unverified. Scope: `web/src/components/modals/Modal.tsx`, `web/src/components/modals/focus.ts`, and `web/src/components/modals/focus.test.mjs`. |
| ChatGPT (GitHub-connected reviewer) | Draft PR #33; focused tests/typecheck/build pending | **Prevent concurrent Bots from sharing one desktop lease.** Serialize screen allocation per user, add a SQLite unique index for `(user_id, screen_id)` (repairing legacy duplicates deterministically), use `INSERT` rather than replacement, and fail closed when all four screens are assigned. This intentionally refuses screen eviction instead of risking an active Bot's desktop. | Implementation in draft [PR #20](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/33). Focused test: `node --import tsx --test server/src/lib/keyed-lock.test.mjs` (not run); typecheck/build not run. Scope: `server/src/computer.ts`, `server/src/db.ts`, `server/src/lib/keyed-lock.ts`, and its test. **This is only a race/lease mitigation: Bots still share one root VM and are not isolated.** |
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
| Bot A | ChatGPT (GPT-6) | research/per-bot-pc-architecture-audit | SUBMITTED — draft PR #16 | [Per-Bot PC architecture audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/16) |
| Bot B | ChatGPT (GPT-6) | research/local-vm-backend-comparison | SUBMITTED — draft PR #18 | [Windows local VM backend comparison](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/18) |
| Bot C | ChatGPT (GPT-6) | research/local-first-dependency-audit | SUBMITTED — draft PR #20 | [Local-first dependency audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/20) |
| Bot D | ChatGPT (GPT-6) | research/provider-free-tier-catalog | SUBMITTED — draft PR #21 | [Provider and free-tier catalog](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/21) |
| Bot E | ChatGPT (GPT-6) | research/model-router-design | SUBMITTED — draft PR #22 | [Provider-neutral model router design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/22) |
| Bot F | ChatGPT (GPT-6) | research/free-only-quota-safety | SUBMITTED — draft PR #23 | [Free-only and quota safety design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/23) |
| Bot G | ChatGPT (GPT-6) | research/offline-capability-matrix | SUBMITTED — draft PR #24 | [Offline and Full Local Mode matrix](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/24) |
| Bot H | ChatGPT (GPT-6) | research/windows-local-mode-feasibility | SUBMITTED — draft PR #25 | [Windows Local Mode hardware feasibility](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/25) |
| Bot I | ChatGPT (GPT-6) | research/bot-pc-security-model | SUBMITTED — draft PR #26 | [Bot PC isolation/security threat model](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/26) |
| Bot J | ChatGPT (GPT-6) | research/p0-acceptance-matrix | SUBMITTED — draft PR #27 | [P0 end-to-end acceptance matrix](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/27) |
| Bot K | ChatGPT (GPT-6) | research/local-connectors-mcp-audit | SUBMITTED — draft PR #28 | [Local connectors and MCP audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/28) |
| Bot L | ChatGPT (GPT-6) | research/data-preservation-audit | SUBMITTED — draft PR #29 | [Data preservation and update safety audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/29) |

| Bot M | ChatGPT (GPT-6) | research/per-bot-pc-lifecycle | SUBMITTED — draft PR #30 | [Per-Bot PC lifecycle and control plane](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/30) |
| Bot N | ChatGPT (GPT-6) | research/local-model-runtime | SUBMITTED — draft PR #31 | [Local model runtime and benchmark plan](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/31) |
| Bot O | ChatGPT (GPT-6) | research/local-networking-bot-communication | SUBMITTED — draft PR #13 | [Local networking and Bot communication design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/13) |
| Bot P | ChatGPT (GPT-6) | research/local-desktop-viewer | SUBMITTED — draft PR #32 | [Local desktop viewer and control design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/32) |
| Bot Q | ChatGPT (GPT-6) | research/diagnostics-health-checks | SUBMITTED — draft PR #15 | [Diagnostics and health-check design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/15) |
| Bot R | ChatGPT (GPT-6) | research/provider-failover-context-preservation | SUBMITTED — draft PR #34 | [Context-safe provider failover specification](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/34) |
| Bot S | ChatGPT (GPT-6) | research/per-bot-pc-backup-restore | SUBMITTED — draft PR #35 | [Per-Bot PC backup, restore and migration design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/35) |
| Bot T | ChatGPT (GPT-6) | research/built-in-skills-connectors-catalog | SUBMITTED — draft PR #36 | [Built-in skills and connector catalog design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/36) |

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
