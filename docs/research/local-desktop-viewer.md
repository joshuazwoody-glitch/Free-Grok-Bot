# Local desktop viewer and control architecture

**Status:** Research/design proposal (Task P, P0/P1)  
**Repository baseline:** main, reviewed 2026-12-02  
**Additional reference inspected:** `joshuazwoody-glitch/local-grokbot`, branch `feature/local-windows-runtime`, commit `63fb0a56e214cba1000c37c53f318dd6ed05de20`  
**Scope:** Documentation only. No viewer, noVNC, VNC server, relay, guest or runtime source changed.

## Executive recommendation

Keep the existing **noVNC browser client**. Replace the current Orgo upstream with a host-side authenticated relay that resolves the selected Bot to that Bot's independent PC and private VNC endpoint.

The browser must never receive a guest VNC password or connect directly to a guest's raw VNC/RDP port. The host authenticates the user, verifies Bot-to-PC ownership, obtains the display credential server-side, and proxies the WebSocket. Watch-only is enforced in the relay, not merely by the UI.

For the first local target (Linux Bot PCs):
- VNC server inside each Bot PC.
- Existing noVNC React client.
- Host-side authenticated WebSocket relay.
- One viewer session per Bot PC, with explicit watch/control permission.
- Clipboard and direct VNC file transfer disabled by default.
- App file transfers use the host's authenticated file broker and explicit per-PC scope.

The viewer route is bound to the PC identity defined by Task M and the authenticated guest connection defined by Task O. It must not be a parallel route that can bypass ownership or network isolation.

## 1. Current Free-Grok-Bot viewer

Current main:
- `web/src/components/ComputerViewer.tsx` imports `@novnc/novnc` dynamically.
- Browser opens `/api/bots/:botId/screen?mode=watch|control` as a WebSocket.
- Server authenticates the app session, resolves the Bot's screen on the user's Orgo computer and proxies VNC.
- Watch/control is represented in the viewer UI and server-side message filtering.
- Current computer ownership is one Orgo computer per user; Bot screen leases are not separate OS/VMs.
- The current viewer has manual reconnect, but the main-branch component has no explicit timeout for a VNC handshake that stalls after the WebSocket opens.

The noVNC client and server relay are reusable. The user-to-computer/screen lookup must become user -> Bot -> immutable PC -> guest display endpoint.

## 2. Reference implementation findings from local-grokbot

The inspected branch contains useful prototype work:
- `server/src/local-desktop.ts`: WSL2 VNC desktop provisioning, per-Bot Linux usernames, persistent per-Bot desktop ports, serialized port allocation, VNC protocol probing, bounded startup retry and diagnostics.
- `server/src/local-browser.ts`: per-Bot Chromium profile directories, loopback-only Chrome DevTools endpoints, process lifecycle checks and navigation validation.
- `web/src/components/ComputerViewer.tsx`: local screenshot/control UI, bounded viewer connection timeout, manual reconnect, explicit watch/control UI.
- `scripts/start-windows.ps1`: loopback-only startup, process/port collision checks, HTTP health polling, log capture and wrong-installation detection.
- `scripts/update-windows.ps1`: staged download/build, preservation exclusions for `.env`, `data`, local models and user data, code backup and rollback attempt.
- `scripts/setup-bot-pcs.ps1` and `docs/VMWARE_BOT_HOST.md`: early VM/bootstrap experiments.

These are useful implementation references, not automatically safe-to-copy production code.

### Critical architecture caveat

The local WSL2 desktop prototype creates separate Linux users, X displays, VNC sessions and per-Bot directories **inside one shared WSL distribution**. This is stronger separation than a shared desktop screen, but it is still one shared OS kernel and root filesystem. It does not satisfy the owner's hard requirement that each Bot has its own independent PC/VM and persistent disk.

The VMware helper documentation explicitly describes one shared Debian VM, with separate sessions/accounts planned; it also says the app is not yet wired to use VMware. That is not one VM per Bot either.

The local browser prototype uses separate Chrome profiles on the Windows host. Separate profiles are useful for browser state, but do not constitute a Bot-owned PC.

Therefore:
- Reuse the viewer/relay concepts and test patterns.
- Do not label the WSL per-user sessions or one shared VMware guest as independent Bot PCs.
- Do not make either architecture the final Full Local Mode backend.
- The viewer must eventually target a unique guest VM and persistent disk for each Bot.

## 3. Viewer topology

```text
React UI / noVNC
       |
       | authenticated WebSocket: Bot ID + short-lived viewer session
       v
Host app viewer relay
  - app-session authentication
  - user/Bot ownership check
  - Bot ID -> immutable PC ID
  - watch/control authorization
  - short-lived relay grant
       |
       | authenticated private host-only connection
       v
Bot PC guest agent / display service
  - VNC server bound to guest-private interface
  - per-PC display credential
  - desktop readiness / health
```

The browser must not supply or choose a VM UUID, disk ID, guest IP, VNC password, hypervisor socket, or raw VNC endpoint. The host resolves these from its protected PC registry.

