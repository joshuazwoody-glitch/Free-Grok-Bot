# Docker Sandboxes microVM runtime

Free-Grok-Bot runs each Bot's **shell tool** inside a dedicated local Docker Sandbox microVM by default. This adapts the central idea in NetworkChuck's Docker Sandboxes walkthrough: give each agent its own kernel, filesystem, Docker daemon, and network boundary instead of sharing one host process environment.

## Current integration boundary

- One deterministic Docker Sandbox name per Bot.
- One distinct host workspace directory per Bot under `data/bot-workspaces/<bot-id>`.
- The sandbox mounts only that Bot's workspace; it does not mount the repository, the user's home directory, or another Bot's workspace.
- Shell commands run through `sbx exec`, not through the host shell.
- The sandbox is stopped when the Bot computer is suspended and removed when the Bot is deleted.
- This integration currently covers the Bot's **shell tool only**. The graphical desktop, screenshots, mouse/keyboard control, and browser viewer still use the existing Orgo desktop backend. This is a local-first shell runtime, not yet a complete local graphical computer.

## Windows 11 setup

Docker documents local Sandboxes for Windows 11 on 64-bit Intel/AMD systems. Local execution requires Windows Hypervisor Platform and a Docker account sign-in. Docker Desktop and Docker Engine are not required by the `sbx` CLI.

1. Run `installer.bat`. It offers to install Docker's `sbx` CLI and, if needed, asks before enabling Windows Hypervisor Platform. Enabling the Windows feature opens a Windows administrator/UAC prompt and may require a restart. The installer does not change an existing Docker network policy.

   If you skipped either prompt, install the CLI with `winget install -h Docker.sbx` and enable the Windows feature from an elevated PowerShell window:

   ```powershell
   Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform -All
   ```

2. Open a new terminal and verify/sign in:

   ```powershell
   sbx version
   sbx login
   ```

4. Inspect the current network policy:

   ```powershell
   sbx policy ls
   ```

   If you have not initialized a policy, choose a preset deliberately. Docker's Balanced preset is a reasonable starting point for development; do not replace an existing organization or personal policy without reviewing it.

5. In Free-Grok-Bot's `.env`, opt the shell tool into this runtime:

   ```env
   BOT_SHELL_RUNTIME=docker-sbx
   SBX_CLI_PATH=sbx
   ```

6. Restart Free-Grok-Bot. The first Bot shell command creates that Bot's sandbox and workspace. Later commands reuse the same named sandbox.

## Lifecycle commands

The application uses the documented `sbx create`, `sbx exec`, `sbx stop`, and `sbx rm` commands. To explicitly return shell execution to the Orgo cloud computer, set `BOT_SHELL_RUNTIME=orgo` in `.env` and restart the app. This may use a paid cloud service depending on your account.

To inspect sandboxes manually:

```powershell
sbx ls
sbx policy ls
```

## Security and data notes

- Docker's microVM is the isolation boundary; the workspace directory is the intentional shared bridge between the host and that Bot.
- A Bot can modify everything inside its own writable workspace. Keep each Bot's workspace separate and do not point multiple Bots at the same directory.
- Network access is governed by Docker Sandbox policy. The app does not silently widen the global allow list.
- Docker's local sandbox CLI requires signing in to Docker. Local sandbox execution is distinct from Docker's separately billed cloud sandboxes.
- Provider model inference is still performed by Free-Grok-Bot's selected model provider (for example, local Ollama); this setting does not provide an AI model or make hosted inference free.
- Docker's credential proxy and kit credential features are not automatically wired to Free-Grok-Bot's model credentials by this integration.
- Never mount the app's `.env`, database, session secret, home directory, or another Bot's workspace into an agent sandbox.

## Known remaining work

A complete local-computer backend still needs a dedicated GUI/display bridge, screenshot capture, browser profile support, and viewer lifecycle integration inside each microVM. Until those pieces and Windows end-to-end tests are complete, keep Orgo configured for graphical computer use. This opt-in integration is a first safe step for isolated shell execution, not a claim that every Bot already has a fully local desktop.
