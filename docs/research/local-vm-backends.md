# Windows local VM backend comparison

**Status:** Research/design proposal (Task B, P0)  
**Research checked:** 2026-12-02  
**Scope:** Research only. No hypervisor, driver, VM image, or setup script was installed or changed.

## Executive recommendation

**Use Oracle VirtualBox 7.2 (base package only) as the initial default backend for broad Windows support, with VMware Workstation Pro 26H1 as the first alternative, QEMU/WHPX as an advanced fallback, and Hyper-V as an optional optimized backend on supported Windows editions.**

This recommendation prioritizes the product requirements, not a claim that VirtualBox is fastest:

1. Full Local Mode must not require a paid subscription or mandatory external account.
2. The default must be usable on Windows Home as well as Pro, subject to a real compatibility test before shipping.
3. The backend must support multiple persistent full VMs, unattended automation, independent disks, snapshots/checkpoints, and private host/guest networking.
4. It must be manageable from a local Node/Windows host process without requiring a hosted control plane.
5. The product must not depend on a proprietary extension pack or a cloud account for core per-Bot PCs.

VirtualBox's GPLv3 base package and `VBoxManage` CLI provide the cleanest starting point for those constraints. VMware Workstation Pro is a strong no-cost alternative but its download path uses a Broadcom basic account and its product is proprietary. Hyper-V is the most natural Windows-native option but Microsoft documents that the Hyper-V role is unavailable on Windows Home. QEMU is capable and open-source but adds significant Windows packaging and operations complexity.

**Important:** no backend has yet been benchmarked on the project owner's PC. Treat this as a shortlist and test plan, not a proven performance result.

## 1. Comparison matrix

| Backend | Windows Home | Windows Pro | Licensing / account | Automation | Snapshots / disk | Networking | Overall fit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **VirtualBox 7.2** | Windows 10/11 x64 hosts are listed; no Pro-only Hyper-V role requirement is documented. Validate on clean Home install. | Supported Windows x64 host. | Base package GPLv3; no paid license. Download is public. Extension Pack has separate PUEL terms; do not require or redistribute it. | Strong `VBoxManage` CLI: create, clone, start headless, control, inspect, unattended install. | Per-VM virtual disks; snapshots, clones, save state. Snapshots are not backups. | NAT, NAT Network, internal, host-only, bridged. | **Recommended default** for broad Windows support and local-first packaging. |
| **VMware Workstation Pro 26H1** | Desktop hypervisor for supported 64-bit Windows hosts; confirm exact host edition/OS in release notes. | Same; mature desktop VM workflow. | Free for personal, educational, and commercial use since 2025; no license key. Download through Broadcom Support Portal with a free basic account. Proprietary. | `vmrun` CLI and other VMware utilities; strong desktop management. | Virtual disks, snapshots, linked clones and saved state. | NAT, bridged, host-only/custom virtual networks. | **Best alternative** where its driver/performance behavior is better; account and redistribution constraints remain. |
| **Hyper-V** | **Not supported for the Hyper-V role** on Windows 10/11 Home. | Included in Windows Pro, Enterprise, Education; strong native integration. | Included optional Windows feature; no separate hypervisor fee, but Windows edition requirement applies. | Excellent PowerShell module: create/start/stop/configure/checkpoint/inspect VMs. | VHDX, checkpoints (standard/production), export/import. Checkpoints are not a backup strategy. | External, internal, private virtual switches; mature host networking. | **Excellent optional backend** on Pro+; cannot be the only/default backend for Home users. |
| **QEMU + WHPX** | WHPX feature is installable through Windows Features; QEMU docs describe client Windows feature installation. Confirm Home edition and CPU combinations in the POC. | Same; can use WHPX acceleration. | QEMU open-source; no paid account or subscription. Windows distribution/build must be selected and maintained by the project. | Strong command line, QMP machine protocol, `qemu-img`, guest agent; flexible but low-level. | qcow2/raw images, backing files and snapshot workflows; more orchestration work. | User-mode NAT, tap/bridged/host-only patterns depend on Windows build and network setup. | **Advanced fallback** for control and open-source flexibility; highest engineering burden. |

Sources: Microsoft Hyper-V installation and edition requirements; QEMU WHPX documentation; Broadcom/VMware licensing FAQ and download KB; Oracle VirtualBox 7.2 installation, licensing, networking, and VBoxManage docs (linked below).