## 4. Protocol and project comparison

| Option | License / footprint | Strengths | Limitations | Recommendation |
| --- | --- | --- | --- | --- |
| **noVNC + VNC** | noVNC MPL-2.0; websockify LGPL-3.0 if bundled | Already integrated; browser-native; cross-platform; existing relay pattern | Guest VNC server required; app must own authentication, authorization and relay | **P0 default** for Linux guest desktops. |
| **Apache Guacamole** | Apache-2.0; separate Java web app and guacd | Browser client for VNC, RDP and SSH | Adds Java/native services, connection configuration, patching and operational complexity | Later option if Windows/RDP/SSH guests are required. |
| **RDP + xrdp** | xrdp Apache-2.0 | Efficient remote desktop protocol; familiar Windows workflow | Guest desktop configuration; Windows host/guest edition constraints | Evaluate only for a mixed Windows/Linux guest requirement. |
| **WebRTC streaming** | Depends on implementation and bundled codecs | Potentially lower latency and adaptive media | Signaling, ICE/STUN/TURN, codec and relay complexity | Not first implementation; benchmark if VNC performance is inadequate. |
| **RustDesk / MeshCentral-style remote access** | Project-specific licenses and services | Broader remote-management capabilities | Adds agents, relay infrastructure and a larger remote-access security surface | Not needed for app-owned local viewer. |

### Why noVNC first

It is already in the frontend and current server relay. The project can replace the upstream target without replacing the viewer UI. It also avoids introducing a second gateway stack while the major work is per-Bot PC provisioning, authenticated guest networking and lifecycle control.

## 5. Host relay contract

### Connection flow

1. User opens a Bot's desktop.
2. Frontend requests a viewer session for the Bot ID.
3. Host authenticates the user and verifies Bot ownership.
4. Host resolves the Bot to its immutable PC ID.
5. Host checks PC lifecycle state, guest-agent health and desktop readiness.
6. Host creates a short-lived viewer-session record with watch/control permissions.
7. Host obtains the private guest display endpoint and credential from protected PC state.
8. Host opens an authenticated upstream connection through the private PC network.
9. Host performs VNC authentication server-side and relays only permitted messages.
10. On logout, expiry, Bot ownership change, PC stop, credential rotation or revocation, close both relay legs.

### Conceptual API surface

| Operation | Purpose |
| --- | --- |
| Create viewer session | Resolve Bot ID to owned PC and issue short-lived watch/control authorization. |
| Connect WebSocket | Relay noVNC frames to that PC's private display endpoint. |
| Change mode | Upgrade watch -> control only after explicit user action and policy check. |
| Close session | Revoke grant and close upstream connection. |
| Viewer status | Return desktop readiness, connection stage and safe error code. |

Exact route names should follow the Hono route conventions. Do not create a second authorization system separate from the host's user/Bot/PC ownership checks.

## 6. Watch, control and concurrent viewers

- **Watch-only is the default.** The server drops keyboard, pointer, clipboard and other input frames from watch-only sessions.
- **Control requires explicit user action.** The server re-checks authorization when the mode changes; a client query parameter alone is not proof of permission.
- Multiple viewers may watch the same PC.
- Initially allow only one controlling viewer per PC, protected by a durable control lease with expiry and explicit takeover.
- If control lease expires or the browser disconnects, downgrade/close the session safely.
- A Bot's own automation and a human controller must not unknowingly fight over the same desktop. Show who currently has control; consider a pause/hand-off handshake for automation.
- Switching selected Bot closes or detaches the prior PC session; it must never silently rebind an existing WebSocket to another PC.
- The server must cap viewer sessions per user and per PC.

## 7. Clipboard, file transfer and browser state

- Disable clipboard sync by default; it can leak secrets between host and guest.
- Do not enable raw VNC file transfer without a threat review.
- Use the app's file broker for uploads/downloads. Each operation is scoped to one Bot and one PC, logged and size-limited.
- No host home directory or broad shared folder mount by default.
- Browser profiles live on the Bot's persistent disk and are not shared between Bots.
- Avoid host Chrome profiles for final Bot automation: host-level processes and profile directories are not a Bot-owned PC.
- Any clipboard feature must be explicit, visible, and per-session; watch-only viewers cannot write clipboard contents.

## 8. Reconnect and lifecycle behavior

Viewer state is distinct from PC state. A browser disconnect must not stop the Bot PC or cancel the agent task.

Suggested states:
- idle
- requesting_session
- waiting_for_pc
- connecting
- negotiating_vnc
- connected_watch
- connected_control
- reconnecting
- expired
- permission_denied
- pc_unavailable
- guest_agent_unavailable
- desktop_unavailable
- failed

Rules:
- Bound each connection stage with a timeout and show a useful error stage.
- Use bounded exponential backoff with jitter for transient reconnects.
- Re-check PC ID, ownership, credential version and viewer grant on every reconnect.
- Do not retry indefinitely after permission denial, revoked credentials or deleted PC.
- When the PC is stopping/suspended, show that state and offer an explicit wake action.
- If the relay restarts, clients create a new authorized session; do not reuse an old VNC credential.
- A stale viewer callback must not update the UI for a different Bot selection.

