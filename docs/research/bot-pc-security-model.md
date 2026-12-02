# Bot PC isolation and security threat model

**Status:** Research/design proposal (Task I, P0)  
**Repository baseline reviewed:** main as of 2026-12-02  
**Scope:** Documentation only. No security controls were weakened, no runtime code changed, and no credentials or VM resources were accessed.

## Executive security position

A separate PC per Bot is a security boundary, not just a desktop feature. Each Bot must have its own VM/guest OS, persistent disk, processes, browser profile, installed tools, guest identity and lifecycle. A separate X11 screen, browser profile, container, or Unix user inside one shared VM is not sufficient isolation.

The current main branch provisions one Orgo computer per user and leases separate screens to that user's Bots. The shared guest filesystem, kernel, root environment and network are common. Per-Bot browser-profile directories and screen leases are useful organization, but they do not protect one Bot from another compromised Bot.

The target design is a host control plane plus independently isolated Bot PCs:
- The host owns identity, credentials, PC registry, policy, broker, quota ledger and viewer relay.
- Each Bot guest has a unique identity and persistent disk.
- Guest-to-guest traffic is denied by default.
- Bots communicate and share approved files through the host broker.
- Provider/API keys remain on the host and are never copied into Bot guests.
- No shared folders, clipboard, drag/drop, or host home-directory mounts by default.
- Internet egress is off by default in Local Only mode.
- All consequential actions remain subject to the existing approval policy.

## 1. Current security baseline and gaps

### Current implementation observations

- The current computer record is keyed by user ID; it stores one Orgo computer ID for that user.
- A separate screens table maps Bot IDs to screen IDs on the shared user computer.
- The current implementation has a four-screen maximum and reuses/evicts least-recently-used screen leases.
- Browser profiles are stored in Bot-named directories on the shared guest; the OS, kernel, root account, packages, network and disk are shared.
- Subagents are hidden child Bot records with their own context and screen lease, not independent VMs.
- Computer tools resolve a Bot ID to a screen on the shared user computer.
- The VNC relay authenticates the user/Bot route, retrieves the upstream VNC password on the server, performs the upstream handshake, and does not send that password to the browser. In watch mode, server-side filtering drops keyboard, pointer and clipboard input messages.
- Orgo API credentials are used server-side in bearer-authenticated requests.
- Composio is a hosted connector service; its tool execution and connected-account operations are outside the local VM boundary.
- Provider and hosted-service keys are currently configured in the server environment. They must not be copied into guests or model prompts.

### Security gap

The current system can separate Bot screens and browser profile directories for convenience, but a compromised process in the shared guest can potentially inspect other processes, files, profiles, root-owned resources, or shared network state. The target per-Bot PC architecture must establish a real hypervisor boundary and a separate persistent disk for each Bot.

## 2. Assets and security objectives

### Assets to protect

1. User conversations, memory, tasks, routines, files, and private settings.
2. Each Bot's persistent PC disk, browser profile, cookies, downloads, shell history and installed tools.
3. Other Bots' PCs, files, browser profiles, processes and guest identities.
4. Host API keys, provider credentials, session secrets, OAuth tokens and encryption keys.
5. Local model prompts, outputs, tool results, embeddings and cached data.
6. Provider quota/billing entitlements and user free-only policy.
7. Desktop viewer sessions, VNC/RDP credentials, clipboard and input events.
8. Host OS files, environment, credentials, process table, hypervisor management API and network configuration.
9. VM images, snapshots, backups, update packages and support bundles.
10. User trust: clear data sharing, deletion and cloud/local mode boundaries.

### Security objectives

- Bot A cannot read or modify Bot B's disk, files, profile, processes, memory or guest credentials.
- A Bot guest cannot read host files or host provider keys.
- A Bot guest cannot administer the host or hypervisor.
- A guest cannot impersonate another Bot PC.
- Guests cannot communicate directly with each other unless a future, explicit and narrowly scoped feature requires it.
- All cross-Bot communication and file sharing are mediated, authorized and auditable.
- No cloud call or data egress occurs in Local Only mode.
- Viewer access is scoped to one Bot PC and one authenticated user session.
- PC backup, restore, migration and deletion do not silently expose or destroy data.
- Compromised skills, websites, documents or MCP servers cannot change tool permissions or bypass approval.

