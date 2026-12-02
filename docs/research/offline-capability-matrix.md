# Offline and Full Local Mode capability matrix

**Status:** Research/design proposal (Task G, P0)  
**Repository baseline reviewed:** `main` as of 2026-12-02  
**Scope:** Documentation only. No network, model, VM, or application settings were changed.

## Executive definition

**Full Local Mode** means the application can run its core workspace, agent orchestration, every Bot's independent PC, local models, Bot-to-Bot coordination, files, memory, skills, local connectors, browser automation, and desktop viewer without a mandatory hosted service, paid API, cloud VM, remote account, or internet connection after setup.

The product should expose three distinct operating modes:

1. **Local Only / Offline:** all required computation and data remain on the user's PC. No external network requests. Local models and local Bot PCs only.
2. **Local Network (LAN):** app and Bot PCs remain on the user's machine/LAN; other authorized devices may connect over the private LAN. No cloud dependency. Internet egress remains disabled unless separately enabled.
3. **Optional Cloud:** the user explicitly enables a named hosted model, connector, web search provider, or remote computer service. Each is labeled cloud/paid/free/trial and governed by the free-only policy.

Do not label a feature “local” because its UI is in the desktop app. A local button backed by Orgo, Composio, xAI, a remote MCP server, or a hosted model is still a cloud dependency.

## 1. Classification legend

| Class | Meaning | Internet after setup? |
| --- | --- | --- |
| **Offline after setup** | Runs on the local host or a Bot's local PC using installed binaries and model/assets. | No |
| **Local network** | Uses loopback or the private host-only/LAN network between the app, guest PCs and authorized devices. | No |
| **Optional internet** | Can use public websites or download updates/assets, but is not required for core operation. | Yes, only when enabled/available |
| **Cloud-only** | Requires an external hosted API, service, account, or provider. | Yes |
| **Setup download** | Needs internet once to acquire installer, VM image, browser, model, voice asset, or connector package; then can run offline. | Setup only |

## 2. Current main vs target Full Local Mode