## 9. Security requirements

- Guest VNC listens only on loopback or the private host-only guest interface.
- Host relay is the only route to VNC; never expose guest VNC ports to LAN or public internet.
- Use unique per-PC display credentials and rotate/revoke them on restore, reassignment or suspected compromise.
- Do not send VNC passwords to browser JavaScript, URL query parameters, logs or SSE events.
- Bind relay authorization to authenticated user, Bot ID, PC ID, mode, expiry and session nonce.
- Validate WebSocket origin, authentication, message size, rate and session expiry.
- Enforce watch-only filtering server-side.
- Close viewer sessions on logout, Bot ownership change, PC deletion, user disablement or credential revocation.
- Do not trust a client-provided PC ID or guest endpoint.
- Do not mount host folders or expose hypervisor control sockets to the guest.
- Keep guest-to-guest networking blocked by default.

## 10. Performance and accessibility

- Use noVNC scaling while preserving the guest's actual display dimensions.
- Provide explicit fit-to-window and original-size modes.
- Avoid polling full screenshots when a live VNC stream is active.
- Measure time-to-first-frame, reconnect time, input latency, CPU, memory and bandwidth.
- Support keyboard navigation to viewer controls and announce connection state changes.
- Provide visible labels for watch/control and a clear indicator of the active controlling user.
- Ensure the close/exit control remains reachable even when remote desktop focus is active.

## 11. Acceptance tests

### Routing and ownership
- Two Bots have distinct PC IDs and guest endpoints; opening Bot A never reaches Bot B's viewer.
- A user cannot request a PC belonging to another account by altering the URL or request body.
- Client-supplied guest IP, VNC port, password and backend resource ID are ignored.
- PC restore/credential rotation invalidates prior viewer sessions.

### Watch/control
- Watch-only session cannot send keyboard, pointer, clipboard or file-transfer input.
- Control session can interact after explicit grant.
- Two watchers can view; only one controller holds the control lease.
- Controller disconnect expires the lease and a new controller can request control.
- Bot automation and human control have a defined handoff state.

### Reliability
- Simulate WebSocket open followed by stalled VNC handshake; UI leaves connecting state within timeout.
- Disconnect network; reconnect uses a new authorized session and current PC identity.
- Stop/suspend PC; viewer reports PC lifecycle state, not generic VNC failure.
- Switch Bot while connection is pending; stale callbacks cannot update the new Bot's viewer.
- Relay restart closes old sessions and allows clean reconnection.

### Offline and security
- With WAN disconnected, viewer works over host-only network.
- No VNC/RDP guest port is reachable from LAN.
- No display credential appears in browser storage, URLs, logs or events.
- Bot A cannot use the viewer relay to control Bot B.
- Clipboard/file transfer remains disabled unless explicitly enabled and authorized.

## 12. Reference code reuse decision

**Good candidates to adapt after the per-Bot PC backend is ready:**
- The local branch's serialized port reservation pattern (database uniqueness plus a lock around OS port probing).
- Its protocol-level VNC/WebSocket probe; a TCP-open check alone is insufficient.
- Bounded connection timeout and retry UI from its ComputerViewer.
- Startup diagnostics that report the actual failing stage rather than a generic timeout.
- Per-Bot profile path conventions, after relocating profiles onto each Bot's persistent guest disk.

**Do not copy as the final architecture:**
- WSL per-Bot Linux users/displays as a substitute for independent VMs.
- One shared VMware Debian guest as the final PC-per-Bot solution.
- Host-side Chrome profiles as the Bot's persistent computer.
- Any direct VNC exposure or browser-visible VNC password.
- The full updater without a separate review of path exclusions, archive validation, data backup, atomic swap and rollback correctness.

## 13. Related research and code

- [Current computer lifecycle](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/computer.ts)
- [Current VNC relay](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/vnc.ts)
- [Current viewer](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/web/src/components/ComputerViewer.tsx)
- [Task M: per-Bot PC lifecycle](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/30)
- [Task O: local networking](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/13)
- [Task I: PC isolation threat model](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/26)
- [Reference WSL2 desktop prototype](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/server/src/local-desktop.ts)
- [Reference local viewer](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/web/src/components/ComputerViewer.tsx)
- [Reference Windows launcher](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/scripts/start-windows.ps1)

## Verification performed

- Reviewed current main viewer and relay behavior.
- Inspected local-grokbot's WSL2 desktop, viewer, browser, Windows startup and updater prototypes.
- Verified local-grokbot CI run [#46942744832](https://github.com/joshuazwoody-glitch/local-grokbot/actions/runs/46942744832) passed on both Windows and Ubuntu, including Windows PowerShell parser validation. This verifies the build/test workflow, not live WSL, VM isolation, viewer or end-to-end behavior.
- No runtime code or tests changed or ran in this task.
