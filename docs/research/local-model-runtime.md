# Local model runtime and capability benchmark plan

**Status:** Research/design proposal (Task N, P1)  
**Research checked:** 2026-12-02  
**Repository baseline reviewed:** main  
**Scope:** Research and benchmark design only. No models were downloaded, no runtime installed, and no dependencies or application code changed.

## Executive recommendation

Use **Ollama as the default first local-runtime adapter** for Windows users, with **llama.cpp as the advanced/low-level alternative**. Keep the model-provider interface generic so the app can add GPT4All or other runtimes later without coupling the agent loop to one server.

Run local inference as a host-side service by default to avoid copying large model weights into every Bot VM. Each Bot still has its own independent PC, disk, browser profile, processes and tools. The host model router receives Bot-scoped requests and must never mix conversations, tool results, files or memory between Bots.

Do not select a single local model for every task. Maintain model-level capabilities and route fast chat, coding, reasoning, vision, embeddings, reranking and speech to models that have actually passed the relevant tests.

The benchmark below is a reproducible plan, not a claim that a particular model has already been measured on the user's PC.

## 1. Current repository baseline

- Current main sends chat and reasoning requests to the hosted xAI Responses API.
- XAI_API_KEY is required by the current environment configuration.
- XAI_MODEL is a global model setting; Bots store reasoning-effort preferences but do not have a provider-neutral model registry.
- Conversation compaction/summarization also calls xAI.
- Voice input/output currently uses xAI realtime/speech endpoints.
- No Ollama, llama.cpp, GPT4All or other local inference adapter is integrated in current main.
- No local model download manager, model manifest, local runtime health monitor or offline model fallback is present in the current main path.

This means Full Local Mode is not available in current main merely by adding an Ollama installation. The model client, compaction, voice, startup requirements, routing and offline tests all need separate approved work.

## 2. Runtime comparison

| Runtime | License / distribution | Windows support | API and model handling | Recommendation |
| --- | --- | --- | --- | --- |
| **Ollama** | MIT code; model weights have separate licenses | Native Windows app for Home/Pro; CPU and supported NVIDIA/AMD GPU paths | Local HTTP API, model library/pull, process/service lifecycle; OpenAI-compatible endpoint for supported requests | **Default first adapter**: easiest local onboarding and model management. |
| **llama.cpp / llama-server** | MIT code; model weights have separate licenses | Windows builds and CMake build; CPU, CUDA, Vulkan and other backend support depends on build | GGUF models, direct server process, OpenAI-compatible chat endpoint; more control over quantization and hardware | **Advanced adapter/fallback** for users needing lower-level control. |
| **GPT4All** | MIT repository; verify exact bundled components/models | Windows desktop app and local runtime | Local model library and local API server | Optional evaluation candidate; do not make it a required dependency before API/process supervision tests. |
| **LM Studio** | Proprietary desktop application; not a redistributable open-source dependency | Windows desktop app | Local model management and OpenAI-compatible local server | Optional user-installed runtime only; do not bundle or require it. |
| **vLLM** | Open-source project; inspect version and transitive licenses | Does not support native Windows; WSL/Linux deployment required | High-throughput serving, continuous batching and multi-GPU support | Not a P0 Windows desktop default; consider only for a separate Linux/server deployment. |
| **LocalAI** | Open-source multi-backend server; verify exact release/license tree | Commonly deployed via containers/WSL on Windows | OpenAI-compatible APIs and multiple model backends | Later alternative; adds more services and configuration than needed for first local release. |

### Ollama

Strengths:
- Native Windows installer for Windows 10 22H2+ Home/Pro; Windows 11 should be the primary supported host.
- Simple local HTTP API and CLI.
- Model downloads and local model lifecycle are integrated.
- CPU inference is possible; supported GPU acceleration depends on exact driver/GPU/backend.
- Local API is suitable for a host-side provider adapter.

Caveats:
- Ollama's local API is not a security boundary; default local service should remain loopback-only.
- Model weights are separate artifacts with their own licenses, usage conditions and provenance.
- Model file size is not the same as runtime RAM/VRAM requirement.
- A model being listed in Ollama does not prove it supports tool calling, JSON mode, vision or the required context length.
- Large model downloads can consume tens or hundreds of GB.

Recommendation: default for the first POC. Run on the host, bind to loopback, and route through the app's authenticated local model adapter.

### llama.cpp

Strengths:
- Direct control over GGUF files, quantization, CPU/GPU offload, context and server parameters.
- Windows builds and multiple hardware backends.
- llama-server exposes an OpenAI-compatible HTTP interface for supported chat requests.
- Good fit for advanced users and predictable pinned model files.