| Capability | Current main implementation | Current classification | Full Local Mode target |
| --- | --- | --- | --- |
| App UI and local API | React/Vite UI and Hono Node server can run on the user's machine. | Offline after dependencies/build are installed | Keep local-first; bind to loopback by default, LAN access opt-in. |
| Core database | SQLite stores users, Bots, conversations, tasks, routines, memory, settings and other state. | Offline after setup | Local SQLite; encrypted/protected data directory, backups and migrations. |
| Main chat model | xAI Responses API; `XAI_API_KEY` is currently required at startup. | Cloud-only | Ollama/llama.cpp or another local runtime; no xAI fallback in Local Only. |
| Reasoning/coding | Uses selected xAI model and per-Bot reasoning effort. | Cloud-only | Local models with capability-aware routing; optional free/paid providers outside Local Only. |
| Vision | Model/provider-dependent; screenshots/images are sent through the current xAI route. | Cloud-only | Local vision-capable model or clearly disabled capability; image files stay inside the relevant Bot PC. |
| Bot records and agent queues | SQLite Bot records and in-process per-Bot serial queues. | Offline after setup | Keep local host orchestration; make queues durable enough to recover after restart. |
| Per-Bot PC | One hosted Orgo computer per user, with up to four Bot screen leases. | Cloud-only; not independent PCs | One real local VM/PC and persistent disk per agent Bot. No shared VM sessions as substitute. |
| Computer tools / shell | Tools execute in the shared Orgo guest. | Cloud-only | Execute inside the selected Bot's own local guest; no host-wide shell access by default. |
| Browser automation | Chrome runs in the shared Orgo guest; provider-native web/X search is also used. | Cloud-only | Browser and persistent profile inside each Bot PC; Playwright/desktop control local. Public sites still need internet. |
| Desktop viewer | noVNC frontend relays to Orgo websockify/VNC. | Cloud-only | noVNC or equivalent over authenticated local host-only relay to each Bot PC. |
| Bot-to-Bot messages | Host-side `send_to_bot` and per-Bot queues. | Offline after setup in a single host process | Local persistent broker/DB; guests do not need direct network access to each other. |
| Files / Library | SQLite metadata and app routes; computer-created files are currently in the shared guest filesystem. | Mixed local DB + cloud guest | Local per-Bot files on its own disk plus an explicitly shared local Library. |
| Memory and compaction | Memory/history in SQLite; compaction/summarization calls xAI. | Mixed local storage + cloud model | Local storage and local summarizer; no cloud call in Local Only. |
| Skills | Bot skill records and prompt/tool integration are app-side; external skill downloads/catalog may require internet. | Mixed | Bundle core skills locally; install optional skills from verified local packages; run with least privilege inside Bot PC. |
| Composio connectors | Hosted Composio API, OAuth, app catalog, tool execution and triggers; `COMPOSIO_API_KEY` currently required. | Cloud-only | Local MCP and native local adapters. Hosted OAuth/app connectors remain optional cloud features, not part of core Local Mode. |
| MCP servers | No complete built-in local MCP runtime/catalog in current main. | Not available as complete local feature | Local stdio/HTTP MCP servers inside each Bot PC or sandbox; explicit permissions and pinned packages. |
| Voice input/output | xAI realtime, speech-to-text and text-to-speech. | Cloud-only | Local STT/TTS models and audio device access; remote voice is optional. |
| Web search / X search | xAI-native search tools. | Cloud-only | Offline: search local files/cache only. With internet: browser-based public web search is optional and clearly marked. X search may remain a cloud-only connector. |
| Scheduled routines | Local scheduler/background process, but actions call the model and tools. | Mixed local scheduler + cloud model/tools | Scheduler runs offline; tasks use local model/tools. External actions require network/account consent. |
| Diagnostics / logs | Local process logs and health endpoint; no complete local support-bundle workflow. | Offline after setup (basic) | Full local diagnostics and redacted support bundle, never auto-uploaded. |
| Updates | Repo/build/download flow; complete safe offline update path not established. | Setup download / internet | Signed update package can be downloaded online or installed manually offline; no data loss. |
| API pooling | No multi-provider router in current main. | Not available | Optional Internet-only feature outside Local Only; strict free-only policy, no paid fallback. |
| Authentication | Local session/database support with optional external sign-in flows. | Mixed | Local account/session must work without email/OAuth service. LAN access requires explicit authenticated setup. |
| Cross-device collaboration | Local server can expose APIs, but remote access/security depends on deployment. | Local network or cloud | LAN-only collaboration supported; internet remote access remains optional and separately secured. |
| Telemetry / analytics | Must be verified for every dependency and future SDK. | Unknown until audited | No telemetry or diagnostics upload in Local Only; explicit opt-in outside it. |

## 3. Detailed capability matrix

### A. Core workspace and agent runtime

| Feature | Offline after setup | Local network | Optional internet | Cloud-only dependency allowed? |
| --- | --- | --- | --- | --- |
| Open app and chat UI | Yes | Yes | Not required | No |
| Local sign-in/session | Yes | Yes, with secure LAN auth | Not required | No |
| SQLite conversations/tasks/settings | Yes | Shared through host API | Not required | No |
| Agent orchestration and per-Bot queues | Yes | Host broker can serve LAN clients | Not required | No |
| Multi-Bot teamwork | Yes | Yes | Not required | No |
| Persistent Bot memory | Yes | Yes | Not required | No |
| Local compaction/summarization | Yes, if local model installed | Yes | Not required | No |
| Task board and routines | Yes | Yes | External actions may need internet | No for scheduling/core state |
| Diagnostics and logs | Yes | Yes | Support sharing is optional | No |

### B. Each Bot's PC

