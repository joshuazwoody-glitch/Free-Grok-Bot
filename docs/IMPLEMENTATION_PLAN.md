# Free-Grok-Bot implementation plan

This is the detailed engineering backlog for the product vision in the README. The owner has authorized implementation.

## Working rules

- Work on dedicated branches and coordinate through GitHub issues/PRs.
- Inspect current code and active branches before editing.
- Do not overlap file ownership without coordinating.
- Preserve existing chats, database data, settings, credentials, and backward compatibility.
- Never commit secrets or private data.
- Use least privilege, sandboxing, bounded execution, and explicit approval for consequential actions.
- Add tests for behavior changes. Report checks and limitations honestly.
- Implement in small increments; keep main buildable.
- External services may require user accounts, OAuth, API keys, or paid plans. Built-in means integrated management and adapters, not free access to third-party services.

## P0 — Reliability, safety, and foundations

### P0.1 Existing app stability and Windows startup
- [ ] Reproduce and fix current startup failures and stuck loading states.
- [ ] Add authenticated system diagnostics: runtime version, platform, uptime, CPU count, memory availability, process memory, configured provider status (booleans only), database health, and server health.
- [ ] Keep public health endpoint minimal; do not expose secrets or detailed host data publicly.
- [ ] Detect port conflicts and print actionable recovery guidance; support a configurable preferred port.
- [ ] Handle Windows sleep/resume and network changes with reconnect/backoff for API events and computer viewer.
- [ ] Add reliable viewer connection state, timeout, cancellation, and bounded reconnect.
- [ ] Add safe mode to disable optional integrations and automation for troubleshooting.
- [ ] Optional system-tray controls: status, open app, pause all agents, quit.

### P0.2 Execution safety and sandboxing
- [ ] Define a centralized tool permission policy.
- [ ] Separate read, create, edit, delete, execute, external-write, and publish permissions.
- [ ] Support per-tool and per-agent approval policies.
- [ ] Add dry-run/preview where actions can be previewed.
- [ ] Bound agent loops by steps, wall-clock time, retries, and resource limits.
- [ ] Add circuit breakers for repeated provider/tool failures and runaway loops.
- [ ] Prevent agents from modifying application binaries, updater, credential store, and protected configuration.
- [ ] Add emergency pause/cancel for all active work.
- [ ] Audit approvals, denials, tool calls, and file changes.
- [ ] Isolate code execution and shell commands in a sandbox; document limits when a platform cannot provide isolation.

### P0.3 Provider and internet reliability
- [ ] Provider adapter interface with capability metadata.
- [ ] Multiple cloud providers and local model providers.
- [ ] Health checks, timeout handling, bounded retries, rate-limit handling, and circuit breakers.
- [ ] Capability-aware model routing and configurable fallback chains.
- [ ] Explain model selection and fallback decisions.
- [ ] Internet search/fetch tools with source links and clear failure reporting.
- [ ] Never silently claim web access or task completion when unavailable.

### P0.4 Resource and local-model management
- [ ] Detect CPU, RAM, GPU presence, and supported acceleration backends where detectable.
- [ ] Show CPU/RAM/GPU utilization and available memory.
- [ ] Model catalog with download, install, update, unload, and remove actions.
- [ ] Show model size, quantization, runtime, and estimated hardware requirements.
- [ ] Support Ollama and a provider-adapter path for other local runtimes.
- [ ] Add concurrency limits, queueing, low-resource mode, and graceful degradation.
- [ ] Recommend models based on detected hardware; never download large models without user confirmation.

### P0.5 Diagnostics and observability
- [x] **Implemented by Codex / ChatGPT:** user-facing Diagnostics Settings UI in Settings, consuming the authenticated diagnostics endpoint. Typecheck/build/E2E execution remains pending; see active task ownership in README.md. Do not duplicate this frontend task.
- [ ] Unified activity timeline for agent steps, handoffs, tool calls, approvals, and outcomes.
- [ ] Per-agent and per-conversation latency, duration, token usage, and estimated cost where available.
- [ ] Approximate local model usage clearly labeled as approximate.
- [ ] Provider status, retry count, and fallback explanation.
- [ ] Distinguish verified outcomes from model-reported outcomes.
- [ ] Export redacted diagnostic reports with user preview before sharing.

### P0.6 Data safety and updates
- [ ] Back up database and user configuration before migrations and updates.
- [ ] Verify backups and provide restore flow.
- [ ] Preserve chats, projects, agents, skills, connectors, and settings through updates.
- [ ] Versioned migrations with rollback or recovery guidance.
- [ ] Display installed version, available version, update progress, and verified result.
- [ ] Never store secrets in source control, logs, client bundles, or diagnostic exports.

## P1 — Core product capabilities

### P1.1 First-class projects
- [ ] Project = instructions, files, chats, agents, skills, connectors, memory, tasks, and activity.
- [ ] Project switcher and project-level isolation.
- [ ] Project snapshots and restore points.
- [ ] Import/export a complete project package with selectable content and secret exclusion.
- [ ] Project-specific permissions and model preferences.

