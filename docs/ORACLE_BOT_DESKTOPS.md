# Oracle-hosted Bot desktops — implementation plan

## Decision

Use one Oracle Cloud Infrastructure (OCI) Linux compute instance as the managed desktop host for this Free-Grok-Bot installation. Run one isolated desktop container per Bot on that host. This is a host-per-installation design, not a claim that every Bot receives a separate OCI VM.

Each Bot container must have its own:
- Linux user/process namespace and writable filesystem volume.
- Browser process and persistent browser profile.
- X virtual display and lightweight desktop session.
- noVNC/websockify endpoint reachable only through the authenticated application relay.
- Lifecycle (create, start, stop, reset, delete) and resource limits.

The OCI host is a shared infrastructure boundary. Containers are the per-Bot isolation boundary. Do not describe this as equivalent to a separate VM per Bot.

## Why this is the selected approach

The existing implementation provisions one Orgo computer per Bot. The optional Docker Sandboxes integration only runs isolated shell commands and does not provide a graphical desktop. Computer provisioning, file operations, screenshots, mouse/keyboard actions, and the VNC relay are currently coupled to Orgo IDs and APIs. Merely changing the default runtime flag would break those paths or leave them on Orgo.

OCI supports launching and managing Linux compute instances through its Compute API. The OCI host can run the desktop-container service and expose its control plane privately to the app.

## Required application changes

### 1. OCI account connection in Settings
- Add a dedicated Oracle Cloud connection form.
- Accept tenancy OCID, user OCID, fingerprint, region, compartment OCID, subnet OCID, image OCID, shape settings, and an API signing private key.
- Encrypt the private key at rest with the same authenticated-encryption pattern used for provider keys; never return it after saving.
- Validate credentials with a read-only identity/compute request before enabling provisioning.
- Show the selected region, compartment, host shape, and estimated/actual OCI resource usage.
- Do not create resources until the user explicitly presses a clearly labelled provision action.
- Do not silently enable paid shapes or create resources beyond the selected budget/limits.

### 2. OCI host lifecycle
- Implement an OCI Compute adapter for host create/get/start/stop/terminate.
- Use deterministic tags and an idempotency/lock record so concurrent Bot requests cannot create duplicate hosts.
- Provision Ubuntu with cloud-init that installs the desktop-host agent and container runtime.
- Prefer a private subnet and outbound-only host control connection. Do not expose Docker, SSH, VNC, or noVNC directly to the public internet.
- Keep a persistent encrypted block volume for Bot data; host replacement must not erase Bot volumes.
- Reconcile OCI state after server restarts and handle out-of-capacity responses without losing database state.

### 3. Per-Bot desktop agent
- Add an authenticated host agent with a narrow API for create/start/stop/delete/status, shell exec, screenshots, and input events.
- Each Bot gets a dedicated container, volume, browser profile, display, and desktop user.
- Apply CPU, memory, PID, disk, and network limits per container.
- Never mount the app database, .env, session secret, OCI signing key, host Docker socket, or another Bot's volume into a Bot container.
- Give each Bot a unique unguessable relay credential. Keep credentials server-side and rotate them on reset/reprovision.
- Ensure file paths are scoped to the Bot volume and reject traversal/symlink escapes.

### 4. Viewer and controls
- Adapt the existing viewer relay to proxy authenticated per-Bot noVNC streams.
- Reuse the existing owner checks before every viewer, screenshot, keyboard, mouse, file, and shell action.
- Support takeover, pause/resume, and bot-action serialization so human input cannot race with the agent.
- Never expose raw host ports or container ports to the browser.

### 5. Runtime migration
- Introduce an explicit computer-provider interface instead of branching on orgoId.
- Store provider kind and provider resource ID per Bot; migrate existing rows without deleting Orgo IDs.
- New Bots use the Oracle host backend only after it passes readiness checks. Existing Orgo desktops remain available until the user explicitly migrates them.
- Remove Orgo as a requirement only after every computer route and viewer path uses the provider interface.
- Keep local Docker shell runtime separate; it is not the graphical desktop backend.

## Acceptance tests (must pass before calling this complete)

- Two Bots can run concurrently with different files, browser cookies, processes, screenshots, and displays.
- Bot A cannot read, list, modify, or signal Bot B's filesystem or processes.
- A user cannot view or control another user's Bot desktop by changing IDs or relay parameters.
- Concurrent create requests provision exactly one host and exactly one desktop per Bot.
- Restarting the app reconciles host/container state without duplicating resources.
- Stop/start preserves the Bot's persistent volume; reset clears only the selected Bot's browser profile; delete removes only that Bot's volume/container.
- Viewer disconnect/reconnect and takeover are reliable.
- No public inbound desktop ports are required.
- OCI errors, quota limits, capacity exhaustion, and host loss are surfaced clearly.
- Server build, typecheck, computer tests, ownership tests, relay tests, and Windows install tests pass.

## Cost and availability constraints

Oracle's Always Free compute allocation is limited and region-dependent. It is not a guarantee that a VM can be provisioned on demand, and idle Always Free instances may be reclaimed. The app must show these constraints and must not promise unlimited Bot desktops or zero cost. Host creation and shape selection require explicit user consent.

## Current implementation status

This document records the architecture decision and acceptance criteria only. It does not implement OCI authentication, VM provisioning, the host agent, per-Bot containers, viewer proxying, or runtime migration. The existing app still uses Orgo for graphical desktops; its Docker Sandboxes integration remains shell-only. Do not mark Oracle Bot PCs complete until the acceptance tests above pass.