Caveats:
- More configuration and hardware-specific build/runtime troubleshooting.
- GPU support depends on the exact binary/build flags and installed drivers.
- The app must supervise process startup, model load, health, crash recovery and disk lifecycle.
- Different GGUF quantizations can change quality, memory and speed materially.

Recommendation: second adapter after Ollama, or a first-choice backend for advanced users who explicitly choose it.

### GPT4All, LM Studio, vLLM and LocalAI

- GPT4All is a useful local-runtime candidate with a permissive code license, but needs a headless Windows service, API stability, model catalog and multi-Bot concurrency evaluation before becoming a built-in default.
- LM Studio can expose a local API but is proprietary. It may be supported as a user-installed external runtime; do not bundle its app or treat it as the open-source default.
- vLLM is aimed at Linux/CUDA-class serving and does not support native Windows. WSL adds setup and compatibility complexity, so it should not block Windows Local Mode.
- LocalAI offers a broader API surface but adds a container/service stack. Revisit only if Ollama and llama.cpp fail a measured requirement.

## 3. Model capability groups

Do not assume one model is best at every task. Each exact model artifact must have a capability record and benchmark result.

| Task | Required capabilities | Candidate families to evaluate | Important caveats |
| --- | --- | --- | --- |
| Fast chat | Text, stable streaming, low memory/latency | Small Qwen, Gemma or Llama instruct variants | Small models may be weaker at long plans and complex tool use. |
| General assistant | Text, long-enough context, structured output | Mid-size Qwen, Gemma or Llama instruct variants | Context claims must be tested with actual runtime memory. |
| Coding | Code generation, repository reasoning, tool calling | Qwen Coder family, DeepSeek distilled coder/reasoning variants, suitable Llama instruct models | Measure test-passing code changes and tool-call reliability, not only benchmark scores. |
| Reasoning/planning | Multi-step reasoning, sufficient output budget | DeepSeek-R1 distilled variants, Qwen reasoning-capable variants | Reasoning models may generate long outputs and be slower; tool use must be tested separately. |
| Vision | Image input, OCR/chart/screenshot understanding | Gemma vision variants, Qwen vision-capable variants, other locally supported VLMs | A text-only model is never an acceptable fallback for an image request. |
| Embeddings | Embedding output and stable vector dimensions | Nomic Embed, BGE, Qwen embedding variants | Embedding dimensions/tokenizer must remain consistent for a given vector index. |
| Reranking | Reranker score/output contract | BGE reranker and other supported local rerankers | Not interchangeable with chat or embedding models. |
| Speech-to-text | Audio input, language support, transcription | whisper.cpp or sherpa-onnx model families | Separate from text chat runtime; benchmark WER and latency. |
| Text-to-speech | Audio output, voice/language support | sherpa-onnx-supported TTS models | Voice assets have separate licenses; measure intelligibility and latency. |

### Candidate model families for the first POC

The following are examples to shortlist, not an endorsement of a specific mutable tag:
- Qwen3.5 instruct/vision variants for general chat and multimodal tests.
- Qwen coder variants for code/tool workflows.
- DeepSeek-R1 distilled sizes for reasoning tests.
- Gemma 3 variants for compact vision/general assistant tests.
- Nomic Embed Text or BGE variants for local embeddings.
- whisper.cpp / sherpa-onnx models for speech, tracked as separate assets.

The exact model ID, quantization, context setting, model-card URL, checksum, license and download size must be pinned in the test report. Model names and tags can change; never auto-update weights during an app update.

## 4. Model size and hardware planning

The following size bands are planning categories, not exact RAM/VRAM promises:

| Class | Typical use | Approximate model-file range | Hardware notes |
| --- | --- | --- | --- |
| 1B–4B | Entry chat, simple classification, short summaries | Roughly 1–4 GB for common quantizations | Can run on CPU/16 GB host, but quality and speed vary. |
| 7B–9B | General assistant, light coding, some vision variants | Roughly 4–8 GB | 16–32 GB host; GPU acceleration helps. |
| 12B–14B | Better general/coding/reasoning trade-off | Roughly 8–12+ GB | 32 GB host is more comfortable; 8–12 GB VRAM may still require partial CPU offload. |
| 27B–32B | Stronger coding/reasoning, larger context | Roughly 16–24+ GB | 64 GB host and 16–24 GB VRAM class is a more realistic starting point. |
| 70B+ | High-quality local tasks | Tens of GB to 100+ GB | Workstation-class RAM/VRAM and storage; not a default Windows desktop target. |

These ranges refer to quantized model files only. Runtime memory additionally includes:
- KV cache, which grows with context length and concurrent sequences.
- Runtime buffers, graph/workspace and tokenizer overhead.
- Vision/audio encoder weights and image/audio token buffers.
- GPU offload and CPU-resident layers.
- Concurrent requests from multiple Bots.
- OS, app, guest VMs and browser processes.