## 2. Detailed assessment

### A. Oracle VirtualBox 7.2 — recommended default

**Why it fits**

- Oracle's current 7.2 documentation lists Windows 11 x86_64 and Windows 10 x86_64 hosts. The host list is not restricted to Pro in the way Microsoft's Hyper-V role is.
- The base package is GPLv3. The project can potentially bundle or redistribute it while meeting GPLv3 obligations, preserving notices/source availability and checking the exact distribution method with maintainers.
- `VBoxManage` is a first-class CLI on Windows. The official reference covers machine creation, cloning, headless startup, state control, snapshots, disk management, host-only networks, and unattended guest installation.
- Host-only networking is supported and can use VirtualBox's DHCP service, which maps well to a private host-to-guest control network.
- Full VM disks and snapshots are independent per VM. The app can allocate one disk and VM identity per Bot.
- The product can use the base package without the Extension Pack.

**Licensing boundary**

- The base package is GPLv3.
- The Extension Pack is separately licensed under Oracle's Personal Use and Educational License (PUEL), with separate commercial terms. The VirtualBox licensing FAQ says the Extension Pack cannot be redistributed without a separate Oracle distribution license.
- Do not make the Extension Pack, VRDP, USB passthrough, or disk-encryption features a required product capability. Do not bundle the Extension Pack in the installer.
- Do not assume “free for personal use” means free redistribution or commercial embedding; review each component and license separately.

**Operational caveats**

- VirtualBox installs host networking/virtualization drivers and may require administrator approval/reboot.
- Windows security features and other hypervisors can affect the execution engine and performance. Test with Hyper-V/VBS enabled and disabled; never silently turn off Windows security features.
- The VM's web desktop viewer is a separate product layer. Use a guest-side desktop streaming service plus an authenticated local relay; do not rely on Extension Pack VRDP.
- Oracle's supported host list for Windows 11 ARM is marked experimental. Treat x86_64 Windows as the initial supported target; ARM Windows needs a separate compatibility matrix.

**Conclusion:** strongest balance of broad Windows host support, free base package, CLI automation, private networking, and a license path that can be reviewed for bundling.

### B. VMware Workstation Pro 26H1 — strong alternative

**Why it fits**

- VMware/Broadcom states that Workstation Pro is free for personal, educational, and commercial use, with no license key required.
- The 26H1 release was announced in May 2026; VMware's current FAQ remains the authoritative licensing and product guidance.
- Workstation is a mature full desktop hypervisor with per-VM virtual hardware, persistent disks, snapshots, virtual networking, and CLI automation utilities.
- A full VM per Bot is a natural fit.

**Caveats**

- Downloading free Workstation Pro uses the Broadcom Support Portal. Broadcom says a free basic account is sufficient; no paid subscription or site ID is required. That still introduces an external account into first-time installation and automated download.
- The product is proprietary. The project should not assume it can bundle or redistribute the installer.
- Keep Workstation optional and user-installed unless Broadcom's current distribution terms explicitly permit the intended installer workflow.
- Verify current Workstation 26H1 Windows host support, command-line behavior, and interaction with Windows Hyper-V/VBS on the exact Windows releases the project supports.
- A Workstation GUI console is not itself a browser-based per-Bot viewer; the same guest streaming/relay architecture is still required.

**Conclusion:** a very credible alternative for users who already have it installed or are comfortable with a free Broadcom account. It should not be a hard dependency for Full Local Mode.

### C. Microsoft Hyper-V — best native backend on Pro+

**Why it fits**

- It is integrated into Windows Pro, Enterprise, and Education editions.
- The Hyper-V PowerShell module exposes the lifecycle and management operations needed by an orchestrator.
- Hyper-V supports virtual switches and checkpoints, including production checkpoints for supported guests.
- PowerShell Direct can manage supported Windows guests from the host independently of guest network configuration. For Linux guests, use a guest agent or private network protocol instead.
- It provides strong OS-level integration and avoids a separate hypervisor vendor installer.

**Hard limitation**

Microsoft's install documentation explicitly states that the Hyper-V role cannot be installed on Windows 10 or Windows 11 Home. It therefore cannot be the sole backend for a product intended to work on Home and Pro.

