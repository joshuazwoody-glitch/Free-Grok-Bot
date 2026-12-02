# Free Full-Local Mode

**Status:** Product requirement and architecture target. This document does not claim the current runtime already implements these requirements.

## Non-negotiable outcome

A user must be able to install and run the core product in **Full Local Mode** without purchasing API access, a hosted computer, a hosted connector platform, or a subscription. The app and its local execution path should be free/open source. The user's hardware and electricity are not included in that promise.

Cloud Mode is optional and must never be required to make the local core useful.

## Required capabilities

### Local models
- Support maintained local inference runtimes and compatible open model formats.
- Discover installed models and help users select/download models with honest disk, RAM and VRAM estimates.
- Route tasks to installed local models based on capability and resources; fall back without losing task context.
- No paid model API key is required for core local chat and agent work.
- Disclose model-license differences; open weights do not always mean OSI-approved open source or unrestricted use.

### One independent local PC per Bot
Each Bot must receive its own independently isolated local VM/PC, not merely a Linux user, desktop session, container or browser profile in one shared machine.

Each Bot PC needs its own guest OS/environment and persistent virtual disk; separate filesystem, home, installed tools, processes and permissions; separate browser profile, cookies, downloads and desktop state; independent start/stop/restart/health/recovery/deletion; its own viewer/control channel; configurable CPU/RAM/disk limits; lazy startup and idle suspension; backup/restore; and no cross-Bot access unless explicitly shared.

Evaluate mature open-source VM tooling first. Compare Windows Home/Pro, macOS/Linux support, virtualization requirements, license, security updates, automation APIs and viewer integration. Containers may support the architecture but do not satisfy the independent-PC requirement.

### Local agent runtime and teamwork
- Run orchestration, task board, agent messaging, scheduling, memory and core APIs locally.
- Keep user data and Bot PC disks on the user's machine by default.
- Support interruption recovery, permission gates and an activity/audit trail.
- No external control-plane account for core local operation.

### Free/local tools and connections
Integrate maintained open-source options for browser automation, local computer use, file/document processing, local search, skills/workflows, MCP-compatible local tools, local databases, scheduling, notifications and Git/local repository workflows.

A connector can be free software and run locally while its target service remains external. Google, GitHub, email hosts and similar services may still require an account, internet, OAuth consent, service-side API access or rate limits. The app must label local/offline connectors separately, explain permissions and possible costs before setup, avoid requiring Composio or another paid aggregator for local connectors, and offer local alternatives where practical (local files, self-hosted services, etc.).

### Explicit Local/Cloud separation
- Full Local Mode must not require `XAI_API_KEY`, `ORGO_API_KEY` or `COMPOSIO_API_KEY`.
- Cloud Mode may offer hosted models, remote Bot PCs and hosted integrations, with costs disclosed.
- Mode switching must be explicit and reversible.
- Never silently upload chats, files, browser data, credentials, memories or Bot PC disks.
- Provide explicit export/import/migration with preview and confirmation.
- Keep local/cloud credentials, data roots, status indicators and logs separate.
- Identify features that inherently need external services rather than pretending they work offline.

## Proposed setup
1. User chooses Full Local Mode or Cloud Mode.
2. Local setup checks OS, CPU virtualization, RAM, disk space and GPU availability.
3. It offers local models with resource estimates and license information.
4. It installs/configures local model and VM runtimes using supported open-source tooling.
5. It creates one independent Bot PC per Bot and verifies filesystem/browser isolation.
6. It presents local tools/connectors and labels external-service requirements.
7. It runs local-only tests for chat, tools, Bot PC lifecycle, viewer, persistence and teamwork, with network access disabled after setup.

## Acceptance checklist
- [ ] Clean install starts Full Local Mode without paid API keys or cloud-provider account.
- [ ] Core chat and agent tasks run against a local model.
- [ ] Two or more Bots get distinct independently provisioned VMs/PCs.
- [ ] A Bot cannot read another Bot's private files, browser profile or disk by default.
- [ ] Each Bot PC independently starts, stops, restarts, persists data and reconnects its viewer.
- [ ] Local browser/computer use, file operations, memory, scheduling and agent messaging work.
- [ ] Local skills and MCP tools can be discovered and used with permissions.
- [ ] Network-disabled tests pass for every feature advertised as offline-capable.
- [ ] Third-party connectors disclose account/network/API requirements and are not falsely advertised as free/offline.
- [ ] Switching to Cloud Mode never silently uploads local data; migration requires preview and consent.
- [ ] Updates preserve databases, chats, settings, credentials, Bot disks, browser profiles and files, with backup/rollback.
- [ ] Documentation distinguishes free software, free model weights, free hosted tiers and paid external services.

## Open engineering decisions

Research existing open-source projects before writing replacements. Compare local model serving, VM orchestration, desktop streaming/control, browser automation, MCP, connectors and cross-platform packaging. Record license, maintenance, security posture, supported OS versions, hardware requirements, complexity and integration cost.

Do not select a VM backend solely because it works on one developer's machine. Document Windows Home/Pro differences and macOS/Linux support. Do not substitute a shared VM, Linux users or containers for independent Bot PCs.

## Current implementation honesty

The current setup still describes a runtime built around xAI, Orgo and Composio. Those integrations are not proof of a complete local mode. This is the target specification until implementation and acceptance tests demonstrate otherwise.