Never promise that a model runs in a given VRAM amount based only on its download size. Measure peak host RAM, committed memory, GPU VRAM and disk during the full task.

### Recommended architecture for model sharing

- Keep each Bot's PC independent.
- Run one local model service on the host by default.
- The host model router receives a Bot ID and canonical request; the Bot ID is used for policy, quotas and telemetry only, not as a way to expose other Bot state.
- Model service receives only the current request/context required for inference.
- Do not mount Bot PC files into the model runtime.
- Do not expose the model server directly to the LAN or guest network.
- If multiple Bots send concurrent requests, use a bounded queue and concurrency limit to avoid host memory exhaustion.
- Per-Bot runtime isolation may be added later if a measured security/performance need justifies the extra model duplication.

## 5. Reproducible benchmark plan

### Environment capture

Every run records:
- Windows edition/build and architecture.
- CPU model, physical/logical cores and power mode.
- RAM size and available memory at start.
- GPU model, VRAM, driver and backend.
- SSD type, free disk and model directory.
- Runtime name/version and exact launch parameters.
- Model repository, exact tag/revision, quantization and SHA/checksum.
- Context length, max output tokens, batch/concurrency, temperature and sampling settings.
- Number of active Bot PCs and concurrent model requests.
- Whether the WAN is disconnected.
- App commit and benchmark harness commit.

### Workload suite

| Suite | Test set | Measures |
| --- | --- | --- |
| Fast chat | 30 short prompts across common topics | Time to first token, tokens/sec, p50/p95 latency, answer completeness |
| General assistant | 30 multi-turn synthetic conversations | Context retention, instruction following, consistency, latency |
| Coding | 20 synthetic repo tasks with unit tests | Patch correctness, test pass rate, valid tool calls, time to solution |
| Reasoning | 30 deterministic logic/math/planning tasks | Exact answer rate, reasoning completion, refusal/error rate, latency |
| Tool calling | 50 structured tool-call tasks | Valid schema rate, correct tool/name/arguments, duplicate-call rate |
| JSON/structured output | 50 schema-constrained prompts | Parse success, schema validity, field correctness |
| Vision | 30 synthetic screenshots/charts/doc images | OCR accuracy, chart understanding, visual question accuracy |
| Embeddings | Synthetic document corpus and query set | Recall@k, precision@k, vector consistency, throughput |
| Reranking | Same corpus with known relevant docs | NDCG/MRR, latency and memory |
| Concurrency | 1, 2 and 4 Bot requests simultaneously | Throughput, p95 latency, peak RAM/VRAM, queue wait, failure rate |
| Offline | WAN disconnected after model download | Successful load/inference and zero external network requests |
| Recovery | Kill runtime during load/generation | Restart time, model integrity, request recovery behavior |

Do not use personal chat history, private code repositories, real credentials or private documents in benchmark prompts. Use synthetic data.

### Required metrics

- Model download size and on-disk footprint.
- Cold-start model load time.
- Time to first token.
- Prompt processing tokens/sec.
- Generation tokens/sec.
- p50 and p95 end-to-end latency.
- Peak process RAM and total host committed memory.
- Peak GPU VRAM and GPU utilization.
- CPU utilization and temperature/throttling where available.
- Concurrent request throughput and queue wait.
- Tool-call success rate and duplicate/invalid call rate.
- JSON schema pass rate.
- Vision/OCR accuracy and embedding retrieval quality.
- Crash/restart behavior.
- Offline network egress count.

### No arbitrary benchmark winner

Choose the default based on task-specific results and user hardware. A model with faster tokens/sec but poor tool-call accuracy may be worse for an autonomous Bot. A large reasoning model may be inappropriate for quick chat. The UI should expose quality/speed trade-offs.

## 6. Runtime integration requirements

### Common local provider interface

- Discover installed runtimes and model IDs.
- Start/stop/restart runtime through a supervised process/service manager.
- Health-check runtime and exact model readiness.
- Report model load progress and resource estimate.
- Stream tokens and tool calls into the canonical model-router layer.
- Normalize usage/latency and runtime errors.
- Keep the endpoint loopback-only; do not expose raw unauthenticated model API to LAN.
- Keep model files in a user-selected persistent directory outside the application install directory.
- Verify model manifest/checksum and record exact license/provenance.
- Do not automatically download a model when a Bot asks for one; show size, license and explicit install action.
- Do not automatically delete model weights during application updates.
- If runtime/model is missing, report it; never silently switch to a cloud provider in Local Only mode.

### Security

