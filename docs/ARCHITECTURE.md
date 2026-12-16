# Architecture

Free-Grok-Bot is a web app (`web/`) plus a Node server (`server/`) that runs every Bot's agent loop. The default model is local Ollama and requires no model API key. Cloud models (including Grok/xAI, Gemini, and other OpenAI-compatible providers) are optional, with encrypted key storage and an optional fallback-key pool. By default, each Bot gets a dedicated local Docker Sandbox microVM, workspace, Chromium profile, XFCE desktop, screenshot/input bridge, and viewer port (`BOT_SHELL_RUNTIME=docker-sbx`). The server reuses the authenticated noVNC relay and performs VNC authentication upstream; published desktop ports are loopback-only. Existing Orgo computer records remain supported for an explicit legacy/cloud runtime, but are not required for a new local Bot.

## Components

| Piece | Where | What it does |
|---|---|---|
| API + realtime | `server/src/routes*.ts`, `lib/hub.ts` | JSON over HTTP, plus one Server-Sent Events stream per user (`GET /api/events`) carrying row updates, live state, roster changes and computer state |
| Agent loop | `server/src/agent/loop.ts` | Per-Bot serial queue. Each turn builds the system prompt and history, selects a configured provider with fallback keys, streams model output with function tools, runs tool calls, and repeats until the model answers. Native xAI web/X search tools are available only on the xAI path. |
| Tools | `server/src/agent/tools.ts` | Computer use (`computer_*`, `open_browser`, `shell`, `save_file`), memory (`remember`/`recall`), approval-gated reusable skill authoring (`save_skill`), routines (cron and app events), tasks, `send_to_bot`, subagents, group chats, `ask_user`, `request_app_connection`, `stay_silent`, plus Composio's meta tools for 1,000+ apps |
| Memory and skills | `server/src/agent/memory.ts`, `agent/skills.ts`, `agent/skills-context.ts`, `agent/prompt.ts` | Compacts long histories, consolidates durable facts after idle, and keeps bounded memory in the prompt. Bots can create/update reusable skills after successful repeatable workflows; skill content is serialized as untrusted JSON reference data. |
| Computers | `server/src/computer.ts`, `computer-io.ts`, `local-desktop.ts`, `docker-sandbox.ts` | One persistent local Docker Sandbox microVM and host workspace per Bot. A small XFCE/Xvfb desktop, Chromium, x11vnc and websockify run inside that VM. Screenshots use scrot; mouse/keyboard use xdotool; browser profiles and Library files live in that Bot's workspace. Orgo remains a legacy optional backend. Idle suspension stops only that Bot's sandbox; the next screen action starts it again. |
| Viewer | `server/src/vnc.ts` | WebSocket relay between the browser (noVNC) and either the local sandbox websockify port (bound to host loopback) or legacy Orgo. The server completes VNC auth upstream; the VNC password never reaches the browser. It then offers the browser an unauthenticated RFB session. In *watch* mode, keyboard, pointer and clipboard messages are dropped on the server |
| Apps | `server/src/composio.ts`, `triggers.ts` | Catalog (`/api/v3.1/toolkits`), per-user sessions, connect links, tool execution, and triggers (realtime subscription) for event routines. Sign-in uses a Composio-managed Gmail connection and reads the profile email |
| Scheduling | `server/src/routines.ts`, `proactive.ts` | Cron routines (croner), event routines, and proactive check-ins for the primary Bot. Each run is persisted with queued/running/waiting-approval/completed/failed status; the most recent 20 runs are available from the routine Activity row. |
| Voice | `server/src/voice.ts`, `web/src/voice/*` | Full-duplex realtime calls, voice preview and hosted STT use optional xAI services. Composer dictation can use the bundled local Whisper integration after its optional Python environment is installed. The complete realtime voice-call experience is not yet fully local/offline. |
| UI | `web/src` | React + zustand. Sidebar, chat, details panel (activity, tasks, library), modals, settings, viewer, voice call bar |

## Transcript model

A conversation is an append-mostly list of **rows**: `seq` (position), `updatedSeq` (a per-Bot revision counter), `kind` and a JSON `body`.

- **Streaming:** a streaming reply is the same row rewritten with a higher `updatedSeq`, so clients just upsert by `seq`.
- **Resetting:** a per-Bot `generation` counter resets the conversation ("new conversation").
- **Model history:** the Responses API input items live separately in `llm_items` (`store:false`), and encrypted reasoning is passed back unchanged.
  - Only the last 3 screenshots stay inline.
  - Orphaned tool calls from an interrupted turn are repaired before the next call.