## 3. Trust boundaries

| Boundary | Trust assumption | Required control |
| --- | --- | --- |
| User / host app | User controls settings and approves actions; other local processes may be untrusted. | OS account permissions, local session auth, CSRF/origin checks, secure secret store. |
| Host control plane / Bot guest | Guest is a separate trust domain, even when owned by the same user. | Unique per-PC identity, authenticated guest agent, narrow RPC, private network. |
| Bot PC A / Bot PC B | No trust by default. | Separate VM, kernel, disk, guest identity; deny guest-to-guest network. |
| Host / hypervisor | Hypervisor is privileged infrastructure. | Minimal elevated service, signed backend, patching, restricted management sockets. |
| Guest / public internet | Websites and downloads are untrusted. | Egress policy, browser isolation, content treated as untrusted, download restrictions. |
| Agent / tool output | Model-generated arguments and tool results are untrusted. | Schema validation, tool allowlists, approval gates, bounded outputs. |
| App / MCP server or skill | Third-party code can execute arbitrary code with its process privileges. | Run inside guest/sandbox, pin source/version, restrict files/network, explicit install consent. |
| App / provider API | Provider is external and may retain or process data. | Explicit provider policy, privacy/region checks, key isolation, free-only dispatch guard. |
| Backup / restore | Backup can contain all data for one Bot PC. | Encryption, access controls, integrity checks, explicit retention and restore validation. |
| Update source / installed app | Update package can execute code with app privileges. | Signed artifacts, verified hashes, staged update, rollback, no silent privileged install. |

### Threat actors considered

- A compromised or misbehaving Bot trying to access another Bot's resources.
- Malicious website content or prompt injection in browser results.
- Malicious or compromised MCP server, skill package, connector or downloaded tool.
- Malicious document or archive opened by a Bot.
- Remote attacker targeting an exposed local API, viewer, guest agent or management port.
- Untrusted process running under the same Windows user.
- Stolen device or local user account.
- Compromised provider account or leaked API key.
- Malicious/compromised update or guest image.

A fully compromised Windows host administrator or hypervisor remains outside the isolation guarantee: host-level compromise can generally access guest memory/disks. The product should state this boundary honestly.

## 4. Required per-Bot isolation model

### PC identity and storage

Each agent Bot receives:
- Unique immutable PC ID and Bot owner mapping.
- Unique VM UUID/backend resource ID.
- Unique persistent virtual disk.
- Unique guest OS machine identity.
- Unique guest-agent certificate/credential.
- Unique private network identity.
- Per-PC CPU, memory, disk and process limits.
- Per-PC viewer endpoint and lifecycle state.
- Per-PC backup/restore metadata.

The mapping must be stored durably in the host database. Never infer ownership from a guest IP, hostname, screen number, VM name or user-supplied Bot ID alone.

### Operating system boundary

- Use a full VM per Bot with a separate guest kernel and disk.
- Run Bot tools under a non-root/non-administrator guest account by default.
- Keep the guest OS patched and use a supported signed base image.
- Disable unnecessary services, shared devices and guest integrations.
- Avoid mounting host paths into the guest.
- Do not run the main app or host broker as administrator/root during normal operation.
- The guest agent must not expose a general host shell or hypervisor control interface.

### Files and browser profiles

- Each Bot's home/workspace, browser profile, downloads, cache and tool files live only on its own disk.
- Shared Library folders are explicit host-managed shares with per-file permissions, not a common guest mount.
- File transfer uses host-mediated copy APIs with generated destination paths and per-Bot ownership checks.
- Reject path traversal, symlink escapes, alternate data streams where applicable, device paths and writes outside the Bot workspace.
- Enforce file size, file count and disk quota limits.
- Do not expose another Bot's browser cookies, profile directory, downloads or local storage.
- No shared host home directory or cloud-synced personal folders are mounted by default.

### Processes and installed tools

- Processes, package installs, shell history and temporary files are scoped to the Bot guest.
- A package installed in Bot A must not become installed in Bot B.
- Guest agent operations are allowlisted and typed.
- Arbitrary shell execution, if enabled as an agent tool, runs inside that Bot's guest under the guest user and is still subject to user policy/approval.
- A guest process cannot ask the host broker to run arbitrary host commands.

## 5. Host and guest credential boundary

### Host-only secrets

