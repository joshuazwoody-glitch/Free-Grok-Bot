# Architecture

Free-Grok-Bot is a web app (`web/`) plus a Node server (`server/`) that runs every Bot's agent loop. The default model can be local Ollama without an API key; cloud providers (including Grok/xAI, Gemini, OpenAI-compatible providers, and others) can be selected in Settings with encrypted key storage and an optional fallback-key pool. Each Bot has its own Orgo computer record and viewer target. By default, shell execution is isolated in a dedicated local Docker Sandbox microVM per Bot (`BOT_SHELL_RUNTIME=docker-sbx`). Set `BOT_SHELL_RUNTIME=orgo` only to explicitly opt back into cloud shell execution. The Docker Sandbox integration currently isolates shell execution only; the graphical desktop/viewer remains Orgo-backed.

## Components

| Piece | Where | What it does |
|---|---|---|
| API + realtime | `server/src/routes*.ts`, `lib/hub.ts` | JSON over HTTP, plus one Server-Sent Events stream per user (`GET /api/events`) carrying row updates, live state, roster changes and computer state |
| Agent loop | `server/src/agent/loop.ts` | Per-Bot serial queue. Each turn builds the system prompt and history, selects a configured provider with fallback keys, streams model output with function tools, runs tool calls, and repeats until the model answers. Native xAI web/X search tools are available only on the xAI path. |
| Tools | `server/src/agent/tools.ts` | Computer use (`computer_*`, `open_browser`, `shell`, `save_file`), memory (`remember`/`recall`), routines (cron and app events), tasks, `send_to_bot`, subagents, group chats, `ask_user`, `request_app_connection`, `stay_silent`, plus Composio's meta tools for 1,000+ apps |
| Memory | `server/src/agent/memory.ts`, `agent/prompt.ts` | Compacts long histories with xAI `POST /v1/responses/compact` (falls back to a summary). Consolidates durable facts after a chat goes idle. Keeps a bounded memory section in the prompt |
| Computers | `server/src/computer.ts`, `orgo.ts`, `idle.ts`, `docker-sandbox.ts` | One persistent Orgo computer record and viewer target per Bot, with Bot-scoped browser profile paths. Optional Docker Sandbox runtime creates one local microVM and workspace per Bot for shell commands. The local microVM does not yet provide the graphical desktop/viewer. Orgo capacity is enforced per user; idle suspension wakes on the next computer action. |
| Viewer | `server/src/vnc.ts` | WebSocket relay between the browser (noVNC) and Orgo's websockify. The server completes VNC auth upstream, so the VM password, which is root-equivalent, never reaches the browser. It then offers the browser an unauthenticated RFB session. In *watch* mode, keyboard, pointer and clipboard messages are dropped on the server |
| Apps | `server/src/composio.ts`, `triggers.ts` | Catalog (`/api/v3.1/toolkits`), per-user sessions, connect links, tool execution, and triggers (realtime subscription) for event routines. Sign-in uses a Composio-managed Gmail connection and reads the profile email |
| Scheduling | `server/src/routines.ts`, `proactive.ts` | Cron routines (croner), event routines, and proactive check-ins for the primary Bot. Each run is persisted with queued/running/waiting-approval/completed/failed status; the most recent 20 runs are available from the routine Activity row. |
| Voice | `server/src/voice.ts`, `web/src/voice/*` | Mints short-lived xAI realtime client secrets. The browser connects to `wss://api.x.ai/v1/realtime` directly. A small voice agent relays real work to the Bot's text loop (`hand_off_task`) and speaks the result. Also proxies TTS (preview) and STT (dictation) |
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

SQLite (`data/teammates.db`, WAL; installs from before the rename keep using `data/grokbot.db`) holds:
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

Model provider keys are stored encrypted in SQLite using the local session secret and are never returned by the public settings API. Ollama is the zero-key local inference option; cloud provider keys are optional and may incur provider charges. Docker Sandboxes local execution requires Docker's `sbx` CLI and Windows Hypervisor Platform on supported Windows 11 systems. The graphical computer backend still uses Orgo; local microVM shell isolation is not a full local GUI replacement.

| Service | Used for | Notes |
|---|---|---|
| xAI | `grok-4.7` (Responses API), realtime voice, TTS, STT | `prompt_cache_key` per Bot and generation, `safety_identifier` from a hashed user id |
| Orgo | VMs, screens, actions (screenshot, click, type, key, scroll, drag, bash), VNC, files | Rate limit is about 600 control calls/min per computer. An in-VM executor is the planned next step |
| Composio | Sign-in, connectors, marketplace, triggers | Uses Composio-managed OAuth apps by default. Register your own OAuth clients for production branding |