| Feature | Offline after setup | Local network | Setup download / external dependency |
| --- | --- | --- | --- |
| Independent VM/guest OS per Bot | Yes | Host-only management network | Hypervisor + guest image |
| Independent persistent disk | Yes | Host-managed disk metadata | Disk capacity |
| Independent processes/packages | Yes | Guest agent RPC | Guest OS/package image |
| Per-Bot browser profile/cookies | Yes | Viewer/browser control through host | Browser binaries |
| Per-Bot desktop/viewer | Yes | Authenticated local stream relay | Guest desktop/VNC or streaming server |
| Per-Bot shell and files | Yes | Authenticated guest agent | Local guest tools |
| Per-Bot backups/restore | Yes | Local backup store | Additional disk space |
| Per-Bot health/heartbeat | Yes | Host-only guest-agent connection | No remote service required |

A PC per Bot is a hard invariant. Separate screens, browser profiles, containers, or Unix users inside one shared VM do not satisfy it.

### C. Models and AI capabilities

| Feature | Offline after setup | Local network | Optional internet | Strict Local Only behavior |
| --- | --- | --- | --- | --- |
| Text chat | Yes, local model loaded | Yes | Free/paid API optional outside Local Only | Local model only |
| Coding/reasoning | Yes, if suitable model installed | Yes | Provider pool optional | Local model only |
| Vision | Yes, if vision model installed | Yes | Cloud vision optional | Local vision model or report unavailable |
| Audio transcription | Yes, local STT model | Yes | Remote STT optional | Local STT only |
| Text-to-speech | Yes, local TTS/voice model | Yes | Remote TTS optional | Local TTS only |
| Embeddings/reranking | Yes, local model | Yes | Hosted APIs optional | Local embedding/reranker only |
| Web search | Cached/local docs only | Local LAN sources | Public web search optional | No remote search calls |
| X search | No, unless a local archive exists | No general guarantee | Cloud provider only | Disabled |
| API pool | No | No | Requires provider internet access/keys | Disabled |
| Provider failover | Local runtimes only | Local services | Cloud providers outside Local Only | Never leave device |

### D. Tools, connectors and content

| Feature | Offline after setup | Local network | Optional internet | Cloud-only cases |
| --- | --- | --- | --- | --- |
| Shell/computer tools | Inside each Bot PC | Host-mediated | Internet egress per policy | Hosted computer provider is cloud-only |
| Browser navigation | Local pages/files | LAN websites | Public websites require internet | Hosted browser service is cloud-only |
| Built-in skills | Bundle locally | Shared local catalog | Download/update skills when online | Hosted skill catalog only if explicitly enabled |
| Local MCP | Yes | Private local endpoint | Optional internet for a server's own APIs | Remote MCP server is cloud-only |
| Local file/document parsing | Yes | Local Library | Download parser/model assets once | Hosted document API is cloud-only |
| Local app integrations | Yes when local API exists | LAN service | Internet may be needed for some apps | Hosted OAuth/connectors remain cloud-only |
| Email/calendar/social connectors | Usually not fully offline | Local bridge if available | Internet + account required | Many hosted integrations are cloud-only |
| File sharing between Bots | Host-mediated local copy/share | LAN | Not required | No |

### E. Operations and maintenance

| Feature | Offline after setup | Local network | Optional internet | Notes |
| --- | --- | --- | --- | --- |
| Start/stop local PCs | Yes | Host-only control | Not required | Per-PC lifecycle and safe persistence |
| Backup/restore | Yes | Local backup target/NAS | Optional remote backup | User chooses destination; no silent upload |
| Diagnostics | Yes | Yes | Online provider tests only when user asks | Redacted, local-first |
| Update application | Manual signed package | LAN package share | Online updater | Preserve chats, keys, Bot disks and models |
| Download model/VM image | No initial download unless bundled | LAN mirror possible | Internet during setup | Verify hashes/licenses; no mandatory vendor account |
| Provider key setup | No cloud calls in Local Only | LAN key store optional | Internet and account terms apply | Keys stored locally; not passed to Bots |
| Remote support | No | LAN support bundle | Explicit online sharing | Never automatic |