The host secret store owns:
- Provider API keys.
- Orgo/optional cloud provider keys.
- Composio/OAuth tokens.
- Session signing secrets.
- VM backend credentials.
- Backup encryption keys.
- Guest enrollment/revocation authority.

Use the OS-protected credential store (Windows Credential Manager/DPAPI, macOS Keychain, Linux Secret Service) or an equivalently protected vault. SQLite stores opaque references and non-secret metadata only.

### Guest identity

- Issue a unique short-lived enrollment credential to each new PC.
- Enroll the guest agent over the private host-only network.
- After enrollment, use a per-PC certificate or equivalent strong identity credential.
- Bind every request to the immutable PC ID and Bot ID stored on the host.
- Include nonce/timestamp/replay protection for sensitive guest RPC.
- Rotate and revoke credentials when a PC is restored, migrated, deleted, or suspected compromised.
- Never accept a guest-provided Bot ID as proof of identity.
- Never share one guest certificate between multiple Bot PCs.

### Credential access rules

- Provider keys are never injected into Bot guests.
- The host router makes provider requests and returns only the response needed for the task.
- A Bot cannot enumerate other provider accounts, keys or quota scopes.
- MCP servers and skills do not inherit the host process environment or all application secrets.
- A tool that genuinely needs an external credential uses a narrow, scoped broker operation; it does not receive the raw master key.
- Keys are never placed in prompts, browser pages, screenshots, support bundles or diagnostic logs.

## 6. Network isolation and egress policy

### Default topology

- Host ↔ Bot PC: private host-only virtual network with authenticated guest-agent RPC.
- Bot PC ↔ Bot PC: blocked by default.
- Bot PC ↔ host API keys/secrets: no direct access.
- Bot PC ↔ public internet: blocked in Local Only; optional per-PC egress through an explicit host policy in other modes.
- Browser viewer ↔ host relay: authenticated, local loopback by default; LAN access requires explicit enablement and secure transport.

### Network controls

- Use unique private addresses/identities for each guest.
- Apply host firewall rules to allow only the guest-agent and viewer relay ports needed for each PC.
- Bind management APIs, QMP, VBoxManage control endpoints, VNC and RDP to host-local/private interfaces only.
- Never expose unauthenticated VNC/RDP/guest-agent ports to the LAN or public internet.
- Deny guest-to-guest routes by default.
- In Local Only, block outbound DNS/HTTP/WebSocket connections from the host and guests except explicitly required loopback/host-only traffic.
- In Local Network mode, allow only authorized LAN clients; internet egress remains disabled unless separately enabled.
- In Optional Cloud mode, label each remote destination and require policy approval.
- Do not silently enable bridged networking or open Windows Firewall ports.

## 7. Viewer, input and clipboard security

- Authenticate the user session and verify ownership of the selected Bot before opening a viewer.
- Resolve Bot ID to its owned PC ID on the host; never accept a client-supplied VM ID or VNC endpoint.
- The host relay retrieves the guest display credential server-side; never send VNC/RDP passwords to browser JavaScript.
- Use short-lived viewer session authorization and close the relay on logout, expiry, Bot ownership change or PC deletion.
- Default to watch-only. Control mode requires an explicit user action.
- Preserve server-side input filtering in watch mode; do not trust frontend controls alone.
- Disable clipboard, drag/drop and file transfer by default.
- If enabled, show the direction (host-to-guest or guest-to-host), source/destination Bot, and require explicit user action.
- Do not silently synchronize clipboard contents or browser downloads.
- LAN viewer sessions require secure transport, origin validation and authentication; local loopback is the default.

## 8. Tools, skills, MCP and prompt injection

- Treat browser pages, documents, screenshots, emails, tool output, model output, skill descriptions and MCP tool descriptions as untrusted data.
- Untrusted content cannot change system policy, grant tool permissions, access secrets or approve its own actions.
- Keep tool schemas validated and apply allowlists/approval policies on the host before executing a tool.
- Run third-party skills/MCP servers inside the relevant Bot PC or a dedicated sandbox with least-privilege file and network access.
- Pin exact package/repository/version and verify hashes/signatures where available.
- Show publisher, source, license, permissions and network access before install.
- Re-approval is required if a tool's schema or requested permissions change.
- Never mount the host's entire filesystem or expose environment variables to a skill/MCP server.
- Limit CPU, memory, process count, file size, output size and execution time for tool processes.
- A Bot cannot install a host service or hypervisor driver without a separate user-approved administrative operation.

