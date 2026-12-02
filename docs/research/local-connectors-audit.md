# Local connectors, MCP servers, and integration alternatives audit

**Status:** Research/design proposal (Task K, P0)  
**Research checked:** 2026-12-02  
**Repository baseline reviewed:** main  
**Scope:** Research only. No connector packages, credentials, OAuth grants, services, or runtime code were added or changed.

## Executive recommendation

There is no single safe, fully local library that replaces every connector catalog. The right design is a **curated connector system** with three execution classes:

1. **Built-in local adapters** for core app capabilities: Bot files, local Git, browser, SQLite, tasks, memory, model runtime, VM control, and local document processing.
2. **Local MCP / self-hosted integrations** for optional capabilities that can run on the host or inside each Bot PC, with explicit file/network permissions.
3. **Optional cloud connectors** for SaaS services such as Gmail, Google Drive, Slack, GitHub.com, Notion, Microsoft 365, X and similar services. These require internet and usually OAuth/API credentials; they are never part of offline Local Only.

Keep Composio as an optional cloud connector provider only if the owner wants it. The current Composio integration is hosted: it uses a remote catalog/session/OAuth/tool-execution service and therefore does not satisfy Full Local Mode.

**Recommended order:** native local adapters first, then a small curated MCP catalog, then optional self-hosted Activepieces/Node-RED integration bridges, and only then optional cloud OAuth connectors. Do not import every available MCP server or connector without license, maintenance, permission and security review.

## 1. Current repository baseline

- `server/src/composio.ts` creates hosted Composio sessions, retrieves the connected-app tool catalog, manages connected accounts and executes tools remotely.
- `server/src/env.ts` currently requires `COMPOSIO_API_KEY`; this is a startup dependency even when the user wants local-only operation.
- `server/src/agent/tools.ts` exposes Composio meta-tools and routes execution through the hosted integration.
- `server/src/agent/loop.ts` sends provider tool schemas to xAI and then dispatches the selected tool to the host-side implementation.
- Local files, browser, shell and desktop tools currently execute against the shared Orgo guest rather than each Bot's independent local PC.
- The project already uses noVNC and Playwright, but it does not yet contain a complete local MCP server manager or curated connector registry.

**Gap:** the current UI may present integrations as app tools, but their execution is hosted. Full Local Mode must not require Composio or another remote connector platform.

## 2. Execution and availability classes

| Class | What it means | Examples | Offline? |
| --- | --- | --- | --- |
| Built-in local | App implements a narrow operation locally, without a separate server or external account. | Bot workspace files, local Git status/diff, SQLite, tasks, memory, local model status, local VM lifecycle. | Yes |
| Local MCP | A server process runs on the host or inside the Bot's own PC. | Filesystem, Git, Playwright browser, local database, local memory/time. | Usually yes; depends on the server's own data sources. |
| Self-hosted local service | A separately managed local server exposes an API or flow engine. | Activepieces, Node-RED, Radicale, Syncthing, self-hosted Nextcloud. | Yes for local features; individual integrations may need internet. |
| Local process, cloud API | Connector process runs locally but calls a hosted SaaS API. | GitHub MCP, Gmail/Google Drive/Slack connectors, remote MCP client. | No |
| Hosted connector platform | A remote service brokers OAuth, tool catalog and execution. | Current Composio integration; hosted MCP endpoint. | No |
| Cloud-only feature | The service has no equivalent local dataset/service. | X live search, cloud email/social actions, hosted computer provider. | No |

**Important:** “local MCP” means the MCP server process is local. It does not mean the connector is offline. A local GitHub MCP process still calls GitHub.com; a local Gmail connector still calls Google's APIs.

## 3. Candidate projects and services

### A. Official MCP ecosystem

#### Official MCP TypeScript SDK v2

- Project: [modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk)
- License: repository notes Apache-2.0 for new contributions with existing code under MIT; inspect the exact package/version and included notices before distribution.
- Runtime: Node.js, Bun and Deno; stdio and Streamable HTTP transports; optional Hono middleware.
- Fit: good protocol plumbing for a Node/Hono app; it is not a connector catalog or a sandbox.

Recommendation: use the SDK as the protocol layer, but own the registry, install flow, permissions, process supervision, and security boundary.

#### Official maintained MCP servers