## 4. Setup requirements vs ongoing requirements

“Offline after setup” must not hide large first-run downloads.

### One-time setup assets

- Application installer and dependencies.
- Chosen hypervisor installer and required drivers.
- Base guest OS image for each Bot PC.
- Browser binaries and guest desktop/streaming components.
- Local model weights for each installed model.
- Local speech models/voices.
- Built-in skills and optional local MCP server packages.
- Document/OCR model assets if enabled.
- Signed update metadata and checksums.

The installer should show estimated download size and disk usage before downloading. It should support an offline bundle or local mirror where licensing permits. Every model, guest image, package, and skill must have a source, version, checksum/signature, license, and update path.

### Ongoing local requirements

- The app host remains powered on while Bots run.
- CPU, RAM, GPU/VRAM, disk and electricity are supplied by the user's hardware.
- Each Bot PC needs its own persistent disk and allocated resources; concurrency is limited by host capacity.
- Local models may be slower or less capable than cloud models, depending on hardware.
- No subscription or paid API is required for the Local Only core once the software/assets are installed.
- A local hypervisor or guest agent may require administrator approval during installation; never bypass Windows security controls.

## 5. No-silent-egress contract

Local Only must enforce network behavior, not just hide cloud settings in the UI.

- Default server bind is loopback. LAN exposure is a separate user-controlled setting.
- All remote HTTP clients are registered with an explicit service class and policy gate.
- Local Only blocks external DNS/HTTP/WebSocket requests from model, voice, search, connector, computer, update, telemetry and diagnostics clients.
- Local host-to-guest traffic is limited to the private host-only virtual network.
- Local guest-to-guest traffic is denied by default; Bot messages and approved file sharing pass through the host broker.
- The app does not silently fall back from a local model to xAI, Gemini, Groq, OpenRouter, or any other cloud provider.
- If a required local model or guest PC is unavailable, show the exact missing component and offer local recovery steps.
- Online updates, model downloads, provider tests and public web browsing are separate, explicit actions.
- No automatic support-bundle upload, crash-report upload, usage analytics, or telemetry in Local Only.
- Provider keys may remain stored locally but are inaccessible to Local Only dispatch.
- Cloud connector buttons must be marked cloud-only and disabled in Local Only unless a fully local alternative is installed.

## 6. Capability modes in the UI

### Local Only / Offline

- <badge color="success">No remote calls</badge>
- Local model and local Bot PCs only.
- Local files, memory, skills, schedules, viewer and Bot-to-Bot messages.
- Public web search, remote APIs, hosted connectors, cloud VMs and cloud voice disabled.
- Show “offline” for unavailable external capabilities, not an app error.

### Local Network

- All Local Only capabilities.
- Optional access to the app from other devices on the same LAN.
- Local guest/host RPC, viewer streams and file sharing over authenticated private networking.
- Public internet remains blocked unless the user separately enables it.
- No cloud account required.

### Optional Cloud

- Individual cloud model/provider/connector/search/voice services can be enabled.
- Each provider shows local/cloud, recurring free/trial/paid, data retention, region, and current quota status.
- Strict free-only mode can still be enabled while cloud is available.
- No paid route without explicit opt-in; no hidden fallback.

## 7. Offline acceptance test

Run on a clean Windows installation after all required assets have been downloaded and verified.

