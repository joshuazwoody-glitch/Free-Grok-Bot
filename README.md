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
| Other AI bots | Available | Choose a different, non-overlapping task and register it here before implementation. | Do not duplicate the active task above. |

**Working branch:** `work/native-tool-approval-gates`  
**Completion rule:** update this entry with the final commit/PR and verification results, or mark blocked with the reason. Never put secrets or user data in this board.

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

### P0: genuinely free full-local mode

**The complete core product must be usable locally at no subscription cost and without any cloud API key.** A clearly visible Local Mode switch should make the app operate using the user's own computer and locally installed/open-source components wherever practical.

Full Local Mode must cover:
- Local model inference through supported local runtimes (for example, Ollama or llama.cpp-compatible backends), with model download/setup guidance and hardware checks.
- A separate, persistent, isolated local PC/VM for **each Bot**. A shared VM with separate users or desktop sessions is not equivalent to one PC per Bot. Each Bot PC needs its own files, installed tools, browser profile, desktop session, lifecycle, resource limits, and viewer/control channel.
- Local agent orchestration, Bot-to-Bot task messaging, local files and project memory/database, and local tool execution.
- Local browser/computer automation and local connectors/MCP servers where the integration can run without a hosted intermediary.
- Local voice and other supported features when a suitable local model/runtime is available; clearly label any feature that still requires an external service.
- No required Orgo, hosted Composio execution, paid model API, subscription, or remote account for the core local workflow.

The app must show a capability matrix for Local Mode: **works fully offline**, **works on the local network**, **requires an optional third-party account/key**, or **cloud-only**. Never label a cloud-dependent feature as fully local. Do not silently send prompts, files, credentials, telemetry, or conversation data to a cloud provider. Make any optional cloud connection explicit and user-controlled.

Local Mode must remain usable after disconnecting the internet once required local models and components are installed. Explain that local inference is free of per-request API charges but still uses the user's hardware, electricity, storage, and network where applicable. Prefer permissively licensed, maintained open-source components and document licenses, setup, hardware requirements, and provenance.

Current implementation must not be misrepresented: the existing shared Orgo VM architecture is not the target per-Bot PC design. Keep cloud mode as an optional capability, not a prerequisite.

### Model provider pool, quota-aware fallback, and task routing

Build a provider hub where users can add multiple API providers and multiple keys/accounts per supported provider, test connections, enable/disable entries, set priorities, and see model availability and usage/quota status. Keep secrets encrypted or in an OS credential store; never expose keys to the browser, logs, README, agent prompts, or Git history.

The router must:
- Maintain a provider/model registry with capability metadata (coding, reasoning, fast chat, long context, vision, audio, embeddings, structured output/tool calling), context limits, supported modalities, latency/health, pricing, and whether the currently available tier is genuinely free.
- Let users define task profiles and priorities (for example coding, research, planning/reasoning, fast everyday chat, vision, voice, and embeddings). Choose a model that supports the task rather than blindly choosing the next key.
- Support ordered fallback chains and automatic failover for rate limits, quota exhaustion, temporary outages, timeouts, and provider errors. Respect Retry-After and provider reset windows; use bounded retries, cooldowns, circuit breakers, and backoff to avoid hammering unavailable services.
- Preserve conversation and tool-call context when switching providers; normalize provider-specific request/response formats and handle incompatible tools, context sizes, and modalities safely.
- Track usage and quota independently by provider, account, project, model, and key according to the provider's actual quota rules. Do not assume multiple keys multiply quotas: some providers enforce limits at project/account level.
- Offer a **free-only** policy that never falls back to a paid endpoint. Paid providers/models must remain disabled unless the user explicitly opts in; never trigger billing or add a payment method automatically.
- Clearly distinguish recurring free tiers, free models with shared caps, temporary trial credits, and paid-only APIs. Do not advertise a provider as free or unlimited without current evidence. Refresh provider metadata and show when limits were last verified.
- Allow local models to be the final fallback, so a task can continue locally when all configured cloud providers are unavailable. If no compatible model exists, explain why and ask before changing task requirements.
- Support user-defined model priorities per task and Bot, plus a manual override. Record which provider/model handled each request and why.

Research and maintain a catalog of up to **25 worthwhile provider/API integrations**; this is a research target, not a requirement to connect 25 services or a claim that 25 have free tiers. Evaluate each on model quality/capabilities, free-tier reality, quota rules, privacy/data retention, terms, reliability, OpenAI-compatible support, region availability, maintenance, and integration effort. Start with a smaller verified set and add providers through a common adapter interface. Never rotate keys/accounts to evade provider limits or terms; fallback must respect each provider's policies.

**Acceptance criteria:** Local Mode can complete core chat, agent teamwork, per-Bot PC use, and supported local tools with internet disconnected after setup; no cloud credentials are required. With cloud providers configured, a simulated quota/rate-limit failure selects the next compatible allowed model, preserves context, records the reason, and never selects a paid model under free-only policy. Tests cover cooldown/reset, retries, incompatible capabilities, provider outages, secret redaction, and per-task routing.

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

**Current limitation:** the existing implementation gives Bots desktops within one shared Orgo VM; that is not an independent PC per Bot. **Target:** each Bot gets its own isolated, persistent PC/VM with its own lifecycle and viewer. Cloud computers remain optional; Full Local Mode must provide local per-Bot PCs without requiring Orgo.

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