- Ollama's local API is a trusted local endpoint, not a security boundary; keep it on loopback and put an authenticated host adapter in front.
- llama-server should bind to loopback/private host interface only.
- Do not pass provider keys or host environment variables to model processes.
- Do not allow model-generated text to select arbitrary model files or runtime command-line arguments.
- Limit model process memory, CPU, concurrency and disk downloads.
- Verify model source and license before install.
- Treat model output as untrusted and enforce tool policy independently.
- Local model inference must not create hidden telemetry or cloud fallback requests.

## 7. Recommended first runtime/model configuration

### Runtime

1. Ollama on Windows 11 x64 as the default simple path.
2. llama.cpp server as an optional advanced path.
3. GPT4All or LM Studio only as optional external runtimes after compatibility testing.
4. vLLM excluded from the Windows desktop P0 path due no native Windows support.

### Initial model profiles

- **Entry fast chat:** compact 1B–4B instruct model; context cap tuned for 16 GB machines.
- **General assistant:** 7B–9B instruct model where RAM/VRAM supports it.
- **Coding:** coder-specific model if its tool-call and repository-task scores beat the general model.
- **Reasoning:** distilled reasoning model with output budget and latency cap.
- **Vision:** separate vision-capable model; never route image requests to text-only model.
- **Embeddings:** a dedicated embedding model with fixed dimensions; do not mix vectors from incompatible models.
- **Speech:** sherpa-onnx/whisper.cpp separate local components from Task C.

All default model tags must be pinned and verified with exact model-card/license metadata. User can choose different models and storage locations.

## 8. Acceptance criteria

- Ollama installs and runs on supported Windows 11 Home and Pro without requiring an account or paid API.
- A local model can be downloaded once, loaded, stopped, restarted and used with WAN disconnected.
- The model API is bound to loopback and cannot be reached directly from Bot guests or LAN clients.
- Host router can serve requests from multiple Bot PCs without sharing their histories or tool results.
- Each task profile selects only a model with required capabilities.
- Tool-call and JSON reliability tests pass the defined thresholds selected after baseline runs.
- Vision tasks preserve image data and use a vision-capable model.
- Embedding vectors retain model/dimension metadata and are not mixed across model changes.
- Local model service crash is detected; recovery does not trigger cloud fallback.
- 1/2/4 concurrent Bot workloads are measured and bounded by host resource policy.
- Model files survive app updates and are not silently removed or re-downloaded.
- Model license/provenance is recorded before install; model weights are not assumed to share the runtime code license.
- Offline test records zero external network requests during inference.

## 9. Official sources checked on 2026-12-02

- [Ollama repository](https://github.com/ollama/ollama) — MIT codebase.
- [Ollama Windows installation](https://github.com/ollama/ollama/blob/main/docs/windows.mdx) — Windows Home/Pro, GPU paths and local runtime.
- [Ollama API documentation](https://github.com/ollama/ollama/blob/main/docs/api.md) — local HTTP API.
- [Ollama model library](https://ollama.com/library) — model IDs, modalities, context and download sizes; exact model licenses require model-card review.
- [llama.cpp repository](https://github.com/ggml-org/llama.cpp) — MIT, GGUF, Windows builds and supported backends.
- [llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) — local server and OpenAI-compatible endpoints.
- [GPT4All repository](https://github.com/nomic-ai/gpt4all) — MIT codebase and local runtime.
- [LM Studio local server documentation](https://lmstudio.ai/docs/app/api) — local API server; proprietary desktop app.
- [vLLM Windows installation note](https://docs.vllm.ai/en/stable/getting_started/installation/gpu/) — no native Windows support; WSL/Linux route.
- [LocalAI repository](https://github.com/mudler/LocalAI) — multi-backend local API server.
- [Qwen model catalog](https://ollama.com/library/qwen3.5) — candidate general/vision family.
- [Gemma 3 catalog](https://ollama.com/library/gemma3) — candidate vision family.
- [DeepSeek R1 catalog](https://ollama.com/library/deepseek-r1) — candidate reasoning family.
- [Qwen Coder catalog](https://ollama.com/library/qwen3-coder) — candidate coding family.
- [Nomic Embed Text catalog](https://ollama.com/library/nomic-embed-text) — candidate embedding family.
- [Task C dependency audit](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/20) — offline speech and document processing candidates.
- [Task H Windows hardware feasibility](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/25) — host/VM resource planning.

## Verification performed

- Reviewed official runtime installation/API documentation and model catalogs.
- Compared Windows compatibility, API surface, license boundaries, process management and offline behavior.
- Designed a reproducible task-specific benchmark suite; no models were downloaded and no benchmark results are claimed.
- No runtime, dependency, model, or application code was installed or changed.