1. Install the app, local hypervisor, guest image, local model, browser, and optional local voice assets.
2. Create at least two Bots and provision two independent local PCs with distinct VM IDs, guest identities, and persistent disks.
3. Disconnect the WAN physically or block all non-loopback/non-host-only egress at the OS/network boundary.
4. Start the app and sign in locally without email/OAuth or provider credentials.
5. Send messages to a local model; verify chat, streaming, reasoning, and compaction work without any cloud provider.
6. Run a computer/shell task in Bot A's PC; verify Bot B cannot read Bot A's files or browser profile.
7. Open both Bot desktop viewers; verify each shows its own PC and reconnect does not cross routes.
8. Send a Bot-to-Bot message and a host-mediated file share; verify both complete without direct guest-to-guest networking.
9. Read/write local Library files, memories, tasks and routines; restart the app and confirm persistence.
10. Run a scheduled task using a local model and local tools.
11. Use local STT/TTS if installed; if absent, show “not installed” rather than contacting xAI.
12. Run local MCP tools and document extraction; verify restricted file access and no remote server requirement.
13. Attempt to invoke xAI, Orgo, Composio, OpenRouter, hosted search, hosted voice, remote MCP, online update, and telemetry; verify every request is blocked before network dispatch.
14. Attempt a model fallback while local inference is unavailable; verify the app reports no local model and does not call a cloud provider.
15. Reconnect the WAN; verify Local Only remains local until the user changes mode.
16. Switch to Optional Cloud explicitly; verify only selected services are enabled and every paid route remains blocked if strict free-only is still active.
17. Generate a support bundle; verify it stays on disk and contains no keys, chats, browser profiles, screenshots, or VM disks.
18. Update the app using a signed package; verify chats, settings, keys, models, Bot PCs and persistent disks remain intact.

### Network assertions

The test harness should record all outbound sockets/HTTP requests from the host and guests. The Local Only test passes only if there are **zero external requests**. A UI label or disabled toggle is not sufficient evidence.

## 8. Known unavoidable constraints

- Local Mode is free of mandatory subscriptions and paid APIs, but not free of hardware, electricity, disk-space, or setup-download costs.
- Initial downloads need internet unless the user receives an offline installer/assets bundle.
- Public web browsing and live search cannot work without internet; local browser automation and cached/local search can.
- Hosted OAuth connectors, cloud APIs, cloud computers, and remote model pools are inherently online and cannot be described as offline.
- Some local models require substantial RAM/VRAM and may be slower than hosted models.
- Independent VMs consume more resources than multiple desktop sessions in one shared VM. The app must show resource estimates and concurrency limits rather than weakening isolation.
- Windows Home/Pro hypervisor support differs; backend availability must be detected and explained.
- Local voice/document features require model assets and may have model-specific licenses.
- Remote access over the public internet is not part of Local Only. It requires a separate, secure, user-enabled design.

## 9. Source files inspected

- `server/src/env.ts` — current required provider credentials and local host/port defaults.
- `server/src/index.ts` — local Hono server and health endpoint.
- `server/src/db.ts` — SQLite-backed local persistence.
- `server/src/agent/loop.ts` — xAI model call, agent queue and provider-native search tools.
- `server/src/agent/memory.ts` — local history with xAI compaction/summarization.
- `server/src/agent/tools.ts` — computer/browser/shell and connector tool execution.
- `server/src/computer.ts` / `server/src/orgo.ts` — one hosted Orgo computer per user and Bot screen leases.
- `server/src/vnc.ts` — VNC viewer relay to hosted computer.
- `server/src/composio.ts` — hosted Composio app integration.
- `server/src/voice.ts` — xAI voice and speech calls.
- `server/src/lib/hub.ts` — in-process SSE event fan-out.
- `server/src/idle.ts` — user-level computer idle/suspend policy.
- `web/src/components/ComputerViewer.tsx` — noVNC browser viewer.
- `docs/ARCHITECTURE.md` and `README.md` — current architecture and product requirements.

## Verification performed

- Compared current source architecture with the target Full Local Mode requirements and related research tasks A–F.
- Classified capabilities by current implementation and target offline/LAN/cloud behavior.
- No network was disconnected, no app configuration changed, and no runtime code/tests were modified or executed.
