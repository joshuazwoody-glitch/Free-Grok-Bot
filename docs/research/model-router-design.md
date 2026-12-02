# Provider-neutral model router design

**Status:** Research/design proposal (Task E, P1)  
**Repository baseline reviewed:** `main` as of 2026-12-02  
**Related research:** Task D provider catalog (`docs/research/provider-catalog.md`, draft PR #21); PR #9 free-local-mode/API-pooling requirements; Task R context-safe failover specification (separate work item).  
**Scope:** Documentation only. No agent loop, provider runtime, settings UI, database schema, or dependencies changed.

## Executive recommendation

Build a provider-neutral router **between the agent loop and model APIs**, with explicit task profiles, a model capability registry, a quota/entitlement ledger, and provider adapters. The router should choose a compatible model before a request starts and only fail over when the failure is safe and the next provider preserves the required capabilities and policy.

The router must not treat “OpenAI-compatible” as “identical.” Providers differ in endpoints, streaming events, tool-call formats, reasoning metadata, context limits, vision/audio support, quota scopes, and privacy terms.

Core rules:

1. One canonical internal conversation/tool-call representation; provider-specific request/response objects live only inside adapters.
2. Task-aware selection based on explicit capabilities, user policy, privacy, region, context, quota, and model preference.
3. Strict free-only mode that fails closed and never silently uses paid capacity.
4. Bounded retries, `Retry-After` handling, cooldowns, and circuit breakers.
5. Context-safe failover that never repeats a completed tool action or drops images/tool results silently.
6. Local model inference as the final fallback for Full Local Mode and offline operation.
7. Every route/attempt is explainable and auditable without logging prompts, secrets, or private reasoning.

## 1. Current repository behavior and gaps

### Current model path

- `server/src/agent/loop.ts` constructs one module-level OpenAI SDK client with `env.xaiKey`, `baseURL: https://api.x.ai/v1`, and a six-minute timeout.
- `callModel` sends all Bot turns to `env.xaiModel` using the xAI Responses API.
- The request includes the current conversation history, all function schemas, Composio tools, xAI-native `web_search` and `x_search`, the Bot's `reasoning.effort`, streaming, `store: false`, and xAI-specific metadata.
- Each Bot stores a reasoning-effort preference (`low | medium | high | xhigh`), but the model ID is global via `XAI_MODEL`.
- Streaming events are parsed directly as Responses API events. Function calls are processed after a response completes; pending approvals are persisted in `pending_turns`.
- If Composio tool schemas cause a 400, the current code retries without the Composio tools. This is a provider-specific compatibility workaround, not a reusable adapter strategy.
- `server/src/agent/memory.ts` uses the same xAI client/model for Responses compaction and fallback summarization.
- Voice is implemented separately through xAI realtime/speech calls; it is not currently part of a provider-neutral text-model route.
- `server/src/env.ts` requires `XAI_API_KEY` at startup and defaults `XAI_MODEL` to `grok-4.7`.
- Usage tracking currently records input-token count for context-size estimation; it is not a provider-wide cost/quota ledger.

### Main gaps

- One provider, one client, one global model ID.
- No model catalog with task capabilities or context-window metadata.
- No provider-specific endpoint/streaming/tool adapter interface.
- No task profiles or per-Bot provider/model preference.
- No account/project/organization quota scopes or free-tier entitlement model.
- No multi-provider rate-limit headers, `Retry-After`, cooldown, or circuit-breaker state.
- No provider-specific cost/usage attribution or privacy/region policy.
- No safe cross-provider conversion of Responses API history, function calls, reasoning items, and tool outputs.
- No local model adapter or offline final fallback.
- No UI for provider status, selected model, fallback reason, or free-only mode.

## 2. Router architecture

```mermaid
flowchart TD
  A[Agent turn] --> B[Task profile + Bot preferences]
  B --> C[Policy filter]
  C --> D[Capability and context filter]
  D --> E[Quota / privacy / region filter]
  E --> F[Candidate scoring]
  F --> G[Provider adapter]
  G --> H[Normalize stream and response]
  H --> I[Canonical conversation + tool state]
  I --> J{Completed?}
  J -->|Yes| K[Agent tool executor]
  K --> L[Persist tool results]
  L --> B
  J -->|Safe retry/failover| M[Classify error + retry policy]
  M --> F
  J -->|No eligible candidate| N[Local fallback or clear error]
```

### Components

**1. Task classifier/profile resolver**

The caller supplies an explicit task profile wherever possible. Do not ask another LLM to classify every call before selecting a model. Use a deterministic profile from the agent action (chat, code task, vision input, audio transcription, compaction, embedding, etc.) and allow a user override.

**2. Capability registry**

Stores model capabilities, protocol, limits, context window, modalities, tool/JSON support, region, provider and model lifecycle status. Capabilities are model-level, not assumed for every model from a provider.

**3. Policy filter**

Applies the user's free-only setting, allowed providers, paid-provider opt-in, privacy/retention requirements, data-region restrictions, age/identity eligibility and local/offline mode before considering a candidate.

**4. Entitlement/quota ledger**

Tracks the provider's real quota scope (key, account, project, organization, or provider), reset time, observed headers, trial expiry, free-tier class and current confidence. Multiple API keys under one organization share an organization quota; the router must not pretend they are independent pools.

**5. Candidate scorer**

Orders compatible candidates based on user preference, task fit, expected quality, latency, available quota, context size, privacy and cost policy. Scoring may rank candidates but cannot override hard policy filters.

**6. Provider adapter**

Translates the canonical request into the provider's API dialect and normalizes its stream, output, usage and errors back into the canonical form.

**7. Retry/failover controller**

Decides whether a request can be retried, whether to wait for `Retry-After`, whether to switch provider, and whether the request has already crossed a side-effect boundary.

**8. Observability**

Records route decisions, provider/model IDs, capability match, quota state, attempt number, error class, latency, token usage and fallback reason. It does not record prompts, completions, API keys, raw headers, or private reasoning by default.

## 3. Canonical request and response model

A canonical layer is necessary because OpenAI Responses, OpenAI Chat Completions, Gemini, Cohere and local runtimes do not share identical schemas.

Conceptual request:

```ts
type TaskProfile =
  | 'fast_chat'
  | 'general_chat'
  | 'coding'
  | 'reasoning'
  | 'research'
  | 'vision'
  | 'audio_transcription'
  | 'audio_generation'
  | 'embeddings'
  | 'reranking'
  | 'compaction';

interface CanonicalRequest {
  requestId: string;
  conversationId: string;
  botId: string;
  task: TaskProfile;
  messages: CanonicalMessage[];
  tools?: CanonicalTool[];
  responseFormat?: 'text' | 'json';
  maxOutputTokens?: number;
  preferredEffort?: 'low' | 'medium' | 'high' | 'xhigh';
  requiredCapabilities: ModelCapability[];
  maxLatencyMs?: number;
  policy: {
    freeOnly: boolean;
    allowCloud: boolean;
    allowedProviders?: string[];
    deniedProviders?: string[];
    allowedRegions?: string[];
    requiredRetention?: 'none' | 'temporary' | 'any';
    allowPaid?: boolean;
  };
}
```

Canonical message types must preserve:

- User and assistant text, message ordering, and multimodal content parts.
- Image references/bytes and their order, with safe size/type validation.
- Tool calls with stable internal call IDs, tool names, arguments, and execution status.
- Tool outputs with their matching internal call IDs, result text/data, and timestamps.
- System/developer instructions and explicit task metadata.
- Citations/source references when the provider returns them.
- Turn completion/incomplete/failed status and usage metadata.

Do not make provider-specific encrypted reasoning blobs part of the cross-provider canonical contract. They may be retained as opaque, provider-scoped metadata for same-provider continuation where supported, but must never be sent to a different provider. Preserve the visible conversation, completed tool calls, and outputs; the new provider must reconstruct from the canonical record.

### Tool-call identity

A provider's tool-call ID is not a durable cross-provider ID. Use an internal ID:

```ts
interface CanonicalToolCall {
  internalCallId: string;
  name: string;
  argumentsJson: string;
  status: 'proposed' | 'awaiting_approval' | 'approved' |
          'denied' | 'running' | 'completed' | 'failed';
  result?: CanonicalToolResult;
  originatingProvider?: string;
  originatingResponseId?: string;
}
```

The adapter maps provider call IDs to internal IDs. The executor runs a tool at most once for a given internal call ID. When converting history to another API dialect, the adapter emits the provider-specific assistant/tool-result format using the canonical call/result pair. It must not cause an already completed action to run again.

## 4. Capability registry

### Required model metadata

```ts
type ModelCapability =
  | 'text' | 'reasoning' | 'coding' | 'vision'
  | 'audio_in' | 'audio_out' | 'video_in'
  | 'tool_calling' | 'parallel_tool_calls'
  | 'json_schema' | 'embeddings' | 'reranking'
  | 'native_web_search' | 'native_x_search';

interface ModelRecord {
  providerId: string;
  modelId: string;
  displayName: string;
  protocol: 'openai_responses' | 'openai_chat' | 'gemini' |
            'cohere' | 'ollama' | 'llama_cpp' | 'other';
  capabilities: ModelCapability[];
  contextWindowTokens?: number;
  maxOutputTokens?: number;
  supportedEfforts?: Array<'low' | 'medium' | 'high' | 'xhigh'>;
  supportedToolFormats?: string[];
  inputModalities: Array<'text' | 'image' | 'audio' | 'video'>;
  outputModalities: Array<'text' | 'audio' | 'image'>;
  region?: string[];
  status: 'available' | 'degraded' | 'deprecated' | 'disabled';
  verifiedAt: string;
  sourceUrls: string[];
}
```

### Provider adapter contract

```ts
interface ProviderAdapter {
  providerId: string;
  protocol: string;

  listModels(): Promise<ModelRecord[]>;
  validateConfiguration(): Promise<ProviderConfigStatus>;
  getQuota(modelId: string): Promise<QuotaSnapshot | 'unknown'>;

  generate(
    model: ModelRecord,
    request: CanonicalRequest,
    options: { signal: AbortSignal; attemptId: string }
  ): AsyncIterable<CanonicalStreamEvent>;

  classifyError(error: unknown): NormalizedProviderError;
  normalizeUsage(response: unknown): NormalizedUsage | undefined;
}
```

The adapter owns:
- Base URL, authentication and SDK choice.
- Request field translation.
- Image/audio/video encoding and size restrictions.
- Tool schema conversion and tool-choice behavior.
- Streaming event translation.
- Provider-specific reasoning/effort mapping.
- Usage, rate-limit and reset header parsing.
- Provider error classification.

The router owns:
- Task profile and candidate choice.
- Free-only/paid policy.
- Privacy and region requirements.
- Quota-scope enforcement.
- Retry, cooldown, circuit-breaker and failover.
- Canonical history and tool-call state.
- User-facing route explanation.

## 5. Task profiles and fallback ordering

Fallback order must be a list of *compatible* models, not just a list of providers.

| Task profile | Required capabilities | Selection priorities | Example fallback behavior |
| --- | --- | --- | --- |
| Fast chat | Text; streaming preferred | Low latency, available free quota, modest context | Fast free provider → local small model |
| General chat | Text, context adequate | Balanced quality/latency, privacy preference | Primary model → compatible free model → local model |
| Coding | Text, tool calling when coding tools are used, context sufficient | Code quality, structured/tool-call reliability, long context | Coding-capable model → general tool-capable model → local coding model |
| Reasoning/planning | Text, reasoning/effort support, enough output budget | Reasoning quality, context, completion reliability | Strong reasoning model → medium reasoning model → local model |
| Research | Text; web search or host browser/search tool | Tool-call support, citations/source handling, long context | Model with native search → model plus host search tools; never silently remove search |
| Vision | Image input, image limits fit | Image support, context and image count | Vision model → local vision model; text-only model is incompatible |
| Audio transcription | Audio input or dedicated transcription capability | Language, audio duration limits, latency | Speech provider → local STT |
| Audio generation | Audio output / TTS capability | Voice/language support, latency | Voice provider → local TTS |
| Embeddings | Embedding vectors and compatible dimensions | Correct embedding family/dimensions, throughput | Same embedding family provider → local embedding model |
| Reranking | Rerank capability and compatible scoring output | Quality and document limits | Rerank provider → local reranker |
| Compaction | Text summarization, no tools required | Low cost, privacy, enough context for transcript | Small local model → eligible free model; preserve facts/tool outcomes |

Do not route embeddings to a chat-completion endpoint or audio output to a text-only model. Similar-looking model names do not imply compatible tokenizers or embedding dimensions.

### Initial profile preferences

- Keep the current per-Bot reasoning-effort setting.
- Add per-Bot preferred provider/model only as a preference; hard policy and capability checks still apply.
- Add user-level global rules: strict free-only, local-only, allowed providers, privacy requirement, region, and paid-provider opt-in.
- Add per-task overrides for vision, voice, embeddings, coding and research.
- If no compatible candidate meets policy, stop with an explanation rather than selecting an incompatible model.

## 6. Candidate selection algorithm

### Hard filters before scoring

Reject a candidate if any of the following is true:

- Provider or model is disabled, retired, not configured, or not verified within the configured freshness window.
- Strict free-only is enabled and the account/model is paid-only, trial-expired, unknown, or requires a paid method that is not safely disabled.
- Provider region is outside the user's allowed regions.
- Privacy/retention policy does not meet the user's requirement.
- Model lacks a required capability (vision/audio/tool calling/JSON/embeddings).
- Context window or maximum output cannot fit the request after safe compaction.
- Model is over quota, in cooldown, or circuit-open.
- The task requires a provider-specific feature with no supported translation (for example, xAI-native X search).
- Provider terms or account eligibility are not confirmed.

### Scoring after hard filters

Recommended deterministic weights (tune with measured evaluations, not guesswork):

- Task/model quality benchmark: 30%
- Capability fit and tool-call reliability: 25%
- Quota headroom and reset distance: 15%
- Latency/availability history: 10%
- Privacy and data-region match: 10%
- User preference: 5%
- Estimated cost within the user's explicit budget: 5%

For strict free-only, price is a hard filter rather than a soft score: paid candidates never enter the list. A user-selected model may be preferred only among candidates that passed every hard filter.

### Pseudocode

```ts
async function chooseCandidate(req: CanonicalRequest) {
  const profile = profiles[req.task];
  const all = await registry.modelsFor(req.task);

  const eligible = all.filter((model) =>
    model.status === 'available' &&
    hasCapabilities(model, req.requiredCapabilities) &&
    fitsContext(model, req) &&
    policyAllows(model, req.policy) &&
    privacyAllows(model, req.policy) &&
    regionAllows(model, req.policy) &&
    quotaAllows(model, req.policy) &&
    !circuitBreaker.isOpen(model.providerId, model.modelId)
  );

  if (eligible.length === 0) return null;

  return rankDeterministically(eligible, {
    profile,
    preferredProvider: userPreference(req.botId, req.task),
    quota: quotaLedger.snapshot(),
    health: healthRegistry.snapshot(),
    recentLatency: metrics.recentLatency(),
    evaluations: benchmarkRegistry.snapshot(),
  })[0];
}
```

The actual candidate list and exclusion reasons should be available for a diagnostic panel without revealing keys or sensitive provider-account identifiers.

## 7. Retry, cooldown, and circuit-breaker policy

### Error classification

Normalize provider errors into stable classes:

| Error class | Example | Retry same provider? | Fail over? |
| --- | --- | --- | --- |
| Rate limited | HTTP 429 with `Retry-After` | Wait at least `Retry-After`; do not retry sooner | Yes, only to another eligible route and not to evade the same shared quota |
| Daily/monthly quota exhausted | quota/billing code, reset timestamp | No until reset or user changes entitlement | Yes, only if another independently eligible quota exists |
| Authentication/permission | 401/403 | No | Only if another provider is already configured and policy allows; surface key/config problem |
| Billing/paid entitlement | insufficient credits, billing hard limit | No | Never to a paid provider in free-only mode |
| Model not found/retired | 404/model_not_found | No | Yes after registry refresh; mark model unavailable |
| Capability/schema mismatch | 400 unsupported field/tool | Only after deterministic adapter correction | Yes if a compatible adapter exists; never silently drop required tools |
| Provider overload | 503/529 | Bounded retry with backoff if no output has been committed | Yes after bounded retry |
| Network/DNS/TLS | connection failure | Bounded retry | Yes if safe |
| Timeout | request deadline exceeded | Bounded retry only if no partial/side-effect boundary | Yes if safe |
| Content/safety refusal | refusal or policy block | No | No fallback intended to bypass the refusal |
| Invalid request | malformed schema/input | No | No; fix request/adapter |
| User cancellation | AbortSignal | No | No |

### Retry rules

- Respect provider `Retry-After` as a minimum delay.
- Otherwise use bounded exponential backoff with jitter.
- Set both a maximum attempt count and an overall time budget.
- Do not nest SDK retries and router retries without a shared budget.
- Do not retry quota, billing, authentication, permission, invalid request, or policy refusal errors.
- Unsuccessful requests may consume quota; count every attempt where provider usage is unknown.
- A 429 does not always mean per-key quota; it may be organization-level, model-level, or burst/ramp-rate protection.

### Circuit breaker

Track state per provider/model (and relevant quota scope):

- **Closed:** normal routing.
- **Open:** temporarily excluded after repeated transient failures.
- **Half-open:** allow one controlled probe after cooldown.
- **Disabled:** manual/admin disable or permanent configuration/terms issue.

Do not open a circuit for one user's local network issue if the provider is otherwise healthy; separate local connectivity from provider outage where possible.

### Cooldowns

- Quota cooldown uses the actual reset time when exposed.
- Transient provider cooldown uses backoff and circuit-breaker policy.
- Authentication cooldown remains until configuration changes.
- Retired/removed model is disabled until registry refresh or explicit re-enable.
- Never keep retrying in the background while the user is offline.

## 8. Context-safe failover and tool-call preservation

This is the most important correctness requirement.

### Safe boundaries in the current agent loop

- The model response is streamed and persisted to a visible assistant message row.
- The complete response output is appended to history before tool calls are processed.
- Tool calls are then processed sequentially; tool results are stored as `function_call_output` items.
- Approval pauses persist pending calls and outputs in SQLite.
- A later model call occurs after the tool output batch has been persisted.

### Rules for failover

**A. Failure before any response output**

- If the request fails before any text/tool output is committed, retry or switch provider using the same canonical request.
- Keep the same turn/request identity and do not append a duplicate user message.
- If the provider has idempotency support, use a stable attempt/idempotency key; otherwise count possible duplicate usage.

**B. Partial text streamed, no tool calls executed**

- Do not leave an incomplete assistant row looking like a final answer.
- Mark the partial row as interrupted/failed or replace it with a retry status.
- Because tool execution starts only after the full response is received, a new provider can safely regenerate from the same canonical input.
- Tell the user if the answer restarted; avoid concatenating partial text from two providers as if it were one coherent response.

**C. Response completed and tool calls were emitted**

- Persist the complete canonical response and tool-call IDs before execution.
- Execute each tool call once; persist its result and approval status.
- If the next model request fails, fail over from the canonical conversation including completed tool outputs.
- Never replay a completed tool action just because the next model provider changed.

**D. Approval is pending**

- Keep the pending approval record and tool call intact.
- Do not call a different model to reinterpret or auto-approve it.
- After the user responds, resume the same pending call batch.
- A provider change for the next generation step may occur only after the pending tool batch is resolved and canonical outputs are stored.

**E. Provider-specific reasoning state**

- xAI encrypted reasoning content and other opaque provider state must remain scoped to xAI.
- Never send xAI encrypted reasoning payloads to Gemini, Groq, OpenRouter upstreams, or a local model.
- On provider switch, construct the new request from visible canonical messages, images, tool calls and tool results.
- Hidden reasoning may be lost on failover; the user-visible conversation and executed actions must not be lost.

**F. Tool-call dialect conversion**

- Responses API `function_call` / `function_call_output` items differ from Chat Completions `assistant.tool_calls` / `tool` messages and other native APIs.
- Convert through stable internal call IDs and an adapter mapping table.
- Do not assume provider call IDs can be reused across APIs.
- If the next provider cannot represent the required tool schema or parallel tool behavior, reject it as incompatible.

**G. Context windows**

- Estimate token budget using the candidate model's tokenizer/context metadata where available.
- Compact before selecting a smaller context model; do not silently truncate oldest messages.
- Preserve tool call/result pairs, approval state, user instructions, relevant files and images.
- If images are unsupported by the fallback, keep them in canonical history and either select a vision model or ask the user before converting/removing them.

### Sequence diagram

```mermaid
sequenceDiagram
  participant Agent
  participant Router
  participant ProviderA
  participant Tools
  participant Store as Canonical Store
  participant ProviderB

  Agent->>Router: Generate canonical request
  Router->>ProviderA: Stream request
  ProviderA-->>Router: Partial text
  ProviderA-->>Router: Network failure before completion
  Router->>Store: Mark partial output interrupted
  Router->>ProviderB: Re-send canonical request
  ProviderB-->>Router: Completed response + tool call
  Router->>Store: Persist canonical response/call ID
  Router->>Tools: Execute approved tool once
  Tools-->>Router: Tool result
  Router->>Store: Persist result linked to internal call ID
  Agent->>Router: Continue with canonical history
  Router->>ProviderB: Generate next step
  ProviderB-->>Router: Final answer
```

## 9. Provider-specific adapter notes

| Provider/runtime | Protocol and notes | Adapter requirements |
| --- | --- | --- |
| xAI | Current Responses API; native web search/X search; encrypted reasoning metadata. | Preserve current streaming semantics; keep encrypted reasoning provider-scoped; map native search capabilities explicitly. |
| Gemini | Native Gemini API with model-specific multimodal/function support; OpenAI compatibility is not full parity. | Translate content parts, function declarations, safety settings, token usage and streaming chunks. |
| Groq | OpenAI-compatible endpoints with model-specific tool/vision/audio support and rate-limit headers. | Parse organization-level limits and `Retry-After`; inspect model capabilities before routing. |
| OpenRouter | OpenAI-compatible aggregator; each model may route to different upstream providers and privacy policies. | Preserve selected model/provider route metadata; parse OpenRouter and upstream errors; support ZDR/provider constraints. |
| Cloudflare Workers AI | Workers binding/REST; model-specific neuron costs and billing exceptions. | Track neuron usage; respect account/day scope; do not assume all models share a free allowance. |
| Cohere | Native API semantics for Chat, Embed, Rerank. | Separate adapters per capability; do not pretend embeddings/reranking are chat completions. |
| Cerebras | OpenAI-compatible chat for currently supported developer models. | Model catalog refresh; trial credit and evaluation-only status; no production guarantee. |
| NVIDIA NIM | Model APIs vary; Developer Program access is prototyping/research. | Capability-specific API adapters; mark evaluation-only and production entitlement. |
| Ollama | Local HTTP API; model IDs and capabilities depend on installed model. | Local provider health, model discovery, context and modality detection, no internet requirement. |
| llama.cpp | Local server API; model/build/backend-specific behavior. | Process lifecycle, local endpoint health, model metadata and supported schema checks. |

OpenAI compatibility is a transport convenience, not a capability guarantee. Every adapter must run contract tests against the actual endpoint/model family.

## 10. Quota, usage, cost, and privacy ledger

Record at least:

- Provider ID, model ID, account scope ID (opaque), project/organization scope.
- Request count, input/output tokens, cached tokens, audio seconds, image/video units, neurons, and cost when available.
- Rate-limit headers, remaining quota, reset timestamp, `Retry-After`, and quota confidence.
- Free-tier class (recurring, trial, one-time), trial expiry, payment method state if known, and free-only protection state.
- Region, prompt-retention policy, training-use policy, ZDR support, and date verified.
- Request ID, turn ID, Bot ID, attempt number, latency, status and fallback reason.

Never:
- Store API key values in the quota ledger.
- Infer a quota reset from a guessed UTC time if the provider has not documented it.
- Aggregate separate account/org/project quotas into one misleading total.
- Treat a free-trial credit balance as recurring.
- Log prompts, completions, raw tool arguments, hidden reasoning, cookies or response headers containing secrets.
- Count local inference as a cloud-provider request.

A user's free-only status must be checked again immediately before dispatch, not just when the provider was added.

## 11. User-facing behavior

The UI should show:

- Selected provider and model for the current turn.
- Task profile (e.g. coding, reasoning, vision, fast chat).
- Whether it is local, recurring-free, trial, or paid.
- Why the router selected it.
- Why a previous candidate was skipped (quota, capability, privacy, outage, disabled).
- Known quota remaining/reset; show **unknown** if the provider does not expose it.
- Whether the request is being retried or moved to another provider.
- A clear warning and explicit opt-in before any paid route.
- A local-only toggle and a strict free-only toggle.
- Provider status with last successful request and last error class.

Do not show false precision such as “you have 10,000 tokens left” when the provider exposes only a neuron quota or a request cap.

## 12. Test strategy

### Adapter contract tests

- Request serialization for each supported content type, tool schema, JSON mode, reasoning effort and streaming mode.
- Stream normalization for text deltas, tool calls, usage, completion, incomplete and error events.
- Response normalization for provider call IDs and internal call IDs.
- Model capability discovery and unknown capability behavior.
- Error classification for 400/401/403/404/408/429/5xx, DNS/TLS, timeout, overload, billing and safety refusal.
- Rate-limit header parsing and reset-time calculation.
- Privacy and region metadata mapping.

### Router tests

- Task profile chooses only compatible candidates.
- Vision request never routes to text-only model.
- Tool-required request never routes to model without tool support.
- Strict free-only never selects paid, expired trial, unknown, or paid-method-only route.
- Provider/account/project quota scopes remain separate.
- Candidate ranking is deterministic with identical inputs.
- Disabled, retired, stale, or circuit-open models are excluded.
- Paid fallback is impossible without explicit user opt-in.

### Failover and state tests

- Failure before first stream event safely retries another candidate.
- Partial text stream is marked interrupted; fallback does not duplicate visible text.
- Completed tool call executes exactly once even when the next provider fails.
- Tool output is preserved and associated with the correct internal call ID across Responses and Chat Completions dialects.
- Pending approval survives provider failure/restart and cannot be auto-approved by fallback.
- xAI encrypted reasoning metadata is never sent to another provider.
- Image content is preserved or the fallback is rejected; no silent image deletion.
- Context compaction preserves user instructions, tool call/result pairs, and task state.
- Provider outage/circuit-open does not cause infinite retries or lose the original user turn.
- User cancellation stops all retries and leaves a recoverable state.

### Free-only and quota tests

- 429 honors `Retry-After`.
- Daily quota exhaustion waits until the actual reset or uses a different eligible provider; does not rotate keys to evade a shared quota.
- Unknown quota state blocks a strict-free request if the entitlement cannot be verified.
- One-time credits expire and are not reclassified as recurring free.
- Trial expiry and provider terms changes disable stale free entitlements.
- Local fallback works with internet disconnected.

## 13. Recommended implementation slices after owner approval

1. **Canonical contracts:** request/message/tool-call/result types and adapter interface; unit tests only.
2. **Provider registry:** static curated model catalog, source URLs, capabilities, region/privacy/access classes, last verification.
3. **First adapters:** retain xAI Responses API, then add one OpenAI-compatible provider (Groq) and one local runtime (Ollama).
4. **Quota ledger:** provider/account scopes, response headers, reset times, cost and free-only entitlement.
5. **Router:** task profiles, hard policy filters, deterministic ranking, retry/cooldown/circuit breaker.
6. **Canonical failover:** context/tool-call conversion and interruption recovery tests before enabling automatic failover.
7. **Additional adapters:** Gemini, OpenRouter, Cloudflare, Cohere, other providers only after contract tests.
8. **Voice/embeddings:** separate modality-specific routing interfaces; do not overload text chat adapter.
9. **UI and diagnostics:** provider configuration, free-only, local-only, route explanations, quota and provider health.

Do not implement all providers at once. Start with xAI + Groq + one local runtime, prove context/tool-call preservation, then expand the catalog.

## Source files inspected

- `server/src/agent/loop.ts` — singleton xAI client, request body, Responses streaming, tool execution, approval persistence and current Composio fallback.
- `server/src/agent/memory.ts` — xAI-specific compaction and summarization calls; current input-token usage estimate.
- `server/src/env.ts` — required xAI key and global `XAI_MODEL`.
- `server/src/types.ts` — per-Bot reasoning-effort setting and current state types.
- `server/src/agent/tools.ts` — tool schemas, provider-facing tools and host tool execution.
- `server/src/composio.ts` — hosted Composio tool catalog/connection integration.
- `server/src/routes.ts` — Bot settings and configuration routes.
- `server/package.json` — current OpenAI SDK and runtime dependencies.
- `docs/ARCHITECTURE.md` — current provider/agent architecture.

## Verification performed

- Read the current model-call, memory compaction, configuration, type, tool, and package-manifest sources on `main`.
- Compared current implementation to PR #9 requirements and Task D's provider access classifications.
- No runtime code, dependencies, schema, settings UI, or tests changed.
- No provider calls or API-key operations were performed.