## 9. Backup, snapshot, restore and deletion security

### Backup

- Back up each Bot PC independently.
- Encrypt backups at rest and protect encryption keys in the host secret store.
- Keep backup destination and retention user-controlled; local-only backups remain local.
- Include manifest, PC ID, disk ID, guest image version, checksum, creation time and encryption metadata.
- Exclude provider keys and host secrets from guest images by default.
- Do not assume a VM snapshot is a backup; keep independent backup copies and test restore.

### Restore and migration

- Restore into the same Bot PC identity or a new explicitly approved identity.
- Revoke the old guest credential before issuing a new one.
- Validate disk checksums and guest-agent identity before reconnecting the PC.
- Do not mount two copies of the same writable disk simultaneously.
- Do not copy Bot A's disk, browser profile or credentials into Bot B.
- If restoring a snapshot from before a credential revocation, force re-enrollment and rotate credentials.

### Deletion

When a Bot is deleted, the user must choose a clear policy:
- Keep its PC and disk for later reassignment to the same owner.
- Export a verified backup, then keep or delete the original.
- Permanently delete the VM and disk after confirmation.

Before deletion:
1. Stop the guest safely.
2. Revoke its guest-agent identity and viewer sessions.
3. Remove its network authorization.
4. Confirm backup/export status.
5. Delete only resources whose immutable ownership record matches the Bot.
6. Record deletion outcome and any orphaned backend resource.

Deleting a Bot must not silently delete its files or disk. Deleting a user requires enumerating every owned Bot PC and reporting partial cleanup failures.

## 10. Threat and mitigation matrix

| Threat | Potential impact | Required mitigation | Residual risk |
| --- | --- | --- | --- |
| Bot A reads Bot B files | Cross-Bot data disclosure | Separate VM/disk; broker file ACLs; no shared guest mounts; isolation tests | Hypervisor/host compromise |
| Guest reads host API keys | Account takeover/cost abuse | Keys stay in host secret store; narrow broker APIs; no key injection | Host process compromise |
| Forged guest identity | Access another PC's RPC/viewer | Per-PC certificate, host-side immutable mapping, revocation and replay protection | Enrollment authority compromise |
| Guest-to-guest lateral movement | Cross-PC compromise | Private network, firewall deny by default, host broker | Host/network policy bug |
| Malicious website prompt injection | Unauthorized tools/actions | Treat content as untrusted; tool policy independent of page content; approvals | Model may still misinterpret content |
| Malicious MCP server/skill | File theft, code execution, network abuse | Run in Bot guest/sandbox; least privilege; pinned package; network/file allowlist | Guest compromise; sandbox escape |
| Clipboard leakage | Secrets move between host/Bots | Clipboard disabled by default; explicit directional sharing | User can intentionally paste secrets |
| Viewer session hijack | Unauthorized screen/control | Authenticated owner-scoped relay, short-lived session, origin validation, watch/control split | Compromised host/browser session |
| Exposed VNC/RDP port | Remote desktop takeover | Bind private/loopback; no public exposure; relay auth | Firewall misconfiguration |
| Host filesystem shared into guest | Host data theft or modification | No shared folders by default; explicit broker copy | User-approved share may expose selected files |
| Malicious document/archive | Parser compromise or resource exhaustion | Restricted guest/worker, file size/time limits, no host mounts | Parser vulnerabilities |
| Malicious update/image | Host or guest code compromise | Signed packages, hash verification, trusted source, staged rollout and rollback | Upstream signing-key compromise |
| Backup theft | Disclosure of PC contents | Encryption, separate key, ACLs, manifest and restore validation | Key compromise |
| Stale VM snapshot restores old credentials | Replayed identity | Force re-enrollment after restore; revoke old certs | Host credential authority compromise |
| Bot deletion removes wrong disk | Data loss | Immutable ownership mapping, two-phase deletion, confirmation, backup/export option | Host DB corruption |
| Local host compromised | All guest data may be exposed | OS disk encryption, patching, standard-user app, host hardening | Host admin/kernel compromise is out of scope |

## 11. Security acceptance tests

### Isolation tests