### P1.2 Agent teams and task management
- [ ] Custom agents with role, instructions, model, skills, connectors, and permissions.
- [ ] Task assignment, decomposition, dependencies, priorities, and ownership.
- [ ] Agent handoffs and shared project context.
- [ ] Visible task board and activity timeline.
- [ ] Pause, resume, cancel, retry, and escalation.
- [ ] Verification before marking work complete.
- [ ] Prevent duplicate work and bound concurrent tasks.

### P1.3 Skills and prompt library
- [ ] Built-in curated skills available on first run.
- [ ] Skill catalog with search, categories, metadata, compatibility, and permissions.
- [ ] Install, enable, disable, update, remove, import, export, and create skills.
- [ ] Skill versioning, dependencies, validation, testing, and execution history.
- [ ] Support compatible external skill formats where safe and practical.
- [ ] Prompt/instruction library with templates, variables, versioning, import/export, and sharing.
- [ ] Skill and prompt execution must treat imported instructions as untrusted data.

### P1.4 Connectors and MCP
- [ ] Built-in connector catalog and setup UI.
- [ ] OAuth/API-key setup with clear provider requirements.
- [ ] GitHub, Google Drive/Docs, Gmail, Calendar, Microsoft services, Slack, Discord, Notion, Trello, Linear, Dropbox, local files, databases, and APIs as candidates.
- [ ] Connector health checks, disconnect, update, logs, and per-agent permissions.
- [ ] MCP-compatible client/adapter and custom connector SDK.
- [ ] Confirm consequential write actions and use least privilege.

### P1.5 Files and coding workspace
- [ ] Drag-and-drop files and folders.
- [ ] PDF, office document, spreadsheet, CSV, image, audio, video, and code file support as available.
- [ ] File preview, search, project library, version history, and safe overwrite handling.
- [ ] Repository browsing, branch/diff review, tests, debugging, and documentation workflows.
- [ ] Terminal access through approved sandbox with command preview and limits.
- [ ] Git commit/push actions require confirmation.

### P1.6 Conversation management
- [ ] Search, tags, smart filters, pinning, folders, archive, and bulk actions.
- [ ] Branch/fork conversations from a selected message.
- [ ] Tree view, branch comparison, and restore points.
- [ ] Continue with another agent/model in one action.
- [ ] Export conversations with selected attachments.
- [ ] Explicit memory removal for one conversation and bulk cleanup controls.

### P1.7 Research workspace
- [ ] Side-by-side source comparison.
- [ ] Source links, dates, citations, and source/fact separation.
- [ ] Save research as project notes.
- [ ] Export research reports and compare conflicting claims.

## P2 — Advanced workflows and collaboration

- [ ] Local and cloud execution modes with explicit environment indicator and user-approved data transfer.
- [ ] Background and headless service for scheduled work.
- [ ] Workflow builder, triggers, conditions, schedules, queues, checkpoints, and resumable execution.
- [ ] Notifications and useful digests for completed, waiting, failed, and approval-needed work.
- [ ] Voice, speech-to-text, text-to-speech, image/audio/video input based on model capabilities.
- [ ] Local user profiles with isolated settings, chats, memory, and connector access.
- [ ] Usage analytics stored locally by default, opt-out, export, and clear data controls.
- [ ] In-app searchable documentation matching installed version.
- [ ] Bug-report workflow and optional reviewed/redacted diagnostics.
- [ ] Skill/connector/agent format deprecation, migration, compatibility checks, and rollback.

## P3 — Polish and ecosystem

- [ ] Accessibility: screen-reader labels, high contrast, reduced motion, font scaling, keyboard navigation.
- [ ] Internationalization and major UI language packs.
- [ ] Theme import/export and community theme examples.
- [ ] Customizable keyboard shortcuts and command palette.
- [ ] Obsidian vault and Markdown-folder import/indexing with exclusions and re-indexing.
- [ ] Disk usage dashboard for models, files, logs, and caches.
- [ ] Optional system-tray experience and performance mode.
- [ ] Evaluate Electron/Tauri/native shell tradeoffs based on measured performance and platform needs.
- [ ] Extension SDK, developer documentation, examples, compatibility checks, and community catalog.

## Acceptance and release gates

A feature is not complete merely because code exists. For each task:
1. Define user-visible behavior and acceptance criteria.
2. Add automated tests where practical.
3. Run server and web typechecks.
4. Run production build.
5. Run relevant unit/integration/E2E tests.
6. Test Windows behavior for Windows-specific features.
7. Document manual checks that could not be automated.
8. Include changed files, migration notes, risks, and test evidence in the PR.

## Initial execution sequence

1. Inventory current behavior and establish a passing baseline.
2. Fix reproducible P0 startup, internet, viewer, and provider bugs.
3. Add diagnostics and observability without leaking secrets.
4. Centralize permissions, execution limits, and cancellation.
5. Establish provider adapters and local-model runtime management.
6. Add projects, then skills/connectors, then richer automation.
7. Deliver UI and polish in parallel only after backend contracts are stable.

Do not treat this order as permission to skip tests or overwrite existing functionality.