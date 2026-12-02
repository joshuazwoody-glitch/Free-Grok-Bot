# Windows Local Mode hardware and installation feasibility

**Status:** Research/design proposal (Task H, P0)  
**Research checked:** 2026-12-02  
**Scope:** Documentation only. No installer, hypervisor, driver, VM, or updater was changed.

## Executive recommendation

Target **Windows 11 x64 Home and Pro** first. Keep the initial local backend compatible with Home as well as Pro; Hyper-V is optional on Pro/Enterprise, not the universal path. VirtualBox 7.2 currently lists Windows 11 x86_64 hosts; its Windows ARM host support is experimental.

Every agent Bot must receive its own durable PC identity and persistent disk. The VM can be powered off until needed, but **lazy boot is not lazy ownership**: do not create a shared VM and do not make a Bot wait for a PC as the normal product design. Provision the Bot's independent PC record and disk as part of Bot creation, then boot/suspend that PC independently.

Recommended architecture for modest hardware:
- Run the model runtime (Ollama/llama.cpp) on the host as a local service to avoid duplicating large model weights in every VM.
- Run each Bot's browser, shell, desktop, guest agent, and files inside that Bot's own VM/disk.
- Use a host-only network and authenticated broker/relay between the host and each guest.
- Keep one PC identity and persistent disk per Bot even when only one or two PCs can be powered on simultaneously.
- Show resource estimates and block new PC creation before the host runs out of safe disk/RAM.

The tiers below are **initial planning estimates**, not vendor minimums or measured performance. A real Windows POC is required before setting product defaults.

## 1. Platform support and prerequisites

### Host OS

| Host | Recommendation | Notes |
| --- | --- | --- |
| Windows 11 x64 Home | **Primary supported target** | VirtualBox desktop install is the broad compatibility path; Ollama runs natively on Home/Pro. Hyper-V role is not available. |
| Windows 11 x64 Pro | **Primary supported target** | VirtualBox plus optional Hyper-V backend. Detect Hyper-V/VBS state and avoid silent security changes. |
| Windows 11 Enterprise/Education | Supported where policies allow | Hyper-V available; enterprise policy may block hypervisor drivers, local network services, or admin operations. |
| Windows 11 ARM64 | Experimental / later | VirtualBox ARM host support is experimental and requires ARM guest OS; x86 guest OS on ARM host is not supported. Local model runtime support must be separately tested. |
| Windows 10 | Not a recommended new-install target | Microsoft support ended October 14, 2025. Ollama still documents Windows 10 22H2+ support, but the OS is out of support; prioritize Windows 11. |

### CPU and firmware

- 64-bit Intel or AMD CPU with hardware virtualization (Intel VT-x or AMD-V) enabled in UEFI/BIOS.
- SLAT is required for Hyper-V.
- Hardware-enforced DEP/NX must be available and enabled for Hyper-V.
- Multiple physical/logical cores are important because the host, model runtime, and guest VMs compete for CPU time.
- Do not require nested virtualization for the initial Bot PC design.
- Do not require GPU passthrough into every Bot VM. Run the local model service on the host unless a later POC proves per-VM GPU passthrough reliable.
- Preserve Secure Boot, TPM, VBS, Memory Integrity, Defender, and other Windows protections. Never disable them silently to make a hypervisor work.

Microsoft's Hyper-V requirements include a 64-bit CPU with SLAT, VM Monitor Mode extensions, enabled hardware virtualization and DEP/NX, and at least 4 GB RAM. Hyper-V cannot be installed as a role on Windows Home.

### Hypervisor and model runtime

- VirtualBox 7.2 documents Windows 11 x86_64 as a host platform. Windows 11 ARM support is experimental.
- Hyper-V is built into Windows but only available as a role on Pro/Enterprise/Education, not Home.
- Ollama runs as a native Windows app on Windows 10 22H2+ Home or Pro. Its installer does not require administrator rights; the binary install needs about 4 GB, while models can consume tens to hundreds of GB.
- Current Ollama Windows docs list NVIDIA driver 551.61+ and AMD ROCm/HIP or Vulkan support paths; exact GPU support depends on the GPU/driver combination.
- Local model weights, guest images, browser binaries, voice models and connector packages need separate disk budgeting.

