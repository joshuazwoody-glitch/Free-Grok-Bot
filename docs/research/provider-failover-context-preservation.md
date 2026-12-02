# Context-safe provider failover specification

**Status:** Research/design proposal (Task R, P1)  
**Repository baseline:** main, reviewed 2026-12-02  
**Related work:** Task E model router (PR #22), Task F free-only/quota safety (PR #23), Task J P0 acceptance matrix (PR #27), Task N local model runtime (PR #31).  
**Reference implementation inspected:** local-grokbot branch feature/local-windows-runtime, commit 63fb0a56e214cba1000c37c53f318dd6ed05de20.  
**Scope:** Specification only. No agent loop, provider adapter, database schema, UI, or tests changed.

## Executive rule

A provider may be changed only while the app can prove that the request is still a model-generation attempt, not a completed tool execution or other side effect. A retry must reconstruct the same logical request from a provider-neutral canonical record, filter candidate models for required capabilities and policy, and never treat partial output as committed conversation history.

The durable source of truth is the app's canonical conversation/task state—not any provider's request object, response ID, encrypted reasoning payload, stream chunk, or tool-call ID.

Never blindly replay a failed provider's serialized request to a different provider. Never rerun completed tools because a model request failed later.

## 1. Current behavior and observed gaps

### Current main

- server/src/agent/loop.ts constructs one xAI Responses client and sends a Responses-format input containing system instructions, repaired history, tools, reasoning effort and xAI-specific fields.
- The agent appends a completed model response to stored llm_items history, then processes returned function calls. Tool calls are serialized per Bot.
- Pending approvals are stored in pending_turns; approvals are separate database records and are resumed through the Bot queue.
- Tool outputs are appended to history as function_call_output items matched by the provider's call_id.
- repairHistory inserts an “unknown result; check state before retrying” output for orphaned function calls after a crash.
- Streaming assistant text is written to visible message rows before the complete response arrives. A stream failure can therefore leave partial UI output even though no completed model response was returned.
- History and compaction currently contain Responses-specific objects. Memory compaction uses xAI's compact endpoint or an xAI summary call.
- Main requires XAI_API_KEY at startup and has no provider-neutral canonical history adapter.

### Reference local-grokbot branch

The reference branch adds multiple provider configs and tries alternate providers. It records the starting row sequence for each attempt and deletes assistant message rows created after that point if the attempt fails. It also converts Responses-style history to Chat Completions messages.

Useful ideas:
- Capture an attempt boundary before streaming.
- Do not append a failed response's function calls to durable history.
- Remove or mark incomplete assistant draft output on a failed attempt.
- Keep provider-specific request conversion in a separate adapter.

Important gaps to correct before reuse:
- Its conversion is lossy: it handles basic system/user text, assistant text, function calls and tool outputs, but drops or cannot represent several Responses-specific items, citations, some multimodal content, provider-specific reasoning state, and native web/X search tools.
- The fallback list must be filtered by required capabilities; a configured key does not prove the model supports the request.
- Clearing visible assistant rows does not retract SSE deltas already observed by the browser. UI output needs an explicit attempt ID and a reset/replace event.
- A generic status/error retry classifier is not enough to distinguish request rejection, quota policy, context overflow, malformed schema, timeout, or uncertain server-side completion.
- A Chat Completions tool-call ID cannot be treated as a globally durable cross-provider call ID.
- Automatic SDK retries can obscure which attempt produced a partial stream and must be bounded/observable.
- Model/provider credentials and quota policy must be checked at final dispatch, not only when building the fallback list.

The reference implementation is a useful prototype, not a safe drop-in failover layer.

## 2. State ownership and canonical records

Maintain three separate layers:

1. **Canonical conversation state** — durable user/assistant messages, attachments, task instructions, tool definitions, calls/results, approvals, citations and turn status.
2. **Provider attempt state** — provider/model, adapter version, attempt ID, provider response ID, start/end times, stream status, normalized usage and error classification.
3. **Provider-private continuation state** — opaque provider-specific reasoning/signature/cache data. It may be reused only with the same provider/model/protocol when documented. It is never sent to a different provider.

### Canonical message

A canonical message has:
- Stable app-generated message ID, turn ID, role and creation time.
- Ordered content parts: text, image, audio, video frame or file reference.
- For each attachment: protected content reference, media type and checksum; preserve ordering and relevant dimensions/duration.
- Status: committed, draft or interrupted.
- Source and trust boundary.

Content references point to the app's protected attachment store. Do not put temporary provider upload IDs or signed URLs in canonical history. If attachment bytes are unavailable, report the limitation instead of silently sending text-only input.

### Canonical tool call and result

A canonical tool call has:
- App-generated internalCallId, stable across providers.
- Turn ID, canonical tool name and validated argument JSON.
- Status: proposed, awaiting_approval, approved, running, completed, failed, denied or unknown.
- Approval ID and result ID where applicable.
- Originating attempt ID; provider call ID is optional and provider-scoped only.

A canonical tool result has:
- Stable result ID and matching internalCallId.
- Status, output/reference, start/end times and side-effect class (none/read/write/external).

The app-generated internalCallId is the identity for approvals, execution, idempotency and history. Provider call IDs are adapter-local mappings only. If a provider requires a matching call ID in its transcript, the adapter may create a new provider-specific ID and map it to the same internal call ID for that attempt.

### Canonical turn and attempt

A turn record identifies:
- Turn ID, Bot ID, conversation generation, trigger and current status.
- Canonical history version/hash used to create the request.
- Task profile and required capabilities.
- Current attempt ID and ordered attempt history.
- Whether any tool call was proposed, approved, started or completed.
- Pending approval IDs and durable tool results.
- Visible assistant draft message ID and attempt ID.
- Final completion/incomplete/failure status.

An attempt record identifies:
- Attempt ID, provider/model/protocol and adapter version.
- Canonical request hash and history version.
- Provider response ID (if any), request/stream status.
- Whether output text/tool calls were streamed.
- Normalized error class and retry decision.
- Start/end timestamps, latency and usage.
- No raw API key, authorization header, prompt or completion body in logs.

## 3. Request conversion rules

### Always preserve

- System and developer instructions, their order and trust boundaries.
- User messages, assistant committed messages and their order.
- All supported text and multimodal parts, attachment references and checksums.
- Task profile, required capabilities, output budget, structured-output requirements and tool policy.
- Tool definitions, argument schemas and descriptions.
- Canonical tool calls, matching results, execution statuses and approval state.
- Citations and source references where available.
- Explicit refusal, incomplete and interrupted states.
- User preferences and privacy/free-only/local-only policy.
- Conversation generation and turn identity.

### Provider-private state

Do not carry across providers:
- Encrypted reasoning blobs.
- Provider response IDs or previous-response pointers.
- Provider-specific cache keys.
- Provider-specific thought signatures, unless continuing with the same provider/model/protocol and the provider documents replay support.
- Provider-specific upload IDs or file handles.
- Opaque stream cursor/resume tokens.

These values are either dropped for cross-provider reconstruction or retained only in provider-scoped metadata. Never expose private reasoning to another provider or log it.

### Capability mismatch

Before dispatch, verify:
- Input modalities (text/image/audio/video).
- Tool calling and parallel tool calling.
- Tool schema/JSON mode.
- Context window and output budget.
- Reasoning/effort mode if required.
- Native web/X search availability if the task depends on it.
- Audio generation/transcription capability if requested.
- Retention/privacy/region and cost/free-only policy.

If the next candidate cannot satisfy a required capability, skip it. Do not silently drop images, tools, citations, search capability, JSON constraints or reasoning requirements. If a capability is optional, disclose degraded behavior in the attempt record and, when user-visible, in the response.

## 4. Failover safety state machine

Normal path:
1. Prepare canonical request and immutable history version.
2. Dispatch one provider attempt.
3. Receive provisional stream events.
4. Validate terminal completion and adapter output.
5. Commit the canonical assistant response and proposed tool calls atomically.
6. Execute tools under approval and policy.
7. Commit each tool result with its internal call ID.
8. Continue with the next model step or finish the turn.

Failure path:
1. Classify the provider error.
2. Confirm no tool execution/side effect occurred.
3. Discard the uncommitted attempt draft.
4. Rebuild from canonical state and choose a compatible, policy-allowed candidate.
5. Record the new attempt and retry within a bounded budget.
6. If no safe candidate remains, preserve canonical state and return a clear error.

### Commit boundary

- Provider stream deltas are provisional until a valid terminal completion is received and validated.
- Do not append provisional text/tool calls to canonical history.
- Commit the validated assistant response and proposed tool calls before making them executable.
- Execute tools only after that commit.
- Commit each tool result with its internal call ID and idempotency record.
- Once any tool execution starts, a provider retry must resume from committed canonical state, not replay the original tool proposal batch.

If a provider stream ends after partial text or partial tool arguments, discard the incomplete response draft and retry only if the failure class and policy permit. Never parse partial tool-call arguments as executable.

### UI streaming

Every attempt gets an attemptId and stable draft message ID:
- Stream events carry turn ID, attempt ID, message ID and monotonically increasing sequence.
- Browser ignores events from an obsolete attempt.
- On failover, send an explicit attempt.discarded/draft-reset event so clients remove provisional text.
- Do not leave half an answer in the transcript or concatenate provider A's partial output with provider B's final answer.
- If partial text is shown, label it provisional and visibly replace it on failover.

## 5. Error classification and retry policy

| Error class | Examples | Retry same provider? | Fail over? |
| --- | --- | --- | --- |
| Network before request accepted | DNS failure, connect refused, TLS setup failure | Bounded retry with jitter | Yes, if compatible and policy-allowed. |
| Connection lost before response bytes | Reset/timeout before stream begins | Bounded retry | Yes, safe if no response was accepted. |
| Timeout after stream began | Partial text/tool deltas then disconnect | Do not blindly repeat | Only after discarding provisional output and proving no tool execution/commit occurred. |
| Rate limit | HTTP 429, Retry-After, quota headers | Wait only within user latency budget | Try a different independently eligible quota scope. |
| Temporary outage | 500/502/503/504, overloaded | Bounded retry/circuit breaker | Yes, compatible candidate. |
| Authentication/authorization | 401/403, revoked key, permission denied | No repeated retry on same key | Try another explicitly configured, policy-allowed key/provider. |
| Billing/quota/budget denial | 402, billing disabled, spend cap, quota exhausted | No | Only another candidate independently allowed by free-only/paid policy; local if compatible. |
| Unknown model/model unavailable | 404, retired model, invalid model ID | No | Yes, if compatible replacement is known. |
| Unsupported capability/schema | 400/422 tool format, image/audio unsupported, JSON schema rejected | No generic retry | Documented lossless conversion only; otherwise skip candidate. |
| Context too large | Context-window error | No blind retry | Rebuild with documented compaction; preserve recent turns, tools and images. |
| Invalid app request | Malformed payload, unsupported field | No | Stop and report adapter bug. |
| Content/policy refusal | Provider refusal or safety block | No failover to bypass refusal | Preserve refusal semantics. |
| User cancellation | Abort signal | No | No; abort all attempts. |
| Unknown/ambiguous completion | Timeout after request accepted but no terminal status | No automatic replay of side effects | Preserve unknown attempt; reconcile only through a documented read-only status API or require a new explicit generation decision. |

SDK-level automatic retries must be disabled or included in the router's attempt ledger. A single logical attempt must have a bounded, visible maximum number of network attempts.

## 6. Tool side-effect boundary

Model generation and tool execution are separate phases.

Rules:
1. A tool call is only a proposal until a complete valid model response has been committed.
2. Tool policy/approval runs against canonical tool name and arguments, not provider-specific JSON.
3. Approval is bound to internal call ID, Bot ID, tool name, canonical argument hash and expiry. Provider change does not create a new approval.
4. A tool executor receives an idempotency key derived from internal call ID.
5. A completed tool result is durable before another model request starts.
6. A failed/unknown tool execution is not automatically replayed. Read current state first, then use tool-specific reconciliation or ask the user.
7. A pending approval survives provider failover and app restart.
8. A denied/expired approval cannot be re-approved implicitly by a new provider.
9. If a model response includes multiple tool calls, commit the entire proposal batch first, then execute each call with independent durable status.
10. If one tool call in a batch succeeds and a later call fails, keep the successful result; do not rerun the whole batch.

The existing pending_turns behavior is a starting point, but the target design needs stable internal IDs and durable per-call execution status, not only provider call IDs serialized inside one JSON blob.

## 7. Context reconstruction and compaction

- Canonical history is the source of truth; provider-specific history is a generated adapter view.
- A provider switch rebuilds the request from committed canonical history.
- Keep system/developer instructions and recent user turns intact.
- Preserve tool proposal/result pairs and approval states as indivisible units.
- Preserve attachment references and re-fetch bytes from the app's protected store.
- Do not replay a provider's compaction blob to another provider.
- If compaction is required, use a provider-neutral summary artifact with provenance/version, or a compatible local summarizer. Never silently replace full context with a lossy text transcript when the task depends on images or tool state.
- A compaction failure must leave original canonical history unchanged.
- Record what was summarized, which messages remain verbatim, and the summary's source history version.
- If no compatible candidate can fit the canonical request, stop with an actionable context-limit error rather than deleting critical state.

## 8. Free-only and privacy policy during failover

The router re-checks dispatch policy for every attempt:
- Local Only: no remote model attempt, even if the primary provider is down.
- Strict free-only: candidate must have a currently verified free entitlement at the actual account/project/organization scope; unknown or expired entitlements are blocked.
- Paid-enabled: only explicitly enabled paid candidates within configured budget are eligible.
- Data retention, region, provider allowlist and local/cloud settings are checked again for the next provider.
- Do not send sensitive content to a provider that fails privacy/region requirements.
- A local fallback is not automatic if its model lacks required modality/tool capability.
- If no safe compatible model remains, stop with a clear explanation. Never downgrade policy to complete the task.

## 9. Failure recovery examples

| Scenario | Required result |
| --- | --- |
| Provider A fails before response starts | Route canonical request to compatible B; no visible duplicate text. |
| Provider A streams 200 tokens then disconnects | Discard A's provisional draft; retry compatible B only if no tool proposal/side effect was committed. |
| Provider A streams half a tool name/JSON argument then disconnects | Discard incomplete proposal; never execute it. |
| Provider A returns complete tool proposal; app commits it; approval pending | Preserve approval and resume the same internal call after user decision. |
| Tool succeeds; next model request fails | Preserve tool result and route only the next model request to B. |
| Tool execution times out with unknown external state | Do not retry tool; reconcile/read state or ask user. |
| Provider A's Responses history contains encrypted reasoning | Do not send it to B; rebuild from canonical user/assistant/tool history. |
| Request includes screenshot | Candidate must support vision; if no vision model is eligible, stop or ask for text-only alternative. |
| Request requires native web search | Candidate must provide equivalent search capability or router must disclose research cannot continue. |
| Context overflow on B | Use documented compaction preserving recent turns and tool state; if still too large, stop. |
| User cancels during failover | Abort current and pending attempts. |
| Provider A refuses | Preserve refusal; do not switch providers to bypass it. |
| Free quota exhausted | Use another verified free scope or compatible local model; never silently charge. |
| App crashes after model completion but before tool execution | Recover committed proposal batch and process calls once using internal IDs. |
| App crashes after external tool succeeded but before result commit | Mark call unknown; reconcile before any retry. |

## 10. Required test matrix

### Canonical conversion
- Round-trip system/developer/user/assistant/tool messages between canonical state and each adapter.
- Verify message order, tool argument JSON, tool outputs and citations.
- Verify image/audio/video references, hashes, MIME types and ordering.
- Verify unsupported parts cause explicit capability rejection, not silent dropping.
- Verify provider-private reasoning/signatures are never included in another provider's request.
- Verify context length and output budget checks run before dispatch.

### Stream and attempt lifecycle
- Fail before first byte; compatible fallback succeeds.
- Fail after text deltas; provisional text is discarded and not committed.
- Fail after partial tool-call deltas; no tool is executed.
- Complete response commits once; duplicate terminal event does not double-commit.
- Late events from an obsolete attempt are ignored.
- Browser receives explicit draft-reset when provider switches.
- Cancellation aborts current and pending attempts.

### Tool/approval safety
- Same internal call ID maps to new provider-specific call ID without duplicate execution.
- Approval remains attached to canonical argument hash across provider switch.
- Denied/expired approval remains denied/expired.
- Completed write tool is never replayed when a later model call fails.
- Unknown write outcome requires reconciliation and is not retried blindly.
- Crash at proposal commit, approval, tool start, external success and result commit recovers safely.

### Policy and quota
- Local Only blocks all remote adapters during primary and fallback attempts.
- Strict free-only blocks unknown, expired, trial-only and paid candidates.
- Shared project/org quota is not counted once per key.
- Retry-After is honored within configured time budget.
- Paid fallback is impossible unless explicit paid policy allows it.
- Privacy/region restrictions are re-applied on every attempt.

### Observability
- Every attempt has an ID and safe reason code.
- Logs do not contain prompts, completions, keys, auth headers or private reasoning.
- User-facing status distinguishes rate limit, quota exhausted, auth failure, context overflow, capability mismatch and provider outage.
- Attempt ledger reconstructs exact provider sequence without exposing secret material.

## 11. Implementation sequence after approval

1. Add pure canonical message/tool/attempt types and conversion tests; do not change live routing yet.
2. Add provider adapter interfaces and lossless adapters for the first two protocols.
3. Add durable attempt/turn state and internal tool-call IDs with migration tests.
4. Make stream drafts attempt-scoped and commit only validated terminal responses.
5. Add retry classification, bounded retries, circuit breakers and dispatch-time policy checks.
6. Integrate provider failover for text-only turns first.
7. Add images, search, JSON/tool calling and local model capability tests before enabling those profiles.
8. Add crash/restart reconciliation and no-side-effect-duplication tests.
9. Only then enable multi-provider fallback by default.

Do not combine this into one broad refactor. Each stage needs a small PR, tests and a rollback path.

## 12. Related sources

- [Task E: model router design](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/22)
- [Task F: free-only and quota safety](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/23)
- [Task J: P0 acceptance matrix](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/27)
- [Task N: local model runtime](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/pull/31)
- [Current agent loop](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/agent/loop.ts)
- [Current history repair](https://github.com/joshuazwoody-glitch/Free-Grok-Bot/blob/main/server/src/agent/history.ts)
- [Reference provider router](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/server/src/agent/loop.ts)
- [Reference provider registry](https://github.com/joshuazwoody-glitch/local-grokbot/blob/feature/local-windows-runtime/server/src/model-providers.ts)

## Verification performed

- Inspected the current Responses API loop, pending approval state, history repair and compaction behavior.
- Inspected the reference multi-provider branch's fallback loop and Responses-to-Chat conversion.
- Identified where that reference implementation is useful and where it is lossy or insufficient for production-safe failover.
- No runtime code, schema, provider call or test was changed or executed.