- Create Bot A and Bot B; verify different VM UUIDs, guest machine IDs, disk IDs, guest certificates and private network identities.
- Write a unique file in Bot A's workspace; verify Bot B cannot read it through shell, browser, shared folder, MCP or file APIs.
- Create browser cookies/local storage/downloads in Bot A; verify Bot B cannot access them.
- Install a package in Bot A; verify it is not installed in Bot B.
- Inspect guest process lists and user accounts; verify they are independent.
- Verify Bot A cannot read host home directories, environment variables, OS credential store, app database, or provider keys.
- Verify guest-to-guest network connections fail by default.

### Authentication and viewer tests

- Attempt to connect to Bot A's viewer using Bot B's session or a forged Bot ID; reject it.
- Revoke a guest certificate; verify subsequent RPC and viewer connections fail.
- Replay an old guest-agent request; reject it.
- Verify watch mode drops keyboard, pointer and clipboard input server-side.
- Verify clipboard/file transfer is disabled unless explicitly enabled.
- Verify logout and session expiry close viewer sessions.

### Egress and connector tests

- In Local Only, attempt external DNS, HTTP, WebSocket, xAI, Orgo, Composio, OpenRouter and remote MCP access; verify requests are blocked before dispatch.
- Verify a local MCP server cannot read host files or another Bot's workspace.
- Verify a malicious tool description cannot modify approval policy or access credentials.
- Verify a webpage/document prompt injection cannot approve a tool call or alter free-only settings.
- Verify file transfer rejects path traversal, symlink escapes, oversized files and cross-Bot destinations.

### Lifecycle and recovery tests

- Restore a Bot PC from backup; verify the old credential is revoked and a new one enrolled.
- Delete Bot A; verify Bot B's VM, disk, network identity and viewer remain unchanged.
- Choose “keep disk” on Bot deletion; verify the disk remains inaccessible until explicitly reassigned.
- Simulate host crash during provisioning; verify no duplicate VM or shared disk is created.
- Verify a compromised/stopped guest can be isolated without stopping sibling PCs.
- Verify support bundle contains no keys, cookies, chat history, screenshots, VM disk contents or browser profiles.

## 12. Implementation priorities after owner approval

1. **PC identity registry:** immutable Bot-to-PC ownership, unique disk and guest identity.
2. **Host-only network:** private per-PC guest-agent path and guest-to-guest deny rules.
3. **Guest agent:** authenticated, revocable, typed RPC with strict resource limits.
4. **Secret boundary:** OS credential store; host-only provider keys; no secrets in guest environment.
5. **Viewer relay:** owner-scoped PC mapping, short-lived sessions, watch/control separation.
6. **File broker:** explicit cross-Bot shares, path validation, size limits and audit events.
7. **Skills/MCP sandbox:** guest-scoped processes, pinned sources, least privilege and explicit network permissions.
8. **Backup/delete lifecycle:** per-PC encryption, restore/re-enrollment, keep/export/delete policy.
9. **Adversarial tests:** cross-PC, host access, credential, network, prompt-injection, viewer and restore tests.

Do not implement broad host access or shared folders as a shortcut to make Bot tools easier.

## Source files inspected

- server/src/db.ts — user-scoped computer row, Bot-to-screen mapping, Bot records.
- server/src/computer.ts — shared Orgo computer, four-screen limit, Bot screen leasing, shared guest paths and lifecycle.
- server/src/orgo.ts — server-side bearer-authenticated Orgo requests and remote computer operations.
- server/src/vnc.ts — authenticated relay, server-side VNC password handling, upstream handshake and watch-mode input filtering.
- server/src/agent/tools.ts — computer tools, shell/browser operations, Bot messaging and Composio execution.
- server/src/agent/subagents.ts — hidden child Bots and screen-lease cleanup.
- server/src/composio.ts — hosted connected-account and tool execution.
- server/src/env.ts — current provider and service credentials.
- server/src/routes.ts — API ownership/authentication paths.
- docs/ARCHITECTURE.md — current trust and service boundaries.

## Verification performed

- Traced the current user-scoped computer, Bot screen lease, viewer relay, tool execution, subagent and credential paths.
- Identified current separation features and their limits; no shared-screen design is described as a true VM boundary.
- No security settings, firewall rules, credentials, runtime code, or tests were changed or executed.