## 2. Hardware planning tiers

These are product planning estimates for a lightweight Linux guest desktop/browser and a host-side local model service. They are not promises that every model or every Bot will run well.

| Tier | Host CPU | RAM | Free SSD space before install | GPU / VRAM | Practical expectation |
| --- | --- | --- | --- | --- | --- |
| **Entry / constrained** | 4 modern cores | 16 GB | 250 GB SSD | Integrated GPU / CPU inference | Keep one Bot PC active at a time; use a small quantized local model; expect slower CPU inference. |
| **Recommended** | 8 modern cores / 16 threads | 32 GB | 1 TB NVMe | Optional 8–12 GB VRAM | Two or three Bot PCs active; local model and browser tasks can coexist with careful limits. |
| **High capacity** | 12–16 modern cores | 64 GB | 2 TB NVMe | 16–24 GB VRAM or more | Four Bot PCs active with a host model runtime, subject to model size and workload. |
| **Workstation** | 16+ modern cores | 96–128 GB | 2–4 TB NVMe | 24–48 GB VRAM or more | More simultaneous Bot PCs and larger local models; still bounded by measured memory and disk usage. |

### Why 16 GB is a constrained tier

- Windows host and background services need memory.
- Each active Bot PC needs memory for its guest OS, desktop, browser and tools.
- The local model runtime and model weights need additional RAM/VRAM.
- A 16 GB machine cannot safely assume that four 4 GB guest VMs plus Windows plus a model will fit.
- The app should preserve all Bot PCs as separate persistent identities but cap simultaneous active VMs based on measured host capacity.

### Model memory and hardware notes

- Model memory depends on parameter count, quantization, context length, modality, KV cache, batch size, and runtime overhead.
- GPU VRAM is not a universal prerequisite; CPU inference can work but may be slow.
- Do not advertise a fixed “7B model requires exactly X GB” rule. Use model metadata and runtime estimates, then measure actual peak RAM/VRAM during load and generation.
- A shared host-side local model service avoids storing the same multi-GB weights in every Bot PC. Keep prompts, tool state and memory isolated by Bot at the application layer.
- If the model service is shared, it must not expose other Bots' sessions, files, prompts, or keys.

## 3. Per-Bot PC resource policy

### Ownership invariant

- Every agent Bot receives a unique PC ID, guest identity, and persistent disk at Bot creation.
- The VM definition and guest OS can be provisioned immediately or from a verified base image in a background job, but the Bot must have a durable PC assignment and disk identity.
- The PC may be powered off until first use; boot is lazy, ownership is not.
- If the host lacks capacity or disk space, show “PC provisioning blocked” with a reason and a safe next step. Do not assign a shared VM or mark the Bot as having a working PC.
- Group-chat/room records are coordination surfaces, not autonomous Bots, unless explicitly promoted to agent Bots.

### Initial Linux guest allocation (provisional)

| Resource | Starting allocation per active Bot PC | Notes |
| --- | --- | --- |
| vCPU | 2 virtual CPUs | Increase only if browser/tool workload needs it; avoid oversubscribing every VM to all host cores. |
| RAM | 3–4 GB | Lightweight Linux desktop + browser + guest agent; 4 GB is a safer initial target for GUI use. |
| Virtual disk | 40 GB dynamic, configurable upward | Keep a separate disk per Bot; dynamic allocation saves initial space but can grow to its configured maximum. |
| Display | 1280×800 initially | Higher resolution increases memory/streaming use; configurable per Bot. |
| Network | Private host-only interface | No direct guest-to-guest access by default; optional per-PC internet egress through host policy. |
| Guest agent | Small supervised service | Authenticated per-PC identity, heartbeat, RPC, health and file transfer. |