**Caveats**

- Enabling the feature requires an elevated setup flow and often a reboot.
- The app must detect edition, feature state, virtualization support, and host policy before offering it.
- Do not silently upgrade Windows edition, disable VBS/Memory Integrity, or change boot configuration to make Hyper-V work.
- Checkpoints are not full backups; keep independent PC disk backups.
- The user-facing browser viewer remains a separate layer (for example, guest RDP/VNC streamed through a local authenticated relay).

**Conclusion:** offer as an optional native backend on Pro/Enterprise/Education, but not as the universal default.

### D. QEMU with Windows Hypervisor Platform (WHPX) — advanced fallback

**Why it fits**

- QEMU's official documentation describes WHPX acceleration on x86_64 and ARM64 Windows.
- On x86_64, QEMU documents testing from Windows 10 version 2004; on ARM64, it requires Windows 11 24H2 with the specified 2025 updates.
- WHPX is installed as the Windows Hypervisor Platform optional feature.
- QEMU is flexible, scriptable, supports multiple machine types and disk formats, and has a machine-management protocol (QMP) suitable for a controller.
- It avoids paid API keys and proprietary hypervisor licensing.

**Caveats**

- Windows packaging is more complex than installing a single polished desktop hypervisor. The project must choose and verify a maintained Windows build or build QEMU itself, pin versions, verify signatures/hashes, and own updates.
- QEMU exposes low-level options; the app must carefully configure CPU, memory, UEFI, disks, network, display, and security defaults.
- WHPX is an acceleration API, not a complete lifecycle manager. QMP, image management, guest agent, process supervision, and crash recovery still need to be designed.
- Network tap/bridged support and privileged setup are more involved on Windows than the basic NAT/host-only experience offered by desktop hypervisors.
- The viewer and clipboard/file-transfer policy need explicit implementation.

**Conclusion:** valuable as an advanced or future fallback where open-source control is more important than first-run simplicity. Do not start with QEMU as the first Windows backend unless a proof of concept demonstrates a clear advantage.

## 3. Non-candidates and misleading substitutes

| Technology | Why it is not the per-Bot PC backend |
| --- | --- |
| WSL2 | Useful for Linux development and local services, but a WSL distribution is not a separately managed full VM with the independent hypervisor lifecycle, guest OS identity, disk, viewer, and network contract required for every Bot. It can host developer tools, not substitute for the PC-per-Bot requirement. |
| Docker / containers | Containers share the host or VM kernel. They can isolate processes and filesystems but are not independent PCs with their own guest OS/kernel. They may be useful inside a Bot PC, not instead of it. |
| Windows Sandbox | Designed as a disposable isolated environment, not a persistent Bot PC with a durable disk, browser profile, files, and restore lifecycle. |
| Multiple desktops, X servers, RDP sessions, or browser profiles in one guest | UI/session separation only. This is exactly the current architecture gap identified in Task A. |

## 4. Viewer and control architecture is separate from the hypervisor

No backend should be selected on the assumption that it automatically supplies the product's desired embedded browser viewer.

Recommended common architecture:

1. Each Bot VM runs a guest agent and a desktop streaming service.
2. The host creates a private host-only network for guest management.
3. The app authenticates the user and resolves Bot ID to its owned PC ID.
4. A host-side relay authenticates the guest and proxies the selected PC's display stream to the browser.
5. Watch mode and control mode are separate permissions; control requires an explicit user action and server-side input policy.
6. Clipboard and file transfer are disabled by default or mediated by explicit host-side operations.
7. No VM exposes VNC/RDP directly to the LAN or public internet by default.
8. Viewer reconnect targets the same PC identity; it must not fall back to another Bot's VM.

Backend-specific notes:

- **VirtualBox:** use a guest-side streamer and host relay; do not depend on the separately licensed Extension Pack VRDP.
- **VMware Workstation:** use a guest-side streamer and host relay; do not require a paid remote console product.
- **Hyper-V:** use guest-side streaming; VMConnect is a local host console, not the app's embedded browser viewer.
- **QEMU:** QEMU can expose display protocols such as VNC, but bind them only to the private host side and terminate them through an authenticated relay. Do not expose an unauthenticated display port.

## 5. Security and isolation defaults for every backend