Row kinds:
- `message`: user or assistant, optionally *from* another Bot or a voice call
- `tool-call`: shown in the UI only as an activity line and a collapsible step list
- `card`: approval, question, connect, draft
- `event`: routine created or run, voice call, group changes
- `notice`

## Approvals

The loop checks policy before executing each tool call:
- A Bot's own computer and shell run freely.
- Composio tools whose slug reads as read-only (`*_GET`, `*_LIST`, `*_SEARCH`, …) and contains no write verb run automatically, as do the discovery meta tools (`COMPOSIO_SEARCH_TOOLS`, `COMPOSIO_GET_TOOL_SCHEMAS`).
- Other Composio meta tools (for example the remote workbench, which can run any action) and batches whose inner tools can't be read need approval.
- Anything else posts an **approval card** and pauses the turn, saving the pending calls in `pending_turns`. The turn resumes when the user answers.
  - **Allow** runs the call once.
  - **Always allow** stores a per-tool policy.
  - **Don't allow** sends the model a refusal telling it not to retry.
- A new user message closes any pending approval as expired.

## Bots working together

- **`send_to_bot`:** delivers a message to another Bot's queue. The reply comes back the same way.
- **Subagents:** hidden child Bots with their own context and screen. They report back with `send_to_bot` and are removed with `stop_subagent`.
- **Group chats:** a Bot row with `kind='room'` and a member list. A user message goes to the @mentioned members, or to all members (up to 3). Each member answers in the group with `post_to_group`.

## Data

SQLite (`data/teammates.db`, WAL; installs from before the rename keep using `data/grokbot.db`) holds. `server/src/db.ts` defines base tables; `server/src/db-config.ts` adds idempotent columns and feature tables for older installations. The `skills` table's `description` and `updated_at` columns are added there: 
- users and sessions
- Bots, rows, model history
- approvals, policies
- routines, tasks, memories, skills
- computers and screen leases
- Composio session ids, compactions, check-in settings

Secrets live only in `.env` on the server.

## Configuration

Connection settings are in [`.env.example`](../.env.example). Tuning knobs, all optional:

| Variable | Default | What it does |
|---|---|---|
| `TEAMMATES_IDLE_SUSPEND_MIN` | `20` | Minutes with no running turn and no open viewer before the user's computer is suspended |
| `TEAMMATES_IDLE_SWEEP_SEC` | `60` | How often the idle check runs |
| `TEAMMATES_IDLE_DRY_RUN` | unset | `1` logs suspend decisions without suspending |
| `TEAMMATES_COMPACT_TOKENS` / `TEAMMATES_COMPACT_CHARS` | `300000` chars | History size that triggers compaction |
| `TEAMMATES_COMPACT_KEEP_TURNS` | `4` | Recent user turns kept verbatim after compaction |
| `TEAMMATES_COMPACT_METHOD` | `auto` | `summary` skips xAI's compaction endpoint |
| `TEAMMATES_CONSOLIDATE_IDLE_MIN` / `TEAMMATES_CONSOLIDATE_SWEEP_SEC` | `10` / `60` | When idle chats are consolidated into memories |
| `TEAMMATES_PROMPT_MEMORY_CHARS` | `4000` | Memory budget in the system prompt |
| `TEAMMATES_NO_SCHEDULER` | unset | `1` disables routines, triggers and check-ins (for extra dev servers sharing a database) |
| `TEAMMATES_API` | `http://localhost:8787` | API target for the Vite dev proxy |

Each variable was called `GROKBOT_*` before the rename; the old names are still read as a fallback.

## External services

Model provider keys are stored encrypted in SQLite using the local session secret and are never returned by the public settings API. Ollama is the zero-key local inference option; hosted providers are optional and may incur charges. Docker Sandboxes local execution requires Docker's `sbx` CLI, Docker sign-in and Windows Hypervisor Platform on supported Windows 11 systems. Local bot desktops and files do not require Orgo.

| Service | Used for | Notes |
|---|---|---|
| xAI | Optional Grok models and full-duplex realtime voice/TTS | Not required for local text chat or local Bot computers; usage may be paid |
| Docker Sandboxes | Per-Bot local microVM, desktop, browser, process and workspace isolation | Requires the local `sbx` CLI, Docker sign-in and Windows Hypervisor Platform; host-published desktop ports are loopback-only |
| Orgo | Legacy cloud computer backend | Optional compatibility path only; may incur charges |
| Composio | App connectors, marketplace, OAuth and event triggers | Optional integration; external app accounts and provider plans may have their own costs |