These are starting values for a lightweight Linux guest, not a promise for Windows 11 guests. If Windows guest PCs are added later, use Microsoft's separate Windows 11 VM minimums (4 GB RAM, 64 GB storage, two vCPUs, Generation 2, Secure Boot and vTPM on Hyper-V).

### Concurrency policy

- Count active VM memory allocations plus host reserve plus model-runtime memory before starting a VM.
- Reserve at least 6–8 GB for Windows host and app overhead on a 32 GB host; tune after measurements.
- Do not start a VM if doing so would push the host into unsafe memory pressure or below the configured free-disk threshold.
- Start one PC at a time during first-run setup; avoid boot storms when the app opens.
- Prioritize active agent turns, user-controlled viewers and explicit user requests.
- Pause or suspend only the idle PC; never repurpose its VM/disk for another Bot.
- Expose concurrency as “X PCs running / Y PCs ready but stopped”, not “Y Bots have no PC”.

## 4. Disk and download budget

| Asset | Initial planning allowance | Notes |
| --- | --- | --- |
| App, Node runtime, web assets and dependencies | 2–5 GB | Depends on bundled vs downloaded runtime and browser packages. |
| Hypervisor and drivers | 1–3 GB | Vendor installer/cache may add temporary space. |
| Linux guest base image and first boot | 6–12 GB | Depends on distro, desktop, guest tools and updates. |
| Each Bot PC dynamic disk | 40 GB configured maximum initially | Four Bots could grow toward 160 GB total; actual use begins smaller. |
| Browser cache/profile per Bot | 1–5 GB starting budget | Downloads and browser caches can grow; set per-Bot limits. |
| Local model weights | 2–100+ GB each | Depends heavily on model family/size/quantization; Ollama notes models may take tens to hundreds of GB. |
| Voice models | 0.1–several GB each | Model/voice dependent; verify license. |
| VM snapshots/backups | Additional disk equal to changed blocks or full backup size | Snapshots can grow; backups need separate capacity and retention limits. |
| Temporary downloads/update staging | 5–15 GB reserve | Keep enough free space to update safely and roll back. |

These are estimates for planning. The app must calculate actual downloaded sizes from manifests where possible and show a range when not known.

### Disk safety rules

- Keep each Bot PC disk in its own app-controlled directory and record a stable disk ID.
- Use dynamic disks only with host-level free-space monitoring; dynamic disks do not remove the need for physical capacity.
- Keep snapshots separate from backups. A snapshot on the same failing disk is not a backup.
- Do not automatically delete snapshots, browser profiles, model weights, or old VM disks to free space.
- If free space drops below the safety threshold, stop new provisioning and show the largest local categories.
- Backups must be user-controlled, integrity-checked and restorable.
- Never store API keys or host secrets inside a guest disk image by default.

## 5. Lazy start, idle sleep and lifecycle

**Create one durable PC per Bot; start it only when needed.**

Suggested per-PC states:
- **assigned:** PC ID and persistent disk are reserved for the Bot.
- **provisioning:** VM/guest setup is underway.
- **stopped:** PC exists, disk persists, VM is off.
- **starting / running:** guest agent and desktop are available.
- **idle:** no active turn/tool process/viewer; eligible for suspension.
- **suspending / suspended:** memory/state saved or guest shut down safely.
- **recovering:** host is reconciling VM/disk/guest agent state.
- **error:** safe reason and recovery action are available.
- **deleting:** user explicitly chose a keep/export/delete policy and deletion is underway.

### Idle policy

- Start the Bot's own PC when it needs computer tools or the user opens its desktop.
- Keep it awake while that Bot has an active turn, running guest process, active control session, or operation that cannot be safely paused.
- A pending user approval may permit the PC to suspend only after the tool operation has fully paused and its state is durably saved.
- After a configurable idle interval (provisional default 10 minutes), suspend or gracefully stop only that PC.
- Reconnect resumes the same PC and persistent disk.
- Do not use a single user-level idle timer to suspend all Bot PCs together.
- Let the user choose “keep this PC awake” for a specific Bot, with a visible resource warning.

