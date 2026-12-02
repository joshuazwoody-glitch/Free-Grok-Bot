# Free-only mode, quota accounting, and billing safety

**Status:** Research/design proposal (Task F, P1)  
**Repository baseline reviewed:** `main` as of 2026-12-02  
**Related research:** Provider catalog (Task D, draft PR #21); model-router design (Task E, draft PR #22); PR #9 Full Local Mode/API-pooling requirements.  
**Scope:** Documentation only. No provider calls, purchases, account changes, API keys, runtime code, or dependencies.

## Executive recommendation

Free-only must be a **hard safety policy enforced at the final request-dispatch boundary**, not a model preference or a best-effort cost setting.

If the app cannot prove that the selected account, model, endpoint, and current entitlement are free for this request, it must not send the request. It should use another verified free provider or local inference, or clearly say no free route is currently available.

A user must never receive an unexpected bill because:
- a free quota was exhausted;
- a trial expired;
- a model alias moved to a paid model;
- a provider returned a 429/402;
- an aggregator routed to a paid upstream;
- a second Bot used the same shared quota;
- a retry or fallback selected a paid model;
- an API key had billing enabled;
- a provider changed its pricing or terms.

The target behavior is **fail closed**. Free-only does not promise unlimited use; it promises that the app will stop or use local inference rather than spend money.

## 1. Current repository gaps

- `server/src/env.ts` currently requires `XAI_API_KEY`, `COMPOSIO_API_KEY`, `ORGO_API_KEY`, and a session secret during startup.
- `server/src/agent/loop.ts` sends model requests to the xAI API and uses the global `XAI_MODEL`.
- `server/src/agent/memory.ts` uses the same xAI model for conversation compaction/summarization.
- `server/src/voice.ts` uses xAI voice/realtime endpoints.
- `server/src/composio.ts` uses hosted Composio for app catalog, authentication, tool execution and triggers.
- `server/src/computer.ts` and `server/src/orgo.ts` use hosted Orgo computer infrastructure.
- There is no provider entitlement registry, account/project/organization quota ledger, strict free-only dispatch policy, provider spend budget, or local final fallback in the current main architecture.

Therefore, current main is not free-only or full-local. Merely adding more API keys would not fix this: hosted VM, connector, model, voice, and compaction calls must each have an explicit cost/access classification.

## 2. Policy states

Do not represent cost behavior with one boolean such as `free: true`. Use explicit states:

| State | Meaning | Allowed behavior |
| --- | --- | --- |
| **Local only** | No remote model or hosted service may be contacted. | Local models, local Bot PCs, local tools/connectors only. |
| **Strict free-only** | Only currently verified recurring-free or explicitly accepted, unexpired evaluation entitlements may be used. | Eligible free APIs and local fallback; all paid/unknown routes blocked. |
| **Free-only, no trials** | Only recurring free entitlements count. | Recurring-free APIs and local fallback; welcome credits and trials excluded. |
| **Free + approved trial** | User explicitly enables a named trial with known amount/expiry and provider terms. | Trial may be used only within its displayed balance/expiry; no automatic paid continuation. |
| **Paid allowed** | User explicitly enables paid providers and configures limits. | Paid routes only within the approved budget and provider entitlement. |
| **Unknown / unsafe** | Pricing, quota, terms, or account scope cannot be established. | Block remote request; offer local fallback. |

Recommended defaults:
- Full Local Mode: **Local only**.
- Free-only mode: **Strict free-only**.
- New provider: disabled until user reviews provider, model, privacy, region, terms, and access class.
- Trial access: disabled by default.
- Paid access: disabled by default and requires a separate explicit user choice.

A consumer chat subscription or web playground must never be treated as an API entitlement.

## 3. Dispatch-time enforcement

Every outbound model, voice, embedding, reranking, hosted browser, hosted computer, connector, or document API call must pass through a cost-policy gate.

### Required decision sequence

1. Resolve exact provider account, project/organization scope, model ID, endpoint, and region.
2. Load the latest verified entitlement and current provider/model pricing metadata.
3. Check the active mode (local-only, strict free-only, trial-enabled, or paid).
4. Check that the model is compatible with the task and that the provider/endpoint is enabled.
5. Check the provider's actual quota scope and reserve quota atomically.
6. Check trial expiry, free-only protection, paid-method state (when exposed), and any account spend controls.
7. Estimate the maximum cost if the request could be paid. In strict free-only, any non-zero/unknown cost is a hard rejection.
8. Only after every check passes may the adapter send the request.
9. Record the outcome, provider usage, response headers, cost, and quota reconciliation.
10. If the result is uncertain, do not retry on a paid route; return to local fallback or a clear status.

**Critical:** policy must be checked again immediately before HTTP dispatch. Checking only when a provider is configured or when a model is selected leaves a race where settings, quotas, or trial expiry can change before the request is sent.

### Dispatch guard pseudocode

```ts
async function authorizeDispatch(req: CanonicalRequest, candidate: Candidate) {
  const policy = await policyStore.current(req.userId);
  const entitlement = await entitlementStore.get(candidate.accountId, candidate.modelId);

  if (policy.mode === 'local_only') {
    if (!candidate.isLocal) throw new PolicyDenied('LOCAL_ONLY');
  } else if (policy.mode === 'strict_free_only' ||
             policy.mode === 'free_no_trials') {
    if (!entitlement || entitlement.status !== 'verified') {
      throw new PolicyDenied('FREE_ENTITLEMENT_UNKNOWN');
    }
    if (entitlement.accessClass !== 'recurring_free') {
      throw new PolicyDenied('NOT_RECURRING_FREE');
    }
    if (!entitlement.currentlyFreeFor(candidate.endpoint, candidate.region)) {
      throw new PolicyDenied('PAID_OR_EXPIRED_ROUTE');
    }
    if (!entitlement.quotaKnownOrSafelyBounded()) {
      throw new PolicyDenied('QUOTA_UNKNOWN');
    }
  } else if (policy.mode === 'free_plus_approved_trial') {
    requireNamedUnexpiredTrial(policy, entitlement, candidate);
  } else if (policy.mode === 'paid_allowed') {
    requireExplicitPaidOptIn(policy, candidate);
    requireBudgetReservation(policy, candidate, req);
  }

  requireCapabilities(candidate.model, req.requiredCapabilities);
  requirePrivacyAndRegion(policy, candidate);
  return quotaLedger.reserveAtomically(candidate, req);
}
```

The gate must be called by all adapters, not just the chat route. A direct SDK client or a provider-specific voice module must not be able to bypass it.

## 4. Quota scope and accounting

Provider limits are not uniformly per API key. The app must record the actual quota scope from the provider's documentation and response headers.

| Provider / service | Published quota scope or caveat | Ledger rule |
| --- | --- | --- |
| Google Gemini API | Limits vary by model and Google Cloud project/tier; RPM/RPD/TPM are model-specific. | Track per project + model + region; never add another key in the same project as new quota. |
| GroqCloud | Free limits are model-specific and apply at organization level. | All keys under the same organization share one quota bucket for the applicable model/limit. |
| Cloudflare Workers AI | Free allocation is 10,000 Neurons/day on the account's Workers Free plan; reset 00:00 UTC; some models require paid billing. | Track account + day + model neuron usage; mark model-specific paid exceptions. |
| OpenRouter | Free-plan 50 requests/day and 20 RPM on free variants; the 1,000/day limit requires purchased credits. | Track plan/account free quota and selected upstream model/provider; never count purchased-credit limits as free. |
| Cohere | Trial-key endpoint limits differ (e.g. Chat and Embed); other endpoints have monthly call limits. | Track trial key/account and endpoint-specific caps; expire trial state. |
| Cerebras | $5 developer promo credit is one-time, requires valid payment method and expires after 30 days. | Store one-time credit grant and expiry; do not classify as recurring. |
| Alibaba Model Studio | New-user quota is account-scoped and shared by account/RAM users; region and expiry restrictions apply. | Track account + model + region + expiry; block if Free Quota Only is not confirmed. |
| OpenAI API | Organization/project rate limits and monthly usage limits are separate from spend limits. | Track organization + project + model; do not infer remaining budget from rate-limit headers alone. |
| Hugging Face Inference Providers | Allowance documentation is inconsistent and upstream providers vary. | Treat free balance as zero/unknown until dashboard entitlement is confirmed; record upstream provider and privacy. |
| Local Ollama/llama.cpp | No cloud quota; constrained by local hardware. | Track local CPU/GPU/RAM/disk capacity, not cloud tokens or spend. |

A quota bucket must include at least:
- Provider ID and account scope type.
- Opaque account/project/organization reference.
- Model ID and endpoint.
- Region.
- Unit (requests, tokens, neurons, seconds, credits, bytes).
- Limit, observed usage, reserved usage, remaining amount, reset timestamp.
- Source of truth (provider API, response header, user dashboard, or static published documentation).
- Confidence/freshness and last verification time.

Do not add unlike units (for example, neurons + tokens) into one “total requests left” number.

## 5. Shared quotas across multiple Bots

Every Bot may use the same provider account/key. That does not mean each Bot has a separate quota.

Requirements:
1. Quota reservations are shared across all Bots using the same account/project/organization scope.
2. Reservations must be atomic so two Bots cannot both spend the last known free request.
3. A Bot must not see another Bot's prompts or API key because they share a quota bucket.
4. The UI can show aggregate quota usage to the account owner, but per-Bot usage should be scoped and access-controlled.
5. If the provider only exposes a shared organization cap, report it as shared rather than inventing per-key balances.
6. If the provider does not expose exact remaining quota, mark it unknown and apply a conservative local reservation.
7. Reconcile reservations against provider-reported usage after every request; failed calls may still consume quota.
8. If multiple legitimate provider accounts are configured, keep their scopes separate and respect each account's terms. Do not create/rotate identities or keys to evade a provider's cap.

### Concurrent reservation example

If a free quota has 10 requests remaining and 5 Bots start requests simultaneously:
- The ledger transaction reserves 5 requests before dispatch.
- Each adapter dispatches only after reservation succeeds.
- A sixth request is denied or routed to another eligible provider/local model.
- When the provider reports actual usage, the ledger reconciles the reservation.
- If usage is unknown after a timeout, retain a conservative debit until a safe reconciliation/reset.

## 6. Recurring free vs trial vs paid classification

Use the provider catalog's access classes. Examples from the 2026-12-02 research snapshot:

| Class | Examples | Strict free-only behavior |
| --- | --- | --- |
| Recurring free | Gemini selected models, Groq Free Plan, Cloudflare Workers AI free allocation, OpenRouter free variants | Allowed only when exact model/account entitlement and current quota are verified. |
| Trial / evaluation | Cohere trial key, Cerebras $5 promo, NVIDIA NIM Developer Program, AI21 evaluation, Replicate limited free runs | Blocked unless user explicitly enables a named trial; still not a production guarantee. |
| One-time credits | Together welcome credits, Fireworks promotions, Cerebras credit | Blocked in “no trials” mode; separately show balance/expiry when explicitly enabled. |
| Region/identity-limited quota | Alibaba Model Studio new-user quota | Block unless region, eligibility, identity requirements, expiry and no-auto-billing controls are confirmed. Never bypass identity or age requirements. |
| Paid-only / credit purchase | OpenAI API, Anthropic API, xAI API, Mistral API, SambaNova, normal Fireworks/DeepInfra/Replicate usage | Blocked in strict free-only mode. |
| Retired | GitHub Models | Always disabled. |

An advertised free model does not necessarily mean the API endpoint is free. An aggregator's free model list may change or have different upstream terms. A free trial credit is not a recurring daily/monthly allowance.

## 7. Spend limits and explicit paid opt-in

Strict free-only must not allow a paid request, even if a user previously entered a key with billing enabled.

If paid usage is ever enabled in a separate mode:
- Require an explicit user action for the named provider and account.
- Show exact provider, model, endpoint, pricing unit, estimated cost range, and the configured maximum budget.
- Require a hard maximum per request, per day, and per month.
- Default to no auto-recharge, no auto-purchase, no credit-card changes, and no silent subscription.
- Stop before dispatch if price, output token cap, or total cost cannot be estimated safely.
- Stop at the hard budget boundary; do not treat alerts as hard caps.
- Show that provider-side limits and billing delays may differ from the app's local estimate.
- Provide a clear off switch that immediately blocks new paid dispatches.
- Do not purchase credits, change billing settings, or add payment methods on the user's behalf.

For a teen user, billing/account eligibility must be handled only by an eligible account owner and in accordance with the provider's terms; the app must not encourage bypassing age, identity, or payment requirements.

## 8. Secret handling and key isolation

- Store provider keys in the OS-protected credential store (Windows Credential Manager/DPAPI, macOS Keychain, or Linux Secret Service) or an equivalently protected local secret vault.
- SQLite should store only an opaque secret reference, provider/account metadata, and masked display hint.
- Never store raw keys in chat history, Bot memory, skill text, MCP environment, diagnostics, support bundles, logs, task descriptions, or README.
- Do not inject all provider keys into every Bot PC. The host router holds credentials and makes authenticated requests; Bot guests receive only the response.
- A Bot must not be able to request, read, export, or enumerate another Bot's keys.
- Restrict each provider key to the narrowest account/project scope and available permission set.
- Support revocation and key rotation as user-controlled maintenance actions; do not rotate keys to avoid quota limits.
- Redact authorization headers, query-string secrets, signed URLs, provider response bodies and account identifiers from logs.
- Do not send API keys to model prompts, websites, MCP servers, skills, or browser pages.
- In Local Mode, remote provider keys can remain stored locally but must not be used while the mode is Local only.

## 9. Privacy and data-use policy

A provider can be free but still have different data-use rules. For each provider/model/account, record:
- Whether prompts/completions are used for training or product improvement.
- Retention period for inputs, outputs, logs and metadata.
- Whether Zero Data Retention is available and enabled.
- Processing/storage region.
- Whether the free tier has weaker privacy terms than paid tiers.
- Whether upstream providers receive content through an aggregator.

Examples:
- Gemini free-tier content may be used to improve Google's products; the paid tier has different data-use terms.
- Groq documents default temporary retention for reliability/abuse monitoring, with a ZDR option that disables features requiring retention.
- OpenRouter's upstream provider policy varies by model route; ZDR is available only for eligible providers/endpoints.
- Cloudflare, Cohere, Alibaba, NVIDIA, and other services must be evaluated against their current provider-specific data policies before routing sensitive content.

Strict free-only does not override the user's privacy requirements. If a task includes sensitive user data and no eligible provider meets the retention/region policy, use local inference or ask the user.

## 10. Fallback and exhaustion behavior

When a provider responds with a quota or billing error:

1. Classify the error (rate limit, daily quota, monthly quota, expired trial, billing, auth, model disabled, or provider outage).
2. Record the provider's quota scope and reset information.
3. Do not immediately retry the same exhausted quota.
4. Re-evaluate other eligible free candidates using the same task capabilities and privacy policy.
5. If a compatible free provider exists, fail over while preserving canonical conversation/tool state.
6. If no cloud free candidate exists, use the configured local model.
7. If local inference is unavailable, tell the user the free quota is exhausted and when the next known reset occurs (or say unknown).
8. Never silently select a paid provider, create a new account, or rotate keys to bypass the limit.

Do not describe a temporary 429 as “out of credits” unless the provider error confirms that. A 429 may be a short request-rate limit, a daily cap, or burst protection.

## 11. Tests proving no unexpected paid requests

All tests below should use mocks, fake adapters and a local test ledger. Do not test free-only by intentionally sending billable API requests.

### Policy unit tests

- Strict free-only rejects paid model, paid endpoint, paid account, expired trial, one-time credit, unknown entitlement, and unknown price.
- Free-only accepts only a verified recurring-free model within its actual quota.
- Free + approved trial accepts only the exact named trial, exact model and expiry; rejects any paid continuation.
- Local-only rejects every remote provider, including free APIs and hosted search/voice/connectors.
- Paid mode rejects any request above the configured budget.
- Policy changes between candidate selection and dispatch are rechecked and block the request.

### Quota tests

- Same account with multiple keys shares the correct organization/project/account bucket.
- Different provider accounts are kept separate only when genuinely separate and authorized.
- Multiple Bots racing for remaining quota cannot oversubscribe reservations.
- Unknown quota after timeout is conservatively reserved/debited.
- Provider reset timestamps and `Retry-After` are respected.
- Daily/monthly caps reset only at the provider-documented reset time.
- One-time credits expire and cannot become recurring free.
- Model-specific free/paid differences are enforced even within the same provider.

### Router/failover tests

- A free model returning 429 may fail over to another compatible free model, never a paid model.
- A 402/insufficient-quota error does not trigger an automatic credit purchase or paid fallback.
- A retired model is blocked immediately.
- A provider outage does not cause endless retries or account rotation.
- OpenRouter free variant is selected by exact model/route; a paid upstream is rejected.
- A free-tier model with a data-training policy is blocked when user privacy settings disallow that provider.
- No provider key is present in logs, history, diagnostics, or support bundles.

### Integration assertions

- Instrument every HTTP client and assert the strict-free test suite sends requests only to mock endpoints marked `recurring_free`.
- Add a test adapter that fails the build if any request uses a `paid_only`, `unknown`, or `trial_expired` candidate.
- Assert that no paid endpoint URL or API request is constructed after a quota failure.
- Assert that Local-only mode creates zero outbound network calls from model, voice, computer, search, and connector adapters.
- Assert that all Bots share quota accounting but not credentials or conversation contents.

## 12. Recommended implementation slices after owner approval

1. **Policy contract:** local-only/free-only/trial/paid states and fail-closed dispatch guard.
2. **Entitlement registry:** provider/model access class, pricing source, privacy, region, age/identity eligibility, expiry and verification date.
3. **Quota ledger:** exact scope, atomic reservations, response headers, reconciliation and concurrency tests.
4. **Secret store:** OS-protected keys, opaque references, per-user permissions, redaction.
5. **Router integration:** enforce guard at the final adapter dispatch point; cover chat, compaction, voice, embeddings, search, computer and connectors.
6. **User controls:** Local-only, strict free-only, no-trials, approved-trial and explicit paid mode; clear route and budget display.
7. **Offline tests:** prove no remote egress in Local-only mode and no paid egress in strict free-only mode.

Do not add a “free API pool” UI before the policy and ledger exist. A large list of keys without hard enforcement can create unexpected billing and still fail to respect shared quotas.

## Source files and documentation reviewed

Repository:
- `server/src/env.ts` — current required xAI, Composio and Orgo configuration.
- `server/src/agent/loop.ts` — current xAI model dispatch.
- `server/src/agent/memory.ts` — compaction calls.
- `server/src/voice.ts` — xAI voice calls.
- `server/src/composio.ts` — hosted connector service.
- `server/src/computer.ts` and `server/src/orgo.ts` — hosted computer provider.
- `server/src/db.ts` — current settings, Bot and computer persistence.

Provider documentation:
- [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Groq rate limits](https://console.groq.com/docs/rate-limits)
- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [OpenRouter rate limits](https://openrouter.ai/docs/api/reference/limits)
- [Cohere FAQ](https://docs.cohere.com/v1/docs/cohere-faqs)
- [Cerebras pricing](https://www.cerebras.ai/pricing)
- [Alibaba free quota](https://help.aliyun.com/en/model-studio/new-free-quota)
- [OpenAI usage tiers and rate limits](https://developers.openai.com/api/docs/guides/rate-limits)
- [OpenAI prepaid billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing)
- [Hugging Face inference pricing](https://huggingface.co/docs/inference-providers/pricing)
- [Provider catalog research](provider-catalog.md)

## Verification performed

- Compared current repository configuration and model/voice/computer/connector dispatch paths with the provider catalog and router requirements.
- Documented provider-specific quota scopes and the distinction between recurring free, trial, one-time credit, paid and retired services.
- No provider API requests, billing changes, account creation, key generation, or paid operations were performed.
- No runtime code, schema, dependencies, or tests were changed or run.