The per-Bot PC requirement is only meaningful if the hypervisor is configured safely.

- One VM UUID, one persistent disk identity, one guest enrollment identity, and one private network identity per Bot.
- Disable shared clipboard, drag-and-drop, shared folders, and host filesystem mounts by default.
- Do not mount the host user's home directory or secrets into guests.
- Do not use bridged networking by default. Prefer host-only/private networks with explicit, mediated internet egress.
- Guest-to-guest network traffic is blocked by default; Bot-to-Bot messages go through the host broker.
- Use least-privilege guest accounts; avoid running Bot tools as guest root/administrator unless a specific, approved task requires it.
- Keep VM management APIs, QMP, VBoxManage, vmrun, and PowerShell management interfaces on the host. Never expose unauthenticated management sockets to the LAN.
- Validate guest identity on every control request. Do not trust an IP address or guest-provided Bot ID as authentication.
- Store VM disks and snapshots under app-controlled directories with restrictive host ACLs.
- Treat snapshots as rollback points, not backups. Back up persistent disks separately and verify restores.
- Revoke guest credentials before deletion or migration.
- Keep hypervisor binaries patched; detect version drift and block unsupported versions with an actionable message.
- Never disable Windows Defender, VBS, Memory Integrity, Secure Boot, or other platform protections silently.

## 6. Installer and lifecycle implications

The installer should use a backend capability probe rather than assuming a single hypervisor exists.

### First-run detection

- Detect Windows edition/build and CPU architecture.
- Check CPU virtualization support and firmware virtualization state.
- Check RAM and free disk capacity.
- Detect existing hypervisors and relevant Windows optional features.
- Detect whether a supported backend is installed and record its exact version.
- Detect active Hyper-V/VBS state and explain possible compatibility/performance effects.
- Check required elevation only when needed; request it with a clear explanation.
- Do not install drivers or enable optional Windows features without explicit consent and a restart notice.

### Backend adapter contract

Conceptual interface:

```ts
interface VmBackend {
  id: 'virtualbox' | 'vmware-workstation' | 'hyper-v' | 'qemu-whpx';
  detect(): Promise<BackendDetection>;
  version(): Promise<string | null>;
  capabilities(): Promise<BackendCapabilities>;
  create(spec: BotPcSpec, idempotencyKey: string): Promise<VmResource>;
  start(pcId: string): Promise<void>;
  gracefulShutdown(pcId: string): Promise<void>;
  pause(pcId: string): Promise<void>;
  resume(pcId: string): Promise<void>;
  snapshot(pcId: string, label: string): Promise<SnapshotRef>;
  restore(pcId: string, snapshot: SnapshotRef): Promise<void>;
  inspect(pcId: string): Promise<VmStatus>;
  deleteVmKeepDisk(pcId: string): Promise<void>;
  deleteDisk(diskId: string): Promise<void>;
}
```

The interface must distinguish deleting a VM definition from deleting its persistent disk. No backend adapter may silently erase a Bot's data as part of a failed start/recreate operation.

### Resource policy

- Keep one persistent VM identity/disk per Bot, but do not promise every VM can run concurrently on a small PC.
- Use a host-level scheduler to bound total allocated RAM, CPU, and disk; prioritize active tasks and viewers.
- Pause/stop idle VMs independently, without reassigning their disk to another Bot.
- Make concurrency limits and estimated disk/RAM needs visible before provisioning.
- Prefer dynamic memory only where backend and guest support are reliable; retain hard upper bounds.
- Prevent new VM creation when free disk is below a safety threshold; do not delete old snapshots automatically without a retention policy.
- Track actual VM state, not just process existence.

## 7. Proof-of-concept plan before choosing the production default

Run the same reproducible tests on clean Windows 11 Home and Pro installations (and Windows 10 only if still in the product support matrix):

