# Built-in skills and connector catalog product design

**Status:** Research/design proposal (Task T, P2)  
**Repository baseline:** main, reviewed 2026-12-02  
**Related research:** Task C local-first dependency audit (PR #20), Task K local connectors/MCP audit (PR #28), Task I PC security model (PR #26), Task R context-safe provider failover (PR #34).  
**Scope:** Product/design only. No packages, connectors, OAuth grants, skills or runtime code changed.

## Executive recommendation

Build one integrated **Library** experience with two clear catalog types:

1. **Skills** — reusable instructions/workflows that a Bot can learn and invoke.
2. **Connectors and tools** — executable capabilities, classified by where they run, what data they can access, what permissions they need, and whether they work offline.

Do not present a hosted SaaS connector as “local” just because an MCP client/server process runs on the user's PC. Use explicit availability labels: Built-in local, Local MCP, Self-hosted service, Local process + cloud API, Hosted connector, and Cloud-only.

The built-in catalog should be curated and version-pinned, with source/license provenance, per-Bot permissions, safe installation/update/rollback, and clear user consent. Do not automatically install arbitrary MCP servers or run skill instructions as trusted code.

## 1. Current product baseline

- Current main has a skills table in SQLite with Bot ID, name, body and creation time.
- Skills are included in the agent's prompt/context path; there is no complete package registry, versioned install/update lifecycle or curated discovery catalog in the inspected main tree.
- Native tools are defined in server/src/agent/tools.ts and execute in the host/server process, with desktop actions routed to the current shared Orgo computer.
- App connectors are currently provided through hosted Composio catalog, OAuth/session management and remote tool execution in server/src/composio.ts.
- server/src/env.ts requires COMPOSIO_API_KEY at startup, so current main cannot be described as a complete Local Only connector architecture.
- Existing local tools (files, memory, tasks, routines, computer control) should become first-class built-in entries, but their future execution must be scoped to the selected Bot PC and its host broker permissions.
- Task #4 security work treats saved skill content as untrusted prompt data. That trust boundary must remain in place when skills are installed from a catalog.

## 2. Catalog taxonomy and labels

Every catalog entry has one primary execution class and optional capability tags.

| Class | Meaning | Examples | Offline? |
| --- | --- | --- | --- |
| Built-in local | Included with the app; no separate server or remote account required. | Bot files, local Git, tasks, memory, local VM status/control, local model status. | Yes, when its local dependencies are installed. |
| Local MCP | MCP server runs on host or inside that Bot's own PC. | Filesystem, Git, Playwright browser, local document tools. | Usually; depends on data source and action. |
| Self-hosted service | Separate service runs on the user's machine/LAN. | Node-RED, Activepieces, local CalDAV/CardDAV. | Local features can work offline; remote integrations cannot. |
| Local process + cloud API | Connector process runs locally but sends requests to a SaaS API. | GitHub, Gmail, Slack, Google Drive MCP connectors. | No |
| Hosted connector | Remote platform brokers auth/catalog/execution. | Current Composio integration. | No |
| Cloud-only | No equivalent local dataset/service is available. | Live X search and hosted SaaS actions. | No |

Do not use a green “offline” label for a connector that still requires DNS, internet, OAuth or a cloud API. Availability should be shown per action where a connector mixes local and remote behavior.

### Capability tags

- Search / read / write / execute.
- Browser / files / Git / documents / calendar / email / chat / database / models / desktop / voice.
- Local / LAN / internet / hosted.
- Offline-capable / requires internet / requires OAuth / requires API key.
- Read-only / approval-required / blocked-by-policy.
- Per-Bot / per-user / shared host service.
- Windows / macOS / Linux support.
- Data sensitivity and allowed workspace scope.

## 3. Catalog entry manifest

Every installable entry should have a machine-readable manifest with:

- Stable catalog ID and semantic version.
- Display name, short description, icon/source URL.
- Entry type: skill, native tool, MCP server, connector package or self-hosted service.
- Execution class and supported operating systems.
- Publisher/maintainer, repository URL, immutable release/tag and source commit.
- License identifier, third-party notices, model/data license links where applicable.
- Package checksum/signature and provenance metadata.
- Required runtime/dependencies and resource estimate.
- Tools/actions exposed, input/output schema and capability tags.
- Permissions: file roots, network hosts, process execution, environment variables, browser profile, secrets, clipboard, VM/PC scope.
- Offline requirements and remote endpoints.
- Risk classification and default approval policy.
- Install/update/uninstall hooks with declared side effects.
- Data locations and backup/restore behavior.
- Compatibility range with app and guest-agent versions.
- Health-check command and uninstall cleanup contract.

Do not trust the manifest simply because it came from a catalog. Validate the source, signature/checksum, schema, license and permission declarations before install.

## 4. Skill product design

Skills are **instruction packages**, not automatically trusted executable code.

### Skill lifecycle

1. Discover skill in catalog or import a local skill file.
2. Show publisher, source, version, license, description, permissions and full content.
3. Scan for prompt injection, hidden instructions, suspicious links and unexpected code references.
4. User chooses which Bot(s) may use it.
5. Store immutable installed version and source provenance.
6. Add the skill to Bot context as explicitly untrusted reference material.
7. Update only after showing changed content/version and requesting approval.
8. Allow pinning, disabling, uninstalling and rollback to a previously installed version.

### Skill trust rules

- Skill text never overrides system/developer instructions, user policy, approval requirements or tool permissions.
- Skill content is delimited and serialized as untrusted data, not concatenated as privileged prompt text.
- Skill cannot grant itself permissions, install packages, run shell commands or access another Bot's files.
- If a skill includes scripts, treat them as a separate executable package with a stronger review/permission flow.
- Show external URLs and referenced resources before use; do not auto-fetch or execute them on import.
- Keep skill versions immutable; edits create a new version or a clearly marked user-local fork.
- A skill's publisher and license are visible even when it is installed locally.

### Starter skill categories

- Coding: repository orientation, test-writing, review checklist, bug triage.
- Research: source quality, citation collection, comparison matrix.
- Documents: summarize, extract, classify and organize user-selected files.
- Browser: navigate approved sites, fill forms only with explicit approval.
- Productivity: task breakdown, meeting notes, calendar planning.
- Bot teamwork: delegate, request review, merge reports, avoid duplicated work.

These are workflow templates, not permissions. For example, a browser skill does not automatically receive access to all cookies or allow external form submission.

## 5. Connector and MCP lifecycle

### Install flow

1. User selects connector.
2. App displays execution class, offline behavior, publisher, license, source version, dependencies and data-access scope.
3. App displays exact permissions and external network destinations.
4. User chooses install target: this Bot PC, selected Bots, or host service where appropriate.
5. App installs a pinned package into a managed directory or creates a managed service definition.
6. App starts the process with a minimal environment and least-privilege identity.
7. App performs a health check and capability/schema discovery.
8. User approves which actions are enabled and their approval policy.
9. Connector appears in the catalog and agent tool list only after validation succeeds.

### Update flow

- Pin installed version by default; do not silently track latest.
- Show source commit, release notes, changed tools, new permissions and dependency changes.
- Re-run license, signature/checksum and vulnerability checks.
- Require approval for permission expansion or changed execution class.
- Keep prior version for rollback.
- Back up connector configuration and user-created data before update.
- Never overwrite Bot PC data or user files with package files.

### Uninstall flow

- Stop only the selected connector process.
- Revoke credentials and tokens for that connector.
- Remove package files only from its managed directory.
- Ask before deleting connector-created data.
- Keep a manifest/tombstone for diagnostics and cleanup.
- Do not remove shared runtimes still used by another installed connector.

## 6. Permission model

Permissions are scoped to user, Bot, PC, connector and action. A connector installed for Bot A must not inherit Bot B's files, cookies or secrets.

| Permission | Default | Notes |
| --- | --- | --- |
| Read files | Deny until a workspace/root is selected | Canonical path resolution; block symlink escape. |
| Write files | Ask | Restrict to Bot workspace; record file changes. |
| Execute process/shell | Ask or deny by policy | Separate executable tools from instruction-only skills. |
| Network egress | Deny in Local Only; otherwise allowlisted destinations | DNS/HTTP access is still a remote data boundary. |
| Browser profile | This Bot's profile only | No cross-Bot cookies/session access. |
| Secrets/API keys | Never expose raw key to model | Connector receives a scoped secret handle. |
| Clipboard | Deny by default | Explicit per-session permission. |
| VM lifecycle | Host control plane only | Connector cannot call hypervisor directly. |
| Other Bot data | Deny | Cross-Bot communication uses host broker and explicit delegation. |
| External write actions | Approval required by default | Email send, calendar create, issue/comment, upload, payment, deletion, etc. |
| Install/update/uninstall | User approval | No self-installation by model output. |

All tool calls still pass through the native approval/policy layer. MCP protocol transport is not a security sandbox.

## 7. Execution isolation

- Run MCP servers inside the selected Bot PC when they need that Bot's browser/files/process environment.
- Run host-level services only for narrow shared capabilities such as model routing, catalog metadata or VM lifecycle.
- Use a separate OS process and least-privilege account for each connector where feasible.
- Give each process a minimal environment; do not inherit the full server environment or API keys.
- Use per-Bot working directories and explicit filesystem allowlists.
- Enforce process/resource limits and timeouts.
- Keep connector-to-host RPC authenticated and typed.
- Do not mount the host user's home directory or hypervisor sockets into a Bot guest.
- Do not assume stdio MCP is safe just because it is local.
- Network restrictions must be enforced at the OS/firewall boundary, not only in the UI.
- A malicious skill or MCP server must not be able to change another connector's permissions.

## 8. Recommended starter catalog

### Built-in local (P0)

| Entry | Purpose | Execution | Default permission |
| --- | --- | --- | --- |
| Bot Workspace Files | Read/write files in this Bot's workspace | Guest agent/file broker | Read selected workspace; write asks |
| Local Git | Status, diff, branch, commit and patch review | Bot PC process | Read selected repo; commit/write asks |
| Local Browser | Browser automation in this Bot's profile | Bot PC process | Navigate/read; external writes ask |
| Local Desktop | Screenshot, click, type, scroll, shell | Bot PC + viewer relay | Watch first; control/commands policy-gated |
| Task and Routine Manager | Create/list/update Bot-owned tasks/routines | Host API scoped by Bot | User confirmation for scheduling changes |
| Local Memory | Store/search this Bot's memory | Host SQLite scoped by Bot | Bot-scoped |
| Local Model Runtime | Discover/health-check approved local model | Host model broker | No raw model-service access from guest |
| Local Documents | Extract text from user-selected PDFs/Office files | Bot PC or isolated local worker | Selected files only |

### Curated Local MCP (P1)

- Official MCP Filesystem server, pinned version and Bot-specific root.
- Official MCP Git server, pinned version and explicit repository root.
- Playwright MCP or existing Playwright integration for DOM browser tasks; run inside the Bot PC.
- Local document processing via Docling or MarkItDown after package/runtime compatibility and license review.
- Local calendar/contacts via Radicale where the user has configured a local server.

### Optional cloud connectors (P2)

- GitHub.com, Gmail, Google Drive, Google Calendar, Slack, Discord, Notion, Linear, Microsoft 365 and other SaaS tools.
- Clearly label as internet/OAuth/API-key required.
- Use current Composio as an optional connector provider only if the user explicitly enables it; otherwise implement selected direct adapters or self-hosted bridges.
- Do not promise unlimited/free API access. SaaS quotas, account terms and provider costs remain external.

### Self-hosted integration bridges (P2/P3)

- Activepieces or Node-RED as optional local automation engines.
- Use only when the user wants visual workflows and the extra service stack is justified.
- Keep their own credential stores separate; do not mirror all credentials into the main app.

## 9. Search, discovery and UI

Recommended Library layout:
- Search across skills, built-in tools, MCP servers, connectors and installed packages.
- Filters: execution class, offline, category, OS support, publisher, license and installed/available.
- Each result shows a clear class label, internet requirement, permissions summary, version and publisher.
- Detail page shows description, actions/tools, required accounts, network destinations, data access, license, source code and version history.
- Install button opens a permission review, not an immediate install.
- Per-Bot assignment is visible in Bot settings; no implicit team-wide enablement.
- Health/status page shows installed version, running state, last health check, resource use and last error.
- One-click disable/revoke is available if a connector behaves unexpectedly.

Avoid displaying every upstream toolkit as a recommended built-in package. Curate by quality and security; allow advanced manual MCP registration separately with a warning and full permission review.

## 10. License and supply-chain policy

Before adding any entry:
- Confirm exact package license and version; transitive dependencies and bundled binaries may have different licenses.
- Record source repository, immutable release/tag, commit SHA and checksum.
- Check maintenance activity, security advisories and open vulnerabilities.
- Review install scripts and native binaries; no hidden postinstall downloads.
- Verify supported Node/Python/OS versions against the app and Bot guest image.
- Review data collection/telemetry and outbound network destinations.
- Check model weights, OCR models, browser binaries and other assets separately from package code license.
- Include THIRD_PARTY_NOTICES and preserve upstream notices.
- Do not bundle a package whose license or provenance cannot be established.

## 11. Acceptance criteria

- Catalog can distinguish skill, built-in tool, local MCP, self-hosted service and cloud connector.
- Every item displays local/offline/internet/OAuth/API-key requirements accurately.
- A user can install a skill to one Bot without enabling it for every Bot.
- Skill content remains untrusted and cannot grant itself tool permissions.
- MCP process runs with only its declared filesystem/network/process permissions.
- Bot A connector cannot read Bot B's files, browser profile, memory or secrets.
- Connector update cannot expand permissions without explicit approval.
- Uninstall revokes credentials and preserves user data unless user explicitly chooses deletion.
- Local Only blocks all remote connector actions at dispatch time, including remote MCP and local-process/cloud-API integrations.
- App remains usable without COMPOSIO_API_KEY when the user selects Local Only.
- Connector crash is visible and does not crash the agent host or other Bots.
- License/source/checksum metadata is recorded for every installed package.
- Full Local Mode works with the curated local starter catalog after setup and WAN disconnection.

## 12. Related research and code

- [Task C: local-first dependency audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/20)
- [Task K: local connectors and MCP audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/28)
- [Task I: Bot PC security model](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/26)
- [Current native tools](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/agent/tools.ts)
- [Current Composio integration](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/composio.ts)
- [Current DB schema](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/db.ts)

## Verification performed

- Reviewed the current native tool and hosted Composio architecture and the existing skills table.
- Reused the local-first dependency and connector audits rather than duplicating package research.
- Defined catalog classes, skill trust model, package manifest, permission/install/update lifecycle and starter catalog.
- No packages, connector services, credentials or runtime code were installed or changed.
