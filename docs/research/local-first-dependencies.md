# Local-first dependency and open-source project audit

**Status:** Research/design proposal (Task C, P0)  
**Research checked:** 2026-12-02  
**Repository baseline reviewed:** `main`  
**Scope:** Research only. No dependencies were installed, upgraded, copied, or added.

## Executive recommendation

Reuse maintained projects where they fit, but do not add a large dependency stack before the per-Bot PC architecture and security boundaries are approved.

Recommended shortlist:

| Capability | First candidate | Alternative / supporting project | Recommendation |
| --- | --- | --- | --- |
| Local model runtime | [Ollama](https://github.com/ollama/ollama) | [llama.cpp](https://github.com/ggml-org/llama.cpp) | Ollama is the easiest Windows local-service integration; llama.cpp is a strong lower-level and OpenAI-compatible server option. Model-weight licenses are separate. |
| VM lifecycle | [VirtualBox](https://www.virtualbox.org/) / [VMware Workstation](https://www.vmware.com/products/desktop-hypervisor/workstation-and-fusion) / Hyper-V / QEMU | See [Task B VM backend comparison](local-vm-backends.md) | Do not introduce another orchestration framework before choosing the backend. Keep the adapter provider-neutral. |
| Desktop viewer | [noVNC](https://github.com/novnc/noVNC) | [Apache Guacamole](https://guacamole.apache.org/) | Keep the already-integrated noVNC client and build an authenticated local relay to each Bot PC. Evaluate Guacamole only if multi-protocol RDP/SSH access is needed. |
| Browser automation | [Playwright](https://github.com/microsoft/playwright) | Puppeteer (not shortlisted for now) | Reuse the existing Playwright package for DOM-aware browser tasks inside the Bot's own PC; keep desktop-control tools separate. |
| Local MCP | [Official MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | Individual curated MCP servers | Use the SDK as protocol plumbing, not as a trust/sandbox layer or a pre-vetted connector catalog. |
| Offline speech | [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | sherpa-onnx is the broad ASR/TTS candidate; whisper.cpp is a simpler offline transcription option. Model licenses remain separate. |
| Document extraction | [Docling](https://github.com/docling-project/docling) | [MarkItDown](https://github.com/microsoft/markitdown), [Apache Tika](https://tika.apache.org/) | Docling for richer local PDF/OCR/layout work; MarkItDown for lightweight conversion; Tika for broad Java-based extraction. |

**Important product boundary:** local inference and connectors are useful only if the Bot can access them without crossing into another Bot's PC. The preferred place for Bot-specific browser profiles, skills, document parsing, and MCP processes is inside that Bot's own isolated guest. Shared host services should expose narrow authenticated APIs, not broad host filesystem or process access.

## 1. Current repository baseline

The current project already contains useful pieces:

- `web/package.json` includes `@novnc/novnc ^1.7.0` as a runtime dependency.
- `web/package.json` includes `playwright ^1.65.0` as a development dependency.
- `web/src/components/ComputerViewer.tsx` imports noVNC and connects to the authenticated app WebSocket route `/api/bots/:id/screen`.
- `server/src/vnc.ts` implements a custom authenticated WebSocket/VNC relay; the server handles the upstream VNC password.
- `server/src/agent/tools.ts` currently uses Orgo screen operations and shell-launched Chrome for screenshots, clicks, typing, browser navigation, file saving, and shell commands.
- `server/src/composio.ts` uses hosted Composio services for app catalog, OAuth connections, tool execution, and triggers.
- `server/package.json` does not currently include Ollama, llama.cpp, the MCP TypeScript SDK, sherpa-onnx, Docling, or MarkItDown.
- The main model client is xAI-hosted; current architecture does not yet include local model inference.

This means noVNC and Playwright are not greenfield choices. The larger gap is that the desktop and browser currently live in the shared Orgo computer, not in an independent local PC per Bot.

## 2. Candidate assessment

### A. Local model inference

#### Ollama — first integration candidate

Repository: [ollama/ollama](https://github.com/ollama/ollama)  
License: MIT for the Ollama codebase.  
Windows: official native Windows app supports Windows 10 22H2 or newer, Home or Pro, with NVIDIA and supported AMD GPU paths.  
Local API: by default, `http://localhost:11434`.  
Integration: run as a local service and call its HTTP API from the host controller or a Bot PC service.

Strengths:
- Simple install and service lifecycle for Windows users.
- CLI and local API are already widely integrated by local AI tools.
- No hosted account is needed to run downloaded local models.
- The Windows installer can be installed per-user without requiring administrator rights according to its Windows guide.
- MIT code license is permissive.

Caveats:
- Model weights have their own licenses and acceptable-use terms; Ollama's MIT code license does not make every model unrestricted.
- Local inference still consumes RAM, VRAM, disk, and power.
- Do not assume a model is suitable for agent tool calls just because it loads; evaluate structured output, tool-call reliability, context length, vision, and latency.
- The default local API should remain loopback-only. Do not expose it on the LAN without explicit authentication and access controls.
- The Ollama app/service belongs to the host or a Bot PC according to the intended resource-sharing model; a shared host model service must not allow one Bot to inspect another Bot's prompts or files.

Recommendation: make Ollama the easiest local runtime adapter, but keep the provider interface generic so the router can also call llama.cpp or another local service.

#### llama.cpp — lower-level alternative

Repository: [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp)  
License: MIT for the core repository; inspect third-party notices and model licenses separately.  
Windows: provides Windows builds and can be built with CMake.  
Server: `llama-server` can listen on loopback and exposes OpenAI-compatible endpoints.

Strengths:
- Fine control over model files, quantization, CPU/GPU backends, context, and server configuration.
- OpenAI-compatible API makes it useful as a local provider adapter.
- A good fallback when a specific GGUF model or low-level performance setting is needed.

Caveats:
- More setup and model-management work than Ollama.
- GPU acceleration depends on matching binaries, drivers, and hardware backend.
- The application must supervise the process, health-check model loading, and safely manage model downloads/storage.

Recommendation: support as an optional advanced backend or second adapter; do not duplicate model downloading and process management in the application if Ollama already covers the user's case.

### B. VM lifecycle

Task B separately compares VirtualBox, VMware Workstation, Hyper-V, and QEMU/WHPX. Reuse that work rather than bringing in Vagrant, Docker, or a second VM controller before the hypervisor is selected.

Requirements that apply regardless of backend:
- One real VM and persistent disk per Bot.
- Durable ownership and idempotent lifecycle operations.
- Host-only/private management network and authenticated guest agent.
- Per-PC health, backups, restore, viewer, and resource limits.
- No shared guest OS or container as a substitute for independent PCs.

Vagrant is not recommended as the runtime control plane for this product at this stage: it adds another configuration/state layer on top of the hypervisor, while the app already needs its own per-Bot lifecycle registry, disk ownership, health, and recovery semantics. It may still be useful in developer test fixtures.

### C. Desktop streaming and control

#### noVNC — reuse the existing frontend client

Repository: [novnc/noVNC](https://github.com/novnc/noVNC)  
License: MPL-2.0 for core JavaScript; HTML/CSS/assets have additional licenses noted in the repository license file.  
Role: browser-based HTML5 VNC client; noVNC is a client, not a VM manager or VNC server.

Strengths:
- Already used in the current frontend.
- Browser-based viewer, no browser plugin, mobile browser support.
- Supports VNC encodings, scaling, resize behavior, clipboard, and control modes.
- Can connect to VNC servers that support WebSockets or through a WebSocket-to-TCP proxy.

Caveats:
- A guest VNC server and secure WebSocket path are still required.
- The companion `websockify` project is LGPL-3.0; review its license separately if using or bundling it.
- noVNC's default protocol support does not itself provide user authentication, per-Bot authorization, or a security boundary.
- Current server-side watch-mode filtering is valuable; preserve it and enforce authorization before connecting to the selected Bot PC.
- The current noVNC assets include files under multiple licenses; retain the upstream license and notices when distributing.

Recommendation: keep noVNC, change only the upstream target from the shared Orgo screen to the Bot-owned PC viewer endpoint after the PC abstraction is ready. Keep the relay authenticated and private; never expose raw VNC/RFB ports to the LAN or internet.

#### Apache Guacamole — alternative gateway

Project: [Apache Guacamole](https://guacamole.apache.org/)  
License: Apache-2.0.  
Role: HTML5 clientless remote desktop gateway for VNC, RDP, and SSH.

Strengths:
- Provides a broader protocol gateway than VNC-only noVNC.
- Browser client and documented integration APIs.
- Could simplify supporting Windows guests through RDP as well as Linux VNC.

Caveats:
- Adds a Java web application and native `guacd` service, plus connection configuration and another service to patch and supervise.
- It is a gateway, not a VM lifecycle manager or per-Bot authorization database.
- Its broader protocol support is not currently needed if the target guest desktop is Linux and noVNC already works.

Recommendation: keep as a future alternative if RDP/SSH gateway needs justify the extra runtime. Do not add it alongside noVNC without a demonstrated use case.

### D. Browser automation

#### Playwright — reuse existing package

Repository: [microsoft/playwright](https://github.com/microsoft/playwright)  
License: Apache-2.0.  
Role: browser automation API for Chromium, Firefox, and WebKit; Node.js support and Windows browsers.

Strengths:
- The project already has Playwright in `web/package.json` as a development dependency.
- It provides DOM-aware navigation, locators, accessible roles, screenshots, downloads, and browser lifecycle operations.
- Browser contexts isolate cookies, local storage, and session state from other contexts.
- Persistent browser contexts can use a dedicated user-data directory for a Bot's saved profile.
- Useful for reliable website automation where DOM/accessibility semantics are available.

Caveats:
- A Playwright BrowserContext is not a PC, OS process boundary, or security sandbox. It cannot replace the per-Bot VM.
- Do not use a single host browser context for all Bots and claim they have independent PCs.
- Browser automation still needs approval gates for consequential actions such as sending, deleting, publishing, or changing external data.
- Browser content, page text, DOM, downloads, and screenshots are untrusted input; prompt injection must not override tool permissions.
- Browser binaries add disk space and must be pinned/updated with the Playwright version.

Recommendation: move Playwright into the appropriate runtime package only when a bounded browser-tool implementation is approved. Run the Bot's browser inside its own PC and keep the existing desktop interaction tools for tasks requiring pixel-level control.

### E. Local MCP and connector ecosystem

#### Official MCP TypeScript SDK

Repository: [modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk)  
Current stable line: v2 packages `@modelcontextprotocol/server` and `@modelcontextprotocol/client`; v2 implements the 2026-07-28 specification.  
License: the repository states Apache-2.0 for new contributions with existing code under MIT; inspect the exact package version and its included license files before redistribution.  
Integration: Node.js, stdio, Streamable HTTP, client/server libraries, and optional Hono middleware.

Strengths:
- Standard protocol for exposing tools, resources, and prompts to multiple model providers.
- Fits the existing Node/Hono server stack.
- Can run local stdio servers without a hosted connector platform.
- The v2 SDK includes Hono middleware and explicit host-header validation helpers.

Caveats:
- MCP is a protocol, not a vetted app marketplace. Each MCP server has its own license, provenance, dependencies, permissions, and security quality.
- A local stdio server runs as a child process with the same OS privileges as its parent by default; stdio is not a sandbox.
- A malicious or compromised server can read files, environment variables, credentials, and network resources available to that process.
- Tool names/descriptions are model-facing untrusted input and can contain prompt-injection/tool-poisoning attempts.
- HTTP transports require authentication, origin/host validation, and a narrow local bind address.
- The v1 SDK maintenance window is time-limited after the v2 stable release; prefer v2 for new integrations, after reviewing the migration guide.

Recommendation:
- Use the official SDK only as protocol plumbing.
- Run third-party MCP servers inside the relevant Bot PC or a separately sandboxed process with least-privilege file and network access.
- Never inherit the host application's full environment or all API keys into a connector process.
- Require per-server install consent, publisher/repository/version/license display, pinned versions, integrity checks, per-tool permissions, and reapproval when tool schemas change.
- Route consequential actions through the existing approval policy.
- Provide a local/offline badge only when the server and all required dependencies actually run locally.

### F. Offline speech

#### sherpa-onnx — broad local speech candidate

Repository: [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)  
License: Apache-2.0.  
Windows: x64 and ARM64 are listed as supported; the project provides multiple language bindings including JavaScript/Node-related examples.  
Capabilities: local speech-to-text, text-to-speech, VAD, diarization, speaker identification, enhancement, and more.

Strengths:
- Broad speech coverage in one maintained toolkit.
- Runs without internet access once model assets are present.
- Windows support and multiple language bindings.
- Apache-2.0 code license is compatible with permissive distribution, subject to included third-party notices.

Caveats:
- Model files are separately licensed; check each acoustic/TTS model and voice.
- Native binaries and ONNX Runtime packaging add platform-specific build/runtime complexity.
- Benchmark CPU/RAM/latency on typical Windows machines before selecting default models.
- Voice cloning or speaker features should be opt-in and governed by clear consent and model-license checks.

Recommendation: evaluate first for local voice and speech in Full Local Mode; keep remote xAI realtime as an optional cloud feature, not a requirement.

#### whisper.cpp — focused speech-to-text option

Repository: [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp)  
License: MIT.  
Windows: supports Windows builds and CPU inference; GPU acceleration depends on the build/backend.  
Capabilities: offline Whisper speech recognition, including command-line and C/C++ APIs.

Strengths:
- Smaller, focused transcription component.
- C/C++ implementation with limited runtime dependencies.
- Good fallback for local dictation/transcription if TTS is handled separately.

Caveats:
- It is primarily ASR, not a complete voice-call stack or TTS engine.
- Model files still need license review and disk/CPU benchmarking.
- Streaming microphone integration and audio device handling require app-level work.

Recommendation: use as an alternative if sherpa-onnx's model support or performance does not meet the dictation use case.

### G. Document extraction and OCR

#### Docling — richer local document pipeline

Repository: [docling-project/docling](https://github.com/docling-project/docling)  
License: MIT for the Docling codebase; individual models have separate licenses.  
Capabilities: PDF, DOCX, PPTX, XLSX, HTML, images, audio and other formats; layout-aware PDF parsing, tables, formulas, OCR, and Markdown/JSON export; supports local/air-gapped execution.

Strengths:
- Better fit for complex PDFs, scanned documents, tables, and layout-aware extraction.
- Explicit local execution capability.
- MIT code license and broad format coverage.
- Could support a local document-processing service shared through an authenticated API.

Caveats:
- Python-based with a larger dependency/model footprint than MarkItDown.
- OCR/layout models have separate licenses and may require sizable downloads.
- Not suitable to run in the main Node process; use a supervised worker/service.
- Treat parsed document text and embedded instructions as untrusted content.
- Test malformed PDFs, archive bombs, huge images, and parser timeouts in a restricted environment.

Recommendation: optional advanced document engine for local mode, run in a Bot PC or tightly sandboxed worker. Do not require it for basic text/office file reading.

#### MarkItDown — lightweight conversion

Repository: [microsoft/markitdown](https://github.com/microsoft/markitdown)  
License: MIT.  
Role: convert common documents and files into Markdown for LLM workflows.

Strengths:
- Lighter conceptual fit for straightforward extraction and Markdown conversion.
- Simple Python API and command-line workflow.
- Good for text-first office/document ingestion when advanced layout reconstruction is not needed.

Caveats:
- The project explicitly warns that conversion runs with the privileges of the current process and may access resources available to it.
- It is not designed for high-fidelity document rendering.
- Optional format support depends on installed extras and underlying parsers.

Recommendation: first lightweight converter for text extraction, but run on untrusted inputs with least privilege and explicit local file allowlists.

#### Apache Tika — broad extraction alternative

Project: [Apache Tika](https://tika.apache.org/)  
License: Apache-2.0.  
Role: Java toolkit for detecting and extracting text/metadata from many file formats.

Strengths:
- Broad format coverage and mature Java ecosystem.
- Useful as a standalone local extraction service if the project needs a generic file-type parser.

Caveats:
- Adds a Java runtime/service to a Node/Python application.
- More appropriate for a broad enterprise extraction requirement than a first MVP.
- OCR/layout reconstruction needs additional components and configuration.

Recommendation: retain as a fallback candidate if Docling/MarkItDown format coverage proves insufficient.

## 3. Recommended local-first stack

### First implementation candidates

1. **VMs:** VirtualBox base package as the first proof of concept; backend remains swappable (Task B).
2. **Model runtime:** Ollama for the simplest local service; llama.cpp for an advanced direct backend (Task N owns benchmark and model choices).
3. **Desktop:** existing noVNC client plus authenticated per-PC viewer relay; no new viewer framework initially.
4. **Browser:** existing Playwright package, moved into the correct runtime scope only after approval; run inside each Bot PC.
5. **MCP:** official MCP TypeScript SDK v2; no bulk-imported marketplace. Curate a small set of local servers and sandbox each.
6. **Speech:** sherpa-onnx as the first local speech proof of concept; whisper.cpp as an ASR alternative.
7. **Documents:** MarkItDown for basic conversion; Docling for complex PDFs/OCR after measuring install size and resource use.

### What should remain optional

- Apache Guacamole until RDP/SSH gateway support is needed.
- Apache Tika until file-type coverage requires a second parser.
- Direct QEMU/WHPX orchestration until the default hypervisor proof of concept is complete.
- Additional model runtimes until Ollama/llama.cpp coverage and performance are measured.

## 4. Security and supply-chain requirements

Every dependency and connector must pass the same review before inclusion:

- Confirm canonical upstream repository, maintainer/publisher identity, current license, release cadence, security policy, and recent activity.
- Pin exact versions and verify package signatures/checksums where provided.
- Generate and retain an SBOM for distributed application builds.
- Preserve license, copyright, and third-party notices; inspect licenses of bundled binaries, fonts, models, datasets, and assets separately.
- Avoid downloading arbitrary code at runtime from model output, tool output, or untrusted URLs.
- Do not auto-install third-party MCP servers without showing the exact package/repository, version, launch command, and permissions.
- Run parsers, MCP servers, browser automation, and guest agents with least privilege.
- Restrict file access to the current Bot's workspace and explicitly shared files.
- Deny guest-to-guest networking by default; use the host broker for Bot-to-Bot messages.
- Make outbound network access visible and configurable; Full Local Mode must not silently fall back to cloud.
- Use approval gates for consequential actions even when the tool itself is open-source.
- Treat websites, PDFs, documents, connector output, MCP tool descriptions, and model files as untrusted data.
- Do not bundle optional proprietary services or require accounts for core local features.

### License notes

- **MIT / Apache-2.0:** generally permissive, but preserve notices and review all transitive/bundled components.
- **MPL-2.0 (noVNC core):** file-level copyleft; modifications to MPL-covered files have source-availability obligations. Other assets carry their own licenses.
- **LGPL-3.0 (websockify):** separate copyleft obligations; avoid bundling it unless reviewed and needed.
- **GPLv3 (VirtualBox base):** separate from the Extension Pack; distribution can impose source and license obligations. Task B recommends base package only and a compliance review.
- **PUEL (VirtualBox Extension Pack):** do not bundle or redistribute without the required Oracle distribution permission.
- **Model and dataset licenses:** always separate from the runtime code license; maintain a model catalog with each model's license, usage restrictions, and provenance.

This document is an engineering shortlist, not legal advice. Before redistribution, review the exact versions and complete dependency tree with the project maintainer.

## 5. Integration plan after architecture approval

1. Complete the per-Bot PC architecture and select a VM backend.
2. Create the provider-neutral local service registry: service ID, Bot/PC scope, executable path, version, health, port, permissions, and restart policy.
3. Run Ollama or llama.cpp behind the local model-provider adapter; model-router work remains in Tasks D/E/N.
4. Switch viewer target to each Bot's PC while preserving existing noVNC frontend behavior and server-side watch/control authorization.
5. Add Playwright-based browser tools inside each guest; retain screenshot-based desktop control for non-DOM tasks.
6. Add MCP server management with explicit consent, provenance/license display, per-server capabilities, isolated execution, and approval integration.
7. Add sherpa-onnx/whisper.cpp only after a Windows audio POC validates device capture, latency, model size, and offline behavior.
8. Add MarkItDown first for basic document extraction; add Docling only for advanced PDF/OCR needs.
9. Build a local offline acceptance test proving no hidden remote API, OAuth, telemetry, or hosted connector dependency is used.

## 6. Acceptance tests for dependency selection

- Every candidate installs on a clean supported Windows environment and runs offline after its required binaries/models are downloaded.
- No required component needs a paid subscription, mandatory hosted control plane, or mandatory external account to run Full Local Mode.
- Two Bot PCs run separate browser profiles, local tool processes, MCP servers, and file areas with no cross-Bot access.
- noVNC can connect to each Bot PC through an authenticated host relay; a reconnect cannot switch to another Bot's display.
- Playwright browser contexts and persistent profile directories are scoped to one Bot; test cookies/local storage do not cross between Bot PCs.
- MCP tools are installed from pinned and reviewed sources, run with restricted filesystem/network permissions, and cannot access host secrets.
- Model API calls remain loopback/private by default; no local model endpoint is exposed to the LAN unintentionally.
- Speech models and document models have explicit licenses and offline asset manifests.
- Malformed files and untrusted MCP/browser content cannot escape the sandbox or bypass action approval.
- License notices and SBOM entries are present in packaged builds; no unreviewed Extension Pack or GPL/LGPL component is silently bundled.
- Resource usage (RAM, disk, CPU, startup time) is measured on representative hardware before enabling features by default.

## 7. Sources checked on 2026-12-02

- [Ollama repository](https://github.com/ollama/ollama) and [Windows installation guide](https://github.com/ollama/ollama/blob/main/docs/windows.mdx) — MIT code, native Windows app, local API and Windows support.
- [llama.cpp repository](https://github.com/ggml-org/llama.cpp), [license](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE), and [server documentation](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) — MIT code, Windows server, local HTTP API.
- [noVNC repository](https://github.com/novnc/noVNC), [license details](https://github.com/novnc/noVNC/blob/master/LICENSE.txt), and [websockify repository](https://github.com/novnc/websockify) — browser VNC client, MPL-2.0 core and separately licensed proxy.
- [Apache Guacamole](https://guacamole.apache.org/) — Apache-2.0 HTML5 gateway for VNC/RDP/SSH.
- [Playwright repository](https://github.com/microsoft/playwright), [browser contexts](https://playwright.dev/docs/browser-contexts), and [BrowserContext API](https://playwright.dev/docs/api/class-browsercontext) — Apache-2.0 browser automation and session isolation.
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) — official Node/TypeScript client/server SDK, v2 transports and Hono middleware.
- [MCP local server security](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/docs/2026-07-28/tutorials/security/local-server-security.mdx) and [security best practices](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/docs/2026-07-28/tutorials/security/security_best_practices.mdx) — local stdio trust boundary, sandboxing, permissions, and server provenance.
- [sherpa-onnx repository](https://github.com/k2-fsa/sherpa-onnx) — Apache-2.0, offline speech recognition/synthesis, Windows support.
- [whisper.cpp repository](https://github.com/ggml-org/whisper.cpp) — MIT offline speech recognition and Windows builds.
- [Docling repository](https://github.com/docling-project/docling) — MIT code, local document processing, PDF layout and OCR.
- [MarkItDown repository](https://github.com/microsoft/markitdown) and [license](https://github.com/microsoft/markitdown/blob/main/LICENSE) — MIT document-to-Markdown conversion and input-security warning.
- [Apache Tika downloads](https://tika.apache.org/download.html) — Apache-2.0 releases.

## Verification performed

- Inspected the current repository package manifests and source for computer tools, browser startup, viewer integration, Composio, and Orgo coupling.
- Reviewed official project documentation, license statements, platform support, and security guidance for the shortlist above.
- No dependency installation, version change, binary download, model download, or runtime test was performed.
- All recommendations remain subject to a Windows proof of concept, dependency-tree/SBOM review, model-license review, and owner approval.