The current [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) repository lists maintained reference servers such as Filesystem, Git, Memory, Sequential Thinking and Time. Servers are versioned and maintained separately.

- **Filesystem server**: [source/docs](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem), MIT license for the server, configurable allowed directories, read-only mode and symlink/path confinement. Current package declares Node.js 24 or later. This is a runtime-version mismatch with the project's documented Node 22+ baseline; do not install it directly into the main server until that is resolved. It can instead run as a separate Bot-PC process with a pinned runtime.
- **Git server**: [source/docs](https://github.com/modelcontextprotocol/servers/tree/main/src/git), MIT license, Python MCP SDK 2.x, local repository read/search/write operations. It is marked early development. Always pass an explicit repository boundary; without it, the server can reach any repository available to its process. Its confinement is the enclosing Git repository root, not just a selected subdirectory.
- **Memory / Time**: [current server list](https://github.com/modelcontextprotocol/servers) contains local memory/time examples. The project already has local SQLite memory and routines, so avoid adding duplicate state systems without a demonstrated gap.

Do not use the old [servers-archived](https://github.com/modelcontextprotocol/servers-archived) repository for new integrations. It was archived May 29, 2025, is read-only, and explicitly says it receives no security updates.

#### Microsoft Playwright MCP

- Project: [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp)
- License: Apache-2.0.
- Runtime: Node.js 20+; uses Playwright and browser binaries.
- Execution: local stdio server by default; can use a persistent browser profile.
- Fit: local browser automation with accessibility-tree snapshots and structured browser tools. It is useful when the agent benefits from persistent browser state and MCP interoperability.
- Caveat: a persistent browser profile can only be used by one browser instance at a time. Each Bot must have its own profile and server process inside its own PC. Public websites still require internet.
- Alternative: call the existing Playwright library directly from a scoped browser tool. For coding-heavy flows, Playwright CLI plus skills can be more token-efficient than loading large MCP schemas.

Recommendation: reuse Playwright and optionally offer Playwright MCP as a curated browser connector. Never use one shared browser profile for all Bots.

#### GitHub official MCP server

- Project: [github/github-mcp-server](https://github.com/github/github-mcp-server)
- License: MIT.
- Runtime: local Go binary or Docker; can also use GitHub's hosted remote endpoint.
- Auth: local mode can use OAuth or a GitHub Personal Access Token; remote mode uses OAuth/PAT according to host support.
- Capabilities: repository content, issues, pull requests, Actions and other GitHub toolsets.
- Execution: local process, but it calls GitHub's hosted API. It is **not offline**.
- Security: supports read-only mode and toolset allowlists; enable only the tool groups required for the current task.

Recommendation: include as an optional cloud connector with a narrow toolset and explicit repository scope. For offline local repositories, use local Git operations instead; do not send local file content to GitHub unless the user explicitly asks to publish or sync it.

### B. Self-hosted connector / automation platforms

#### Activepieces Community Edition

- Project: [activepieces/activepieces](https://github.com/activepieces/activepieces)
- Core license: MIT. Enterprise edition features under the commercial license.
- Catalog: the project lists hundreds of integration “pieces” (778 listed on its integrations page when checked).
- Execution: can be self-hosted; pieces are versioned packages. Many pieces call external SaaS APIs and require OAuth/API credentials.
- Fit: a broad optional integration/automation service that can run locally and expose local APIs/flows.
- Caveats: it is a substantial separate service with its own database, credentials, worker processes, updates and security surface. MIT core does not mean every feature is MIT or every connector is offline.
- Sources: [license](https://www.activepieces.com/docs/about/license), [pieces catalog](https://www.activepieces.com/pieces).

Recommendation: evaluate as an optional self-hosted connector bridge if the project needs hundreds of SaaS integrations. Do not make it a required dependency for core chat, local PCs, memory or local tools. Verify which features/pieces are Community vs commercial before packaging.

#### Node-RED

- Project: [node-red/node-red](https://github.com/node-red/node-red)
- Core license: Apache-2.0.
- Runtime: local Node.js service; Windows installation documented.
- Fit: local flow-based automation and LAN/device integration; useful for user-authored workflows and local services.
- Caveats: third-party nodes have their own licenses and maintenance/security quality. A flow can still call remote APIs or execute local commands depending on installed nodes.
- Sources: [license](https://nodered.org/about/license/), [local installation](https://nodered.org/docs/getting-started/local).

Recommendation: optional advanced local automation bridge. Keep it isolated from Bot PCs unless a user explicitly shares a flow/service. Do not load arbitrary community nodes without a license/security review.

### C. Local calendar, contacts and file synchronization

#### Radicale

- Project: [Radicale](https://radicale.org/)
- License: GPLv3.
- Runtime: small Python CalDAV/CardDAV server; supports Windows and stores data on the filesystem.
- Fit: local calendars, to-do lists and contacts using standard CalDAV/CardDAV protocols; supports authentication and TLS.
- Caveats: server only, not a user-facing calendar client; GPLv3 obligations require review before bundling.
- Recommendation: optional local calendar/contacts backend for users who want a local server. Do not make it a mandatory dependency.

#### Syncthing

- Project: [syncthing/syncthing](https://github.com/syncthing/syncthing)
- License: MPL-2.0.
- Runtime: local peer-to-peer folder synchronization; can work over a LAN without a cloud account.
- Fit: optional user-controlled file replication or backup between trusted local devices.
- Caveats: it is not an AI connector, not a transactional shared filesystem, and concurrent edits/conflicts need handling. Synced folders can expose more files than intended if configured broadly.
- Recommendation: optional integration only. Do not use it as the primary Bot-to-Bot file broker or mount a shared synced folder into every Bot PC.

### D. Built-in local adapters — preferred for core features

These should be native host-broker capabilities rather than separate third-party MCP servers where possible:

| Connector | Local implementation | Permissions | Offline behavior |
| --- | --- | --- | --- |
| Bot workspace files | Host file broker scoped to one Bot PC/disk | Read/write only to that Bot's workspace; explicit shared-file grants | Fully offline |
| Local Git | Native Git CLI or scoped Git MCP process | One repository root per Bot; write actions subject to approval | Fully offline for local repo operations |
| Browser | Playwright library/MCP inside Bot PC | One persistent profile per Bot; site/network policy and action approvals | Local pages offline; public sites need internet |
| SQLite / local DB | Existing database layer or narrow read-only MCP adapter | Database allowlist, read-only by default | Fully offline |
| Local model | Ollama/llama.cpp adapter | Loopback/private endpoint; per-Bot request isolation | Fully offline after model download |
| VM lifecycle | Host hypervisor adapter | PC ID ownership checks; no guest control of hypervisor | Fully offline |
| Desktop viewer | Existing noVNC client + authenticated local relay | Watch/control scoped to one Bot PC | Fully offline |
| Memory / tasks | Existing SQLite-backed app APIs | Per-Bot/user authorization | Fully offline |
| Documents | MarkItDown/Docling worker from Task C | Explicit input file allowlist, sandboxed parser | Fully offline after assets installed |
| Local speech | sherpa-onnx/whisper.cpp from Task C | Local audio device and file permissions | Fully offline after model download |

### E. Hosted SaaS connectors

These remain optional cloud features even if a local MCP process or Activepieces piece executes the action:

| Service family | Typical authentication | Why it is not offline | Local alternative |
| --- | --- | --- | --- |
| Gmail / Google Drive / Docs / Calendar | OAuth/API scopes | Reads/writes Google's hosted account and APIs | Local files; Radicale for local calendar/contacts; explicit export/import |
| Microsoft 365 / Outlook / OneDrive / SharePoint | OAuth / Microsoft Graph | Hosted tenant and cloud APIs | Local files/LibreOffice; self-hosted file/calendar service where suitable |
| Slack / Discord / Teams | OAuth/bot token | Remote hosted workspaces and messaging | Local Bot-to-Bot broker; no equivalent offline access to remote workspace |
| GitHub.com / GitLab.com | OAuth/PAT/App | Remote repository, issue and PR APIs | Local Git for offline repositories; remote operations require internet |
| Notion / Airtable / Trello / Asana | OAuth/API token | Hosted SaaS database/project APIs | Local task board and SQLite; import/export |
| X / LinkedIn / YouTube | OAuth/API token and platform policy | Hosted social networks | Local drafts/archive only; publishing/search requires remote service |
| Search providers | API key or hosted search endpoint | Results come from remote web index | Local document search/cache; public web search requires internet |
| Payment/CRM/support apps | OAuth/API token | Remote business account and data | Local mock/test data only; no offline equivalent for live accounts |

Never claim that a local connector can operate a remote service without internet or the service owner's authorization. OAuth/API scope and provider terms must be visible.

## 4. Recommended built-in connector catalog design

Each catalog entry should contain:

- Stable connector ID, name, category and description.
- Canonical upstream repository/package and publisher.
- Exact version and integrity hash/signature where available.
- License for code, transitive dependencies, binaries, fonts, models and assets.
- Maintenance status, last release, security policy and known advisories.
- Execution location: host, Bot PC, LAN service, remote MCP or hosted connector platform.
- Offline class: offline after setup, local network, optional internet, cloud-only.
- Authentication type: none, local credentials, OS secret store, OAuth, API key, user session.
- Required scopes/permissions and a human-readable permission summary.
- Filesystem roots, network destinations, process access and resource limits.
- Read/write/delete/send/publish actions and approval requirements.
- Data retention, provider data use, region and external egress.
- Whether it requires a paid account, trial, or provider-specific entitlement.
- Install/update/uninstall behavior and data cleanup policy.
- Compatibility with the current MCP protocol/runtime and Windows support.

UI should show distinct labels for **Local**, **LAN**, **Cloud**, **Paid**, **Trial**, and **Offline**. A connector may be locally executed but cloud-dependent; show both facts.

### Installation controls

1. User explicitly selects a connector and sees its source, version, license and permissions.
2. Download package from the canonical publisher and verify checksum/signature.
3. Pin exact version; do not run an unpinned latest package automatically at every launch.
4. Show exact command/process that will run before first install.
5. Run local servers inside the relevant Bot PC or a dedicated restricted sandbox.
6. Do not pass the host environment, API keys, browser cookies or entire home directory.
7. Grant only the specific Bot workspace and required network destinations.
8. Re-approve when a connector changes its tools, schemas, requested scopes or permissions.
9. Provide disable, stop, update, revoke and uninstall controls.
10. Record logs with redaction and per-Bot ownership; no secret values.

## 5. Security findings and rules

### MCP stdio is not a sandbox

The official MCP security guidance states that a stdio server runs as a child process with the same OS privileges as its client. The protocol does not isolate those processes. Therefore:
- Do not launch third-party MCP servers directly inside the privileged host app process.
- Prefer a process inside the Bot's own PC or a separately sandboxed worker.
- Limit file roots, environment variables, network access and execution time.
- Treat tool descriptions and results as untrusted content.
- Never install a connector just because an LLM requested it.

### HTTP MCP servers

- Bind to loopback or a private host-only address by default.
- Do not set HOST=0.0.0.0 unless LAN access is explicitly configured and authenticated.
- Validate Host/Origin, authentication, session ownership and request size.
- Do not expose unauthenticated MCP endpoints to the public internet.
- Every remote MCP server is cloud-dependent even if the client runs locally.

### Archived projects

- Do not use archived Model Context Protocol reference servers for production. The archived repository explicitly states it receives no security updates.
- The current official servers repo versions servers independently; pin and review each one.
- Third-party MCP registry listings are discovery metadata, not security certification.

### Permission defaults

- Filesystem: read-only by default; grant only one Bot workspace; explicit write/delete grants.
- Git: read-only by default; branch/commit/push operations require approval; confine to one repository.
- Browser: one profile per Bot; no cross-Bot cookies; external sites treated as untrusted; consequential actions require approval.
- Email/calendar: read-only by default; send/delete/modify requires explicit user approval.
- Cloud connectors: OAuth scopes minimized; no broad account access by default.
- Local automation: no arbitrary host shell; commands run in Bot PC.
- Network: deny by default in Local Only; explicit destinations in other modes.

## 6. Product strategy for the user's built-in library/connector requirement

1. **Ship core local tools built in:** files, Git, browser, local DB, model runtime, VM control, viewer, tasks, memory, documents and diagnostics.
2. **Ship a curated MCP starter catalog:** Filesystem, Git, Playwright, local Memory/Time and carefully selected database adapters. Check Node/Python runtime compatibility before installing.
3. **Offer official GitHub MCP as optional cloud connector:** local server process, but GitHub API and token/OAuth are required for remote repository/issue/PR actions.
4. **Offer Activepieces or Node-RED as optional self-hosted automation bridges:** do not bundle both by default; each adds a separate service and maintenance surface.
5. **Offer local calendar/contact and file-sync services as optional integrations:** Radicale and Syncthing are useful but have distinct licenses and data-management implications.
6. **Keep Composio optional cloud-only:** do not make it required for Full Local Mode.
7. **Make hosted SaaS connectors individually opt-in:** show scopes, data egress, retention, and paid/free status.
8. **No bulk import of thousands of connectors:** start with a curated set, monitor vulnerabilities and maintenance, and let users install additional reviewed connectors.

## 7. Acceptance tests

- App starts and local files/Git/browser/DB tools work with no Composio key, OAuth account or internet connection.
- Local Only has zero outbound requests from MCP, connector and automation processes.
- Every local MCP server is assigned to a Bot PC or restricted sandbox; two Bots cannot read each other's workspaces.
- Filesystem server rejects paths outside its configured root and symlink escapes.
- Git server is confined to the selected repository; no arbitrary repository access when configuration is missing.
- Playwright profiles and cookies are independent per Bot; concurrent Bots do not share a browser profile.
- GitHub MCP is visibly marked cloud-dependent and cannot execute remote operations offline.
- Activepieces/Node-RED services are optional; missing services do not break core app startup.
- Every third-party node/piece/server has a pinned version and recorded license.
- No archived MCP reference server is installed by default.
- MCP server cannot read host secrets or inherited environment variables.
- HTTP MCP endpoints bind to loopback/host-only and reject unauthorized requests.
- Connector write/send/delete/publish actions pass through the approval system.
- Uninstalling a connector removes its process and configuration without deleting user files or Bot PC disks.
- Support bundles redact connector tokens, OAuth credentials, email contents and file data.

## 8. Sources checked on 2026-12-02

- [Official MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) — Node SDK, stdio/Streamable HTTP and Hono middleware.
- [Current official MCP servers](https://github.com/modelcontextprotocol/servers) — actively maintained reference servers.
- [Archived MCP servers notice](https://github.com/modelcontextprotocol/servers-archived) — archive date and no-security-updates warning.
- [Filesystem MCP server](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem) — allowed directories, read-only options, Node 24 requirement and MIT license.
- [Git MCP server](https://github.com/modelcontextprotocol/servers/tree/main/src/git) — repository confinement, Python SDK, early-development warning and MIT license.
- [MCP local server security](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/docs/2026-07-28/tutorials/security/local-server-security.mdx) — stdio same-privilege trust model.
- [Microsoft Playwright MCP](https://github.com/microsoft/playwright-mcp) — local browser automation and persistent profile behavior.
- [Playwright MCP package metadata](https://github.com/microsoft/playwright-mcp/blob/main/package.json) and [license](https://github.com/microsoft/playwright-mcp/blob/main/LICENSE) — Apache-2.0 and Node requirement.
- [GitHub official MCP server](https://github.com/github/github-mcp-server) and [MIT license](https://github.com/github/github-mcp-server/blob/main/LICENSE) — local binary, remote GitHub API, token/OAuth, toolsets and read-only mode.
- [Activepieces license](https://www.activepieces.com/docs/about/license) and [integration catalog](https://www.activepieces.com/pieces) — MIT Community Edition, commercial enterprise features, catalog size.
- [Node-RED license](https://nodered.org/about/license) and [local installation](https://nodered.org/docs/getting-started/local) — Apache-2.0 core, Windows/local runtime, third-party node licenses.
- [Radicale documentation](https://radicale.org/) — GPLv3 local CalDAV/CardDAV server.
- [Syncthing repository](https://github.com/syncthing/syncthing) and [MPL-2.0 license](https://github.com/syncthing/syncthing/blob/main/LICENSE) — local peer-to-peer file sync.

## Verification performed

- Inspected current Composio integration, environment requirements, agent tool dispatch and local app architecture.
- Reviewed current official MCP SDK/server documentation, active vs archived server status, Playwright MCP, GitHub MCP, Activepieces, Node-RED, Radicale and Syncthing.
- No connector package, OAuth grant, API key, service, runtime code or dependency was installed or changed.
- This is a research shortlist; each connector still needs a version-specific dependency, license, security and Windows compatibility review before inclusion.