## 6. First-run installer checklist

1. Detect Windows version, edition, architecture, CPU virtualization support, RAM and free disk.
2. Explain that Windows 11 x64 Home and Pro are the first targets; Windows ARM is experimental.
3. Detect Hyper-V/VBS/Memory Integrity and installed hypervisors; do not change security settings automatically.
4. Check whether a compatible local hypervisor is installed and supported.
5. Explain when admin approval/reboot is needed for hypervisor drivers or host-only networking.
6. Ask for consent before installing drivers, enabling optional Windows features, creating virtual switches, or changing firewall rules.
7. Verify the hypervisor version and management CLI.
8. Download or import the signed guest image; verify checksum/signature and license.
9. Create the host-only network and test host-to-guest connectivity.
10. Create the local app service, guest agent, and local model runtime; bind model API to loopback by default.
11. Show model download sizes and allow user to choose a storage location.
12. Create a unique PC record and persistent disk for every agent Bot; keep each VM independently stoppable.
13. Configure guest CPU/RAM/disk limits and per-PC idle policy.
14. Verify the viewer can connect to the correct Bot PC.
15. Run two-PC isolation checks before marking setup complete.
16. Show the exact offline/local/cloud capabilities available on this hardware.

### Permissions and safety

- Do not run the full app as Administrator just because the hypervisor installer needs elevation.
- Separate elevated setup operations from normal app runtime.
- Never disable Defender, firewall, Secure Boot, VBS, Memory Integrity, or Windows updates to improve performance without a clear, user-approved and safe reason.
- Do not expose guest management, VNC, QMP, VBoxManage or VM control ports to the public internet.
- Use a host-only private network and authenticated guest identities.

## 7. Offline-after-setup feasibility

After the initial installer, hypervisor, guest image, model weights, browser binaries, and optional speech/connector packages are downloaded and verified:

- App UI, local SQLite, Bot roster, chats, tasks, routines, memory and task board work offline.
- Each Bot PC boots from its own local disk.
- Local model inference uses the host-side Ollama/llama.cpp service without internet.
- Browser automation can control local pages and files; public websites require internet.
- Bot-to-Bot messages use the local host broker.
- Desktop viewers connect over loopback/host-only network.
- Local MCP servers, skills and document parsing work if their packages/assets are installed.
- Local voice works if local audio models and device support are installed.
- Hosted connectors, remote search, cloud models, cloud voice and remote computers are unavailable.
- Updates can be installed from a signed offline package; automatic online update checks must not run in Local Only mode.

A network-level offline test is required; hiding cloud settings is not sufficient. The app must demonstrate zero external requests in Local Only.

## 8. Upgrade, rollback and recovery plan

### Application update

- Stage the new application build separately.
- Back up SQLite DB and WAL/SHM safely while the app is quiesced.
- Preserve environment configuration, protected key-store references, settings, chats, memory, tasks, skills, local files, model files, Bot PC records, VM disks, browser profiles and snapshots.
- Run schema migrations transactionally with a verified backup.
- Start the updated server and run local health checks before switching traffic.
- If the app update fails, roll back the application binaries; do not automatically roll back or delete VM disks.
- If a DB schema migration cannot be reversed, restore the verified DB backup only after preserving the failed copy for diagnosis.

### Guest image update

- Keep the old guest disk snapshot or verified backup.
- Update one Bot PC at a time.
- Verify guest-agent heartbeat, desktop, browser, file access, model connectivity and viewer.
- If the guest update fails, restore only that Bot's PC; sibling PCs remain untouched.
- Never update every Bot guest at once without an explicit owner-approved maintenance window.

### Hypervisor update

- Keep VM disks independent from the hypervisor install.
- Verify compatibility before updating.
- Do not upgrade hypervisor and guest image in the same operation.
- If the hypervisor upgrade breaks startup, keep all disks and provide a supported recovery path; do not recreate blank VMs over the existing disks.