1. Install the backend from the official source; record account requirements, elevation, driver installation, restart requirements, and exact version.
2. Provision two independent Linux guest VMs with separate disks and guest identities.
3. Boot both simultaneously; verify distinct machine IDs, boot IDs, disk UUIDs, and network identities.
4. Create a file, browser profile, and test package in VM A; prove VM B cannot access them.
5. Start, pause, resume, graceful-shutdown, crash/recover, and delete VM A while VM B remains available.
6. Take a checkpoint/snapshot, restore it, and separately test an independent disk backup/restore.
7. Configure a host-only network; verify host-to-guest connectivity and blocked guest-to-guest access.
8. Stream both desktops through the same local viewer relay and reconnect one viewer without disturbing the other.
9. Run 2, 4, and 6 VMs with documented CPU/RAM/disk allocations; record host CPU, memory, disk I/O, boot time, idle resource use, and UI responsiveness.
10. Repeat with Windows Hyper-V/VBS/Memory Integrity enabled; document any conflict or performance regression without disabling protections automatically.
11. Disconnect internet after installation; verify the VMs, host controller, guest agent, local viewer, and local model connection continue to work.
12. Verify the app can upgrade the hypervisor adapter without touching guest disks or browser profiles.

No performance numbers should be published until these tests have actually been run on named hardware and OS builds.

## 8. Decision

**Recommended implementation order:**

1. Build a narrow VirtualBox 7.2 proof of concept on Windows Home and Pro using the base package only.
2. In parallel, validate VMware Workstation Pro 26H1 as a second backend; document Broadcom account/download flow and do not bundle its installer without explicit permission.
3. Add Hyper-V as an optional backend for Windows Pro/Enterprise/Education if its native automation proves easier and more reliable.
4. Keep QEMU/WHPX as a researched advanced fallback; revisit after a measured comparison or if licensing/architecture needs justify its additional complexity.

**Do not lock the product architecture to VirtualBox commands.** Keep a provider-neutral backend contract and store the backend resource ID/version alongside each Bot PC. The user's PC-per-Bot requirement is a product invariant; the hypervisor is replaceable infrastructure.

## 9. Sources and verification notes

Official documentation checked on 2026-12-02:

- Microsoft, [Install Hyper-V](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/install-hyper-v) — supported Windows editions and hardware requirements; Home is excluded.
- Microsoft, [Hyper-V overview](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/overview) — Windows 11 Pro, Enterprise, and Education availability.
- Microsoft, [Working with Hyper-V and Windows PowerShell](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/powershell) — VM lifecycle and checkpoint automation.
- Microsoft, [Hyper-V checkpoints](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/checkpoints) — standard vs production checkpoints and backup caveats.
- Microsoft, [PowerShell Direct](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/powershell-direct) — host-to-Windows-guest management independent of network configuration.
- QEMU, [Windows Hypervisor Platform](https://www.qemu.org/docs/master/system/whpx.html) — WHPX prerequisites, Windows versions, x86_64 and ARM64.
- VMware, [Desktop Hypervisor FAQ](https://www.vmware.com/docs/desktop-hypervisor-faqs) — current product and free-use statements.
- Broadcom, [Download and license VMware Desktop Hypervisor](https://knowledge.broadcom.com/external/article/368667/download-and-license-free-vmware-desktop.html) — free-use licensing and download workflow.
- Broadcom, [Downloading free software from the Support Portal](https://knowledge.broadcom.com/external/article/397417) — free basic account availability.
- VMware, [Workstation and Fusion 26H1 announcement](https://blogs.vmware.com/cloud-foundation/2026/05/14/announcing-vmware-workstation-and-fusion-26H1/) — current release announcement and free-use reminder.
- Oracle, [VirtualBox 7.2 installation](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/installation.html) — supported host operating systems.
- Oracle, [VirtualBox 7.2 VBoxManage reference](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/vboxmanage.html) — CLI, headless operation, snapshots, cloning, and VM control.
- Oracle, [VirtualBox 7.2 networking](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/networkingdetails.html) — host-only and other network modes.
- Oracle, [VirtualBox licensing FAQ](https://github.com/VirtualBox/virtualbox-website/blob/main/wiki/Licensing_FAQ.md) — GPLv3 base package and separate Extension Pack PUEL restrictions.
- Oracle, [VirtualBox 7.2 downloads](https://www.oracle.com/virtualization/technologies/vm/downloads/virtualbox-downloads.html) — current 7.2 package and base-package licensing.

**Verification limits:** this is a documentation-based comparison. No hypervisor was installed, no VMs were created, and no benchmarks or Windows edition tests were performed. Re-check vendor licensing, download terms, supported host OS versions, and release notes before implementation.
