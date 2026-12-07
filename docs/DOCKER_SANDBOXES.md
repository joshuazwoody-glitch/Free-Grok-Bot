# Local Bot computers with Docker Sandboxes

Free Grok Bot uses Docker Sandboxes as its default computer runtime. Every Bot receives a distinct local microVM and a separate host workspace. The local computer includes a virtual XFCE desktop, Chromium, screenshot capture, mouse/keyboard control, shell access, browser profile persistence, Library files, and the authenticated noVNC viewer.

This local runtime does not use Orgo. Orgo is retained only as an explicit legacy/cloud compatibility option.

## What is isolated per Bot

- A deterministic sandbox name derived from the Bot ID.
- A dedicated host workspace under `data/bot-workspaces/<bot-id>`, mounted into only that Bot's microVM.
- A separate Chromium user-data directory at `.free-grok-bot/browser/profiles/<bot-id>` inside the workspace.
- A persistent desktop and VNC/websockify services inside the microVM.
- A Library directory at `.free-grok-bot/files` inside the workspace. The server exposes only regular files/directories from that Bot's workspace, rejects path traversal and symlinks, and streams downloads without routing through Orgo.
- A distinct loopback-only host port for the viewer. The browser connects to the app's authenticated WebSocket relay; the VNC password remains server-side and is not sent to the browser.

The local desktop is created on first computer use. The first run installs desktop packages inside that Bot's sandbox. Later runs reuse the VM and its workspace; a stopped sandbox is started automatically.

## Windows 11 setup

Supported local Sandboxes require a 64-bit Windows 11 machine, Windows Hypervisor Platform, and Docker's local `sbx` CLI. Docker Desktop and Docker Engine are not required by the Sandboxes CLI. A Docker sign-in is required; this is separate from using Docker's billed cloud sandbox service.

1. Extract the Windows ZIP and run `installer.bat`. It offers to install Docker's `sbx` CLI and, if needed, asks before opening the administrator/UAC prompt to enable Windows Hypervisor Platform. A restart may be required.
2. Open a new terminal and check/sign in:

   ```powershell
   sbx version
   sbx login
   ```

3. Inspect the existing network policy:

   ```powershell
   sbx policy ls
   ```

   Do not overwrite an existing policy without reviewing it. Sandboxes use Docker's local network policy; Free Grok Bot does not silently broaden it.

4. Start Free Grok Bot with the default local settings. The sample `.env.example` already sets:

   ```env
   MODEL_PROVIDER=ollama
   OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
   OLLAMA_MODEL=qwen3:4b
   BOT_SHELL_RUNTIME=docker-sbx
   SBX_CLI_PATH=sbx
   ```

5. Install Ollama separately and pull the default model:

   ```powershell
   ollama pull qwen3:4b
   ```

   The app can start without Ollama, but model responses require a reachable local model or an optional hosted provider configured in Settings.

6. Open the app and wake a Bot's computer. Its first desktop setup installs `xvfb`, `xfce4`, `x11vnc`, `websockify`, `xdotool`, `scrot`, `dbus-x11`, and `chromium` inside that Bot's sandbox.

## Lifecycle and port forwarding

The server uses the documented `sbx create`, `sbx start`, `sbx exec`, `sbx port publish`, `sbx port ls`, `sbx stop`, and `sbx rm` commands.

- Suspending a Bot stops only its sandbox. Waking it starts the same sandbox and preserves its installed packages, browser profile, and workspace.
- Deleting a Bot removes only that Bot's sandbox and workspace record; other Bots' sandboxes are untouched.
- The viewer publishes guest port 6080 using Docker's OS-assigned host port. The default local mapping is loopback-only (`127.0.0.1`); the server refuses mappings that are not explicitly loopback.
- The app server proxies viewer traffic and enforces the existing signed-in user, Bot ownership, WebSocket Origin, and watch/control policy checks.

To inspect local computers:

```powershell
sbx ls
sbx port ls <sandbox-name>
```

To opt back into the optional Orgo cloud backend for newly created Bot computers, set `BOT_SHELL_RUNTIME=orgo` before creating those computers. This may require an Orgo account/key and may incur charges. Existing Bot computer records retain their saved runtime.

## Free-mode boundaries

- Local model inference uses Ollama and does not require an API key. The local model's capability and speed depend on the model and your hardware; it is not the hosted Grok model.
- Bot memory, chat history, delegation, groups, local routines, desktop, browser, shell, screenshots, and Library files run locally.
- App connectors through Composio require an optional Composio key and the relevant third-party account/OAuth authorization; external plans and quotas still apply.
- Full-duplex realtime voice currently uses the optional xAI Realtime API. Composer dictation can use local Whisper after running `scripts/setup-whisper.ps1`; local full-duplex voice parity is still future work.
- xAI-specific web/X search features are only available on the xAI provider path. With a local model, use the local browser or a separately configured search connector.

“Free local mode” means no paid model API, Orgo computer, or subscription is required for the local core. It still requires your own PC, network access for setup/downloads, and Docker's local sandbox sign-in.

## Security and data notes

- The server listens on loopback by default. Do not expose it to your LAN or the public internet without separately configuring and reviewing authentication, HTTPS, allowed origins, and access controls.
- The microVM is the execution boundary. The only intentional host bridge is the Bot's unique workspace.
- Never mount the app's `.env`, SQLite database, session secret, your home directory, or another Bot's workspace into a sandbox.
- The viewer port is published to loopback and is not linked directly from the browser; viewer authentication and watch-mode filtering remain in the server relay.
- A Bot can modify its own workspace. Do not put personal secrets or unrelated files in a Bot workspace.
- Network access is governed by Docker Sandbox policy. Review outbound access and any changes yourself.