### Recovery tests

- App crash while a VM is running.
- Host reboot with multiple stopped/running Bot PCs.
- Power loss during guest disk write.
- Disk full during model download.
- Disk full during VM snapshot.
- Guest agent offline while VM remains running.
- Hypervisor CLI missing or version mismatch.
- One VM fails to boot while other Bot PCs remain healthy.
- App update fails after DB migration starts.
- Restore a single Bot PC from backup without touching others.

## 9. Acceptance matrix

| Test | Entry | Recommended | High capacity |
| --- | --- | --- | --- |
| App + SQLite + one Bot PC | Must work | Must work | Must work |
| Two independent Bot PCs provisioned | Persist both; only one active may be practical | Both active target | Both active |
| Four Bot PCs provisioned | Must retain four separate IDs/disks if disk capacity allows | Must retain all; 2–3 active target | 4 active target |
| Local model | Small CPU model; latency may be high | 7B/8B quantized class subject to benchmark | Larger model subject to VRAM/RAM benchmark |
| Viewer reconnect | One viewer at a time target | Multiple viewers | Multiple viewers |
| WAN disconnected after setup | All local features continue | All local features continue | All local features continue |
| Low disk/RAM handling | Block new VM starts before host becomes unstable | Same | Same |
| Data-safe update/rollback | Must preserve chats, keys and disks | Same | Same |

No tier is accepted until measured boot time, idle RAM, peak RAM, model memory, disk growth, viewer latency, and multi-Bot stability are recorded on a named Windows build and hardware profile.

## 10. Open questions before implementation

1. What is the initial supported guest OS image and desktop environment?
2. Is VirtualBox 7.2 the default for both Home and Pro, with Hyper-V as an optional Pro backend?
3. How much disk should be reserved per Bot PC by default (40 GB initial maximum is a proposal)?
4. What host memory reserve and concurrency limits are safe on each tier?
5. Should the installer include a small default model or let the user download/select models after install?
6. Which local speech models are small enough for entry hardware?
7. How should users relocate model storage and Bot PC disks to another drive?
8. How will the app handle multiple hypervisors installed or active at once?
9. What are the supported host/guest architecture combinations for Windows ARM?
10. What backup destination and retention defaults preserve every Bot PC without consuming all disk space?

## 11. Official sources checked on 2026-12-02

- [Microsoft Windows 11 hardware requirements](https://learn.microsoft.com/en-us/windows/whats-new/windows-11-requirements) — host CPU/RAM/storage minimums and VM requirements.
- [Microsoft Hyper-V installation requirements](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/get-started/install-hyper-v) — Pro/Enterprise requirement, SLAT, VM Monitor Mode, 4 GB minimum, Home excluded.
- [Microsoft Hyper-V hardware requirements](https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/host-hardware-requirements) — VT-x/AMD-V, DEP/NX, SLAT and memory.
- [Microsoft Windows 10 end-of-support](https://www.microsoft.com/en-us/windows/end-of-support) — Windows 10 support ended October 14, 2025.
- [Oracle VirtualBox 7.2 installation](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/installation.html) — Windows x64 host support and Windows ARM experimental status.
- [Oracle VirtualBox host/guest combinations](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/Introduction.html) — supported host and guest architectures.
- [Oracle VirtualBox VM creation and memory guidance](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/create-vm.html) — guest memory is taken from the host; allocate only what the host can spare.
- [Ollama Windows installation guide](https://github.com/ollama/ollama/blob/main/docs/windows.mdx) — Windows Home/Pro support, GPU driver paths, installer and model disk needs.

## Verification performed

- Reviewed current Windows, Hyper-V, VirtualBox and Ollama vendor documentation.
- Combined the per-Bot PC requirement with local model and multi-VM resource planning.
- All hardware tiers, VM allocations and disk estimates are proposals pending actual POC measurements.
- No installer, driver, hypervisor, model, VM, or updater was installed or changed; no benchmarks were run.
