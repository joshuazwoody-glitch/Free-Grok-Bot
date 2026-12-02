# AI model provider catalog: free tiers, trials, and paid-only services

**Status:** Research/design proposal (Task D, P1)  
**Verified:** 2026-12-02  
**Scope:** Public provider documentation only. No accounts were created, no API keys were generated, and no requests were sent.

## Executive summary

A multi-provider router can reduce dependence on one provider, but the claim that a user will “never run out” is not supportable. Quotas change, free models can be removed or overloaded, daily limits are shared at provider/account/project scope, and some advertised “free” offers are one-time credits or consumer chat plans rather than API access.

For a genuine **free-only** mode, the most useful publicly documented recurring options found in this audit are:

1. **Google Gemini API / AI Studio** — free token access for selected models with model/project-specific limits; important free-tier data-use tradeoff.
2. **GroqCloud** — ongoing free developer tier with model-specific request/token/audio limits.
3. **Cloudflare Workers AI** — 10,000 neurons/day on Workers Free; some newer models require paid billing.
4. **OpenRouter free model variants** — 25+ free models and 50 requests/day on the Free plan; free-model limits are shared and paid credits are not part of a strict free-only configuration.

Other providers offer evaluation access, one-time credits, narrow eligibility programs, or no general free API quota. Those must be labeled accurately and must never be silently treated as recurring free capacity.

**Recommendation:** implement a verified provider catalog with four separate access classes: `recurring_free`, `evaluation_or_trial`, `paid_only`, and `retired_or_unavailable`. The free-only router should use only `recurring_free` entries and explicitly opted-in eligible trial credits. Keep local inference as the final fallback. Do not create extra accounts, rotate keys, or spread traffic across identities to evade a provider's published limits.

## 1. Catalog snapshot

“Recurring free” means an ongoing quota that resets on a published cadence, not a one-time welcome credit. Quotas are model-, endpoint-, region-, and account-dependent. The table deliberately avoids inventing a single number where the provider publishes different limits per model.

| Provider | API access class | Free allowance / limitation checked | Main capabilities | API compatibility | Free-only recommendation |
| --- | --- | --- | --- | --- | --- |
| **Google Gemini API (AI Studio)** | <badge color="success">Recurring free</badge> | Selected models have free input/output tokens; RPM/RPD/TPM vary by model and project. Free tier has limited model access. | Text, reasoning, vision, audio/video on supported models, tool/function calling. | Native Gemini API; OpenAI-compatible mode also documented. | **Top choice**, but disclose free-tier data use. |
| **GroqCloud** | <badge color="success">Recurring free</badge> | Free Plan has per-model RPM/RPD/TPM/TPD and audio-second caps. Example published limits include 30 RPM, 1,000 RPD, 8K TPM, 200K TPD for selected chat models; check exact model row and account Limits page. | Fast text/reasoning, vision on supported models, speech-to-text and text-to-speech endpoints. | OpenAI-compatible chat/responses endpoints for supported features. | **Top choice** for fast chat/coding; check model-specific cap. |
| **Cloudflare Workers AI** | <badge color="success">Recurring free</badge> | 10,000 Neurons/day on Workers Free; resets 00:00 UTC. Usage varies by model. Some newer models require paid billing method. | Text, vision, embeddings, image/audio tasks depending on model catalog. | REST and Workers binding; endpoint compatibility varies. | **Good secondary**, but maintain per-model neuron accounting. |
| **OpenRouter (free variants)** | <badge color="success">Recurring free</badge> | Free plan lists 25+ free models, 4 providers, 50 requests/day; free variants are capped at 20 RPM. Buying at least $10 credits raises the free-model daily cap, but that is not free-only. | Multi-provider model catalog; text, vision, reasoning, tools depend on selected model/provider. | OpenAI-compatible API. | **Useful aggregator**; strict free-only cap is 50/day. |
| **Cohere** | <badge color="warning">Evaluation key</badge> | Free trial key: Chat endpoint 20 calls/minute; Embed endpoint 5 calls/minute; other endpoints 1,000 calls/month. Production keys are metered/paid. | Chat, embeddings, reranking, classification; model/endpoint-specific. | Native Cohere API/SDK; not a drop-in OpenAI equivalent for every feature. | Good for embeddings/reranking tests, **not production free capacity**. |
| **Cerebras Inference** | <badge color="warning">One-time credit</badge> | Developer tier provides a one-time $5 promotional credit; valid payment method required; expires 30 days after activation; no automatic paid enrollment. Developer tier is for evaluation/experimentation, not production. | High-throughput inference for a limited public model set; text/tool use varies by model. | OpenAI-compatible endpoint. | Benchmark candidate only; **not recurring free**. |
| **NVIDIA NIM / API Catalog** | <badge color="warning">Developer evaluation</badge> | NVIDIA Developer Program members get free hosted API endpoint access for prototyping and downloadable NIM microservices for research/development/experimentation on up to 16 GPUs. Production use requires NVIDIA AI Enterprise licensing. No fixed public API quota found in the cited FAQ. | Text, vision, embeddings, and other model microservices depending on catalog. | OpenAPI/standardized model APIs; model-specific. | Useful for testing NVIDIA models; **do not rely on it as production free capacity**. |
| **Alibaba Cloud Model Studio (Qwen)** | <badge color="warning">New-user quota</badge> | Selected model quotas, typically 1M tokens/model, valid 90 days; free quota only in China (Beijing). Requires identity verification. Free quota is shared across account/RAM users. After exhaustion, pay-as-you-go can start unless Free Quota Only is enabled. | Qwen text/reasoning/vision/audio/embeddings by model. | OpenAI-compatible mode and native APIs; region/model specific. | **Not a general U.S. free tier**; strict free-only must not use it unless the user is eligible and Free Quota Only is confirmed. |
| **Together AI** | <badge color="warning">Welcome credits</badge> | Official model pages say new accounts receive free credits; public amount and expiry are not specified on the page checked. Usage after credits is paid. | Large open-model catalog; text, vision, tool calling, embeddings and other tasks by model. | OpenAI-compatible API. | Trial only until the exact credit balance/expiry is confirmed. |
| **Fireworks AI** | <badge color="warning">Paid; promo unconfirmed</badge> | Current pricing is prepaid pay-per-token. Older promotional pages mention small welcome credits, but current pricing does not promise an ongoing free inference quota. A free training promotion ended 2026-11-30 and was not free inference. | Broad text/vision catalog, tool calling, embeddings and training. | OpenAI-compatible API. | Treat as **paid-only** unless the user's current console explicitly shows an unexpired credit grant. |
| **DeepInfra** | <badge color="warning">Special eligibility credits</badge> | No general recurring free quota confirmed. DeepStart offers large credits to qualifying early-stage startups (eligibility includes funding/age criteria); a separate NVIDIA Inception offer is restricted to program members. | Broad open-model serverless catalog, text/vision, tool calling, embeddings and other tasks by model. | OpenAI-compatible API. | Not a general free source; special programs are not user-wide free tiers. |
| **Hugging Face Inference Providers** | <badge color="warning">Allowance unconfirmed</badge> | Official documentation is inconsistent: one pricing page says Free users get $0.10/month (subject to change), while the newer `main` docs say Free users get no included credits. Treat the free allowance as **zero/unconfirmed** for strict routing. | 200+ models via multiple inference partners; text, vision, audio, embeddings by provider/model. | Inference Providers chat-completions API and SDKs; provider-specific capabilities. | Good catalog/aggregator, but don't promise free capacity. |
| **Mistral API** | <badge color="danger">No free API use</badge> | Free mode includes monthly allowance for Vibe/Studio, but API requests are not included; API calls fail with 402 until pay-as-you-go/prepaid credits or an eligible paid plan is enabled. | Text, reasoning, code, vision/audio on selected models; embeddings/OCR. | OpenAI-compatible chat completions for supported models. | Do not list as a free API source. |
| **SambaNova Cloud** | <badge color="danger">Credit purchase required</badge> | The “Free” plan says add a payment method and purchase credits before requests. It is not a no-cost recurring API tier. | Fast open-model text inference; model/tool support varies. | OpenAI-compatible API for supported chat endpoints. | Exclude from free-only routing. |
| **GitHub Models** | <badge color="danger">Retired</badge> | Fully retired July 30, 2026; playground, catalog, inference API, and BYOK are unavailable. | None; service retired. | None. | Remove from catalogs and migration docs. |
| **OpenAI API** | <badge color="danger">No general free API grant</badge> | API usage is billed. New prepaid API accounts require a minimum $5 credit purchase. Current rate-limit docs list a “Free” usage tier only for eligible geographies with a $100/month usage limit; this is a usage ceiling, not a confirmed $100 free-credit grant. Separate API-credit benefits apply only to eligible paid ChatGPT subscriptions/workspaces. | Text, reasoning, vision, audio, image, tools, agents; model-specific. | Native Responses API and Chat Completions. | Do not count as recurring free API for a general Free account. ChatGPT Free is separate from API billing. |
| **Anthropic Claude API** | <badge color="danger">No self-serve free tier</badge> | Current Claude Platform pricing FAQ says no free tier or self-serve trial and no new-account free credits; minimum prepaid purchase is $5. Certain paid Claude plans may include API credits, which are not a general free tier. | Text, reasoning, vision, tool use, embeddings not a primary offering. | Native Messages API; compatibility adapters vary. | Exclude from free-only routing. Claude web Free is not Claude API. |
| **xAI API (Grok)** | <badge color="danger">Paid API</badge> | API is billed per token. The Console Playground can be used to test, but that does not make API inference free. | Text/reasoning, vision, audio, image/video features by model. | OpenAI-compatible endpoints for supported APIs. | Keep optional paid provider; no recurring free API quota found. |
| **Perplexity API** | <badge color="danger">Paid API</badge> | Consumer Perplexity Free search is a separate product; API Platform usage is billed. No recurring free API quota confirmed in the official API documentation checked. | Search-grounded answers and model API features by endpoint/plan. | Native API; compatibility depends on endpoint. | Do not count consumer free searches as API credits. |
| **Replicate** | <badge color="warning">Limited free model runs</badge> | Selected models can be run for a limited number of free trials; provider says these are not free forever. Continued use requires billing/credits. Prepaid credit must be purchased. | Wide model catalog, especially image/audio/video and hosted open models; not primarily a general chat router. | Prediction API; model-specific schemas. | Useful for trying specific models, not recurring free chat capacity. |
| **AI21 Labs** | <badge color="warning">Evaluation-only</badge> | Terms allow AI21 to offer free evaluation products/pilots; default evaluation period may be 30 days unless otherwise specified. These are internal evaluation only, not production entitlements. | Text generation/reasoning and task-specific APIs by model. | Native API; compatibility varies. | Do not rely on it as an ongoing free tier. |

**Count:** 21 providers/services reviewed. Only the four marked recurring free should be considered stable candidates for a strict free-only pool; even those have caps, model availability conditions, and change risk.

## 2. Provider notes and source-backed details

### Google Gemini API / AI Studio

- Official pricing page lists free input/output tokens for selected models and limited model access.
- RPM/RPD/TPM limits vary by model, account, project, and tier; the router should read the current model/limits catalogue instead of embedding a single global number.
- Free-tier content is used to improve Google's products. Paid tier states content is not used to improve products. This is a material privacy distinction for user conversations and code.
- Some grounding tools are not available on the free tier for newer model families; model and tool pricing are separate.
- Use a model capability registry because a model's text, vision, audio, video, function-calling, and grounding support can differ.
- Sources: [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing), [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [Gemini API terms/data use](https://ai.google.dev/gemini-api/terms).

### GroqCloud

- Official Free Plan table is model-specific. Examples checked: selected GPT-OSS/Qwen models list 30 RPM, 1,000 RPD, 8K TPM, and 200K TPD; speech-to-text models have separate audio-second limits.
- Limits apply at organization level, not individual API key level. The account Limits page is the authoritative source for exact current values.
- Response headers include remaining/reset information and `Retry-After`; router should store provider-reported quota scopes and wait for reset rather than retrying immediately.
- By default, Groq does not retain inference inputs/outputs; it may temporarily retain them up to 30 days for reliability/abuse monitoring. ZDR can be enabled, which disables features that require retention. Usage metadata is still retained.
- Source: [Groq rate limits](https://console.groq.com/docs/rate-limits), [Groq data handling](https://console.groq.com/docs/your-data), [Groq OpenAI compatibility](https://console.groq.com/docs/openai).

### Cloudflare Workers AI

- Free allocation is 10,000 Neurons/day and resets at 00:00 UTC.
- Paid Workers plan charges $0.011 per 1,000 Neurons above the included allocation; exceeding a free-plan limit causes requests to fail unless the user upgrades.
- Some listed models require a paid billing method even though Workers AI has a free allocation. The catalog must store model-specific billing eligibility.
- A neuron is not a token: consumption depends on model and task, so don't convert the allowance into a fixed token promise.
- Source: [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Workers AI models](https://developers.cloudflare.com/workers-ai/models/).

### OpenRouter

- Free plan lists 25+ free models, 4 providers, and 50 requests/day. Free variants are limited to 20 requests/minute.
- The 1,000 requests/day free-model limit requires at least $10 of credits purchased; that must never be presented as a free-tier benefit.
- Free model inventory and provider capacity change. Each free model is an individual route with its own capabilities, provider and availability.
- OpenRouter says prompt/response content is not logged by default unless the user opts into logging or content is flagged for CSAM review; request metadata remains. ZDR routing can restrict requests to endpoints marked ZDR-eligible, but content still leaves the device and is processed by the upstream provider.
- ZDR is an endpoint-level policy, not a guarantee that all models/providers have identical retention or residency.
- Sources: [OpenRouter pricing](https://openrouter.ai/pricing), [free model collection](https://openrouter.ai/collections/free-models/), [rate limits](https://openrouter.ai/docs/api/reference/limits), [provider privacy registry](https://openrouter.ai/Providers), [ZDR details](https://openrouter.ai/blog/insights/zero-data-retention/).

### Cohere

- Every new user receives a trial key. Trial keys are free but limited; official FAQ examples specify 20 calls/minute for Chat and 5 calls/minute for Embed. Other endpoints have a 1,000 calls/month limit.
- Production keys are paid and intended for public-facing/production use. Do not label trial access as production capacity.
- Native API supports chat, embeddings and reranking; endpoint limits differ.
- Sources: [Cohere FAQ](https://docs.cohere.com/v1/docs/cohere-faqs), [going live](https://docs.cohere.com/docs/going-live).

### Cerebras

- Current Developer pricing describes an exploration/evaluation tier, not production capacity.
- The $5 promotional credit requires a valid payment method and expires 30 days after activation. Cerebras states it will not automatically enroll or charge the user when the promo expires/exhausts; API/Playground access pauses until separately purchased PayGo credits.
- Models, features, capacity and performance are subject to availability.
- Source: [Cerebras pricing](https://www.cerebras.ai/pricing).

### NVIDIA NIM

- NVIDIA Developer Program members have free API endpoints for prototyping and can download NIM microservices for research, application development and experimentation on up to 16 GPUs.
- This is not an unlimited public API quota or a production license. NVIDIA's FAQ says production use requires an NVIDIA AI Enterprise license; a separate 90-day enterprise trial is an evaluation.
- Self-hosted NIM is designed for NVIDIA CUDA infrastructure; it is not a free generic Windows CPU fallback.
- Source: [NVIDIA NIM FAQ](https://docs.api.nvidia.com/nim/docs/product).

### Alibaba Cloud Model Studio

- New-user quotas apply only to eligible models in China (Beijing), not other regions.
- Typical quota is 1,000,000 tokens per model and expires after 90 days; quotas for different models are independent.
- Identity verification is required before activation. The account and RAM users share the quota.
- After quota exhaustion, pay-as-you-go can begin automatically unless the user enables Free Quota Only; the safe app must not rely on a default-off protection.
- This is a temporary, region-specific new-user quota, not a recurring global free tier.
- Sources: [new-user free quota](https://help.aliyun.com/en/model-studio/new-free-quota), [free quota adjustment notice](https://help.aliyun.com/en/model-studio/new-free-quota-validity-adjustment), [model pricing](https://help.aliyun.com/en/model-studio/model-pricing).

### Hugging Face Inference Providers

- The versioned pricing page says free users receive $0.10 monthly credits, subject to change.
- The newer `main` pricing documentation says free users receive no included credits.
- Treat this documentation conflict as unresolved and assign $0 available credit in strict free-only routing until the user's billing dashboard confirms a current credit grant.
- Hugging Face routes requests to external inference partners. Model availability, capability, privacy, retention and data region can depend on the selected provider. The HF token does not make the upstream model local.
- Sources: [versioned pricing](https://huggingface.co/docs/inference-providers/pricing), [current main pricing](https://huggingface.co/docs/inference-providers/main/pricing), [provider overview](https://huggingface.co/docs/inference-providers/index).

### Other services

- **Together AI:** model pages state that new accounts receive free credits, but the amount/expiry is not stated on the checked official model page. Record the actual account balance and expiry; treat it as one-time evaluation credit, not recurring free usage. [Example model page](https://www.together.ai/models/llama-4-scout).
- **Fireworks AI:** current inference pricing is prepaid pay-per-token; no recurring free inference tier was confirmed. A temporary free training offer ended November 30, 2026 and was not free inference. Older pages mention promotional credits, but the current pricing page does not promise a universal grant. [Pricing](https://fireworks.ai/pricing), [inference](https://fireworks.ai/product/inference).
- **DeepInfra:** normal serverless usage is paid. DeepStart is restricted to eligible startups and credits expire one year after approval; a separate NVIDIA Inception offer requires program membership. [Pricing](https://deepinfra.com/pricing), [DeepStart eligibility](https://deepinfra.com/deepstart), [NVIDIA Inception offer](https://deepinfra.com/blog/nvidia-inception-deepstart).
- **Mistral:** free mode has no API usage. API calls fail with 402 until prepaid credits/pay-as-you-go or an eligible paid plan is enabled. [Usage limits](https://docs.mistral.ai/admin/billing-usage/usage-limits).
- **SambaNova:** its Free plan requires adding a payment method and purchasing credits. [Plans](https://cloud.sambanova.ai/plans).
- **GitHub Models:** retired July 30, 2026; do not ship a connector or key field for it. [Official retirement notice](https://github.blog/changelog/2026-07-01-github-models-is-being-fully-retired-on-july-30-2026/), [retired docs](https://docs.github.com/en/github-models).
- **OpenAI API:** billed API access is separate from ChatGPT Free. Prepaid API accounts require an initial $5 credit purchase; any eligible API credits are explicit account/plan benefits, not a general free quota. The rate-limit guide's “Free” usage tier is geographically gated and lists a $100/month usage limit; do not treat that as a $100 free-credit grant. [Prepaid billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing), [rate-limit tiers](https://developers.openai.com/api/docs/guides/rate-limits), [eligible subscription API credits](https://developers.openai.com/api/docs/guides/chatgpt-api-credits).
- **Anthropic API:** current pricing FAQ says there is no free tier or self-serve trial and new API accounts do not receive free credits. Claude consumer Free access is separate from API. [Claude Platform pricing](https://platform.claude.com/docs/en/about-claude/pricing).
- **xAI API:** API usage is billed per token; the Console Playground can be used for testing but does not create a free API quota. [xAI API pricing](https://docs.x.ai/developers/pricing), [xAI API FAQ](https://x.ai/api).
- **Perplexity:** consumer Free plan includes limited search/model features, but that is not API Platform credit. No recurring free API quota was confirmed in the public API documentation checked. [Consumer plans](https://www.perplexity.ai/enterprise/pricing), [API docs](https://docs.perplexity.ai/).
- **Replicate:** selected models are available for a limited number of free runs, but Replicate explicitly says they are not free forever. Continued API use requires billing/credits. [Billing](https://replicate.com/docs/topics/billing), [free model collection](https://replicate.com/collections/try-for-free), [prepaid credits](https://replicate.com/docs/topics/billing/prepaid-credit).
- **AI21 Labs:** free evaluation products/pilots may be offered, default evaluation period can be 30 days unless otherwise specified, and evaluation use is internal-only rather than production. [Terms of Use](https://www.ai21.com/terms-policies/terms-of-use/).

## 3. Capability registry requirements

Do not store a provider as simply `free: true`. Use model-level and account-level facts.

Suggested provider account fields:

```ts
interface ProviderAccount {
  providerId: string;
  accountId: string;              // opaque local identifier, never expose secret
  credentialRef: string;          // OS secret-store reference
  accessClass:
    | 'recurring_free'
    | 'evaluation_or_trial'
    | 'paid_only'
    | 'retired_or_unavailable';
  region?: string;
  verifiedAt: string;
  termsVersion?: string;
  ageEligibilityConfirmed?: boolean;
  paymentMethodOnFile?: boolean;
  freeOnlyProtectionEnabled?: boolean;
  enabled: boolean;
}
```

Suggested model entitlement fields:

```ts
interface ModelEntitlement {
  providerId: string;
  modelId: string;
  capabilities: Array<
    'chat' | 'reasoning' | 'coding' | 'vision' | 'audio_in' |
    'audio_out' | 'video_in' | 'tool_calling' | 'json' |
    'embeddings' | 'reranking'
  >;
  apiProtocol: 'openai_chat' | 'openai_responses' | 'native' | 'other';
  accessClass: ProviderAccount['accessClass'];
  freeQuota?: {
    unit: 'requests' | 'tokens' | 'neurons' | 'credits' | 'seconds';
    amount: number;
    period: 'minute' | 'hour' | 'day' | 'month' | 'one_time';
    resetAt?: string;
    scope: 'key' | 'account' | 'organization' | 'project' | 'provider';
  };
  paymentMethodRequired?: boolean;
  regionAllowlist?: string[];
  privacy: {
    promptRetention: 'none' | 'temporary' | 'persistent' | 'unknown';
    retentionDays?: number;
    trainingUse: 'no' | 'yes' | 'opt_in' | 'unknown';
    dataRegion?: string;
    zeroRetentionAvailable?: boolean;
  };
  lastVerifiedAt: string;
  sourceUrls: string[];
}
```

Important: these are conceptual types, not implementation instructions to copy into the runtime before the owner approves the router design.

## 4. Free-only routing rules

1. **Hard fail closed:** if the account/model entitlement is unknown, expired, or unverified, do not send a request in strict free-only mode.
2. **Separate free vs paid credentials:** a key can have paid billing enabled even if the provider also has a free allocation. Strict mode must require an explicit provider-side free-only switch where available or use local spend/quota controls plus an account with no payment method.
3. **No surprise charge:** never switch from a free model to a paid model or paid fallback automatically.
4. **No limit evasion:** do not rotate multiple keys/accounts to bypass one provider's organization, account, daily, or monthly cap. Respect the provider's stated quota scope.
5. **Track the real quota scope:** Groq limits apply at organization level; Cloudflare allocation is account/day; OpenRouter free-model caps apply to the free plan; Gemini limits are model/project-specific.
6. **Honor response headers:** store `Retry-After`, rate-limit remaining, and reset timestamps when exposed. Do not retry sooner than requested.
7. **No blind retries:** a failed call may have consumed quota. Retry only transient failures and within bounded policy; never retry quota exhaustion as if it were a network error.
8. **Capability match before fallback:** vision tasks require vision models; tool-call turns require models with supported tool calling; audio and JSON requirements must be preserved.
9. **Context-safe fallback:** retain the original conversation and tool-call state; convert only supported request fields; never silently drop images, tool results, or reasoning requirements.
10. **User-visible choice:** show provider/model selected, access class, current known remaining quota, and why a fallback was selected.
11. **Local final fallback:** when no eligible free cloud model remains, use the configured local model or report that all free providers are unavailable.
12. **Quota uncertainty:** if provider quota cannot be queried, label it unknown; do not estimate remaining capacity from past average use.
13. **Account and age terms:** use only accounts the user is legally eligible to hold and use. Do not bypass age, identity, regional, or payment requirements.
14. **Privacy:** route sensitive prompts only to providers whose data-handling policy the user has accepted. A free tier may have different data-use terms from a paid tier.
15. **Terms changes:** periodically revalidate pricing, free-tier availability, retention policy, model IDs, and terms; disable stale entries rather than continuing on old assumptions.

## 5. Recommended initial free pool

| Priority | Provider | Use | Reason |
| --- | --- | --- | --- |
| 1 | Google Gemini | General, long context, vision, multimodal | Broad free model access, but the free data-use policy must be shown clearly. |
| 2 | Groq | Fast text, coding, reasoning, speech transcription | Clear model-specific rate-limit docs and OpenAI-compatible interface. |
| 3 | Cloudflare Workers AI | General open models, embeddings, selected multimodal | Daily free neuron allocation and broad model catalog; enforce model-specific paid exceptions. |
| 4 | OpenRouter free variants | Backup model diversity | One API across several upstreams, but strict free tier is capped at 50/day and upstream privacy varies. |
| 5 | Local Ollama/llama.cpp | Offline fallback and private work | No provider quota; limited by the user's own hardware. |

Cohere, Cerebras, NVIDIA NIM, Together, and Alibaba should be visible in the catalog as trial/evaluation or eligibility-limited options, not counted as reliable recurring free capacity.

## 6. What this means for “almost never run out”

A provider pool can reduce interruptions, but it cannot guarantee that the user will never run out:

- Free allocations can be changed or removed.
- Popular free models can become overloaded or temporarily unavailable.
- Some providers have shared daily caps across models or accounts.
- Free tiers can exclude the newest/strongest models or tool features.
- Trial credits expire and may require a payment method.
- A provider can change its terms, retention, region eligibility, or API protocol.
- A router cannot legally or reliably multiply the same provider quota by creating extra keys or accounts.

The honest target is: **use the best currently eligible free model, fall back to another provider only within its own limits, and finish locally when cloud free quotas are exhausted.** The app must never silently switch to paid usage.

## 7. Acceptance checklist

- Catalog has at least 15 provider entries and no more than 25 active candidates; retired providers are marked unavailable.
- Every free-tier claim links to an official provider source and includes a last-verified date.
- Recurring free, one-time credit, evaluation, paid-only, and retired states are distinct.
- Free-only mode rejects unknown entitlements and never calls paid models.
- Provider-specific quota scope is stored correctly (key/account/project/organization/provider).
- Rate-limit headers and reset timestamps are respected; no key rotation or account rotation to evade caps.
- Free-model inventory and capability support are model-level, not provider-level assumptions.
- Gemini free-tier data use and OpenRouter upstream privacy are clearly disclosed.
- Alibaba regional/identity requirements and free-quota auto-billing risk are disclosed; no identity bypass.
- The app never treats ChatGPT Free, Claude Free, or Perplexity Free consumer plans as free API credits.
- GitHub Models is absent from active routing because it is retired.
- All provider keys are stored in OS-protected secret storage; never logged or exposed to Bots.
- When all free providers are exhausted, the router selects local inference or reports no free route; it never falls back to a paid endpoint.
- No application integration or account creation was performed as part of this research.

## 8. Official sources

- [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) · [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Groq rate limits](https://console.groq.com/docs/rate-limits) · [data controls](https://console.groq.com/docs/your-data) · [OpenAI compatibility](https://console.groq.com/docs/openai)
- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [model catalog](https://developers.cloudflare.com/workers-ai/models/)
- [OpenRouter pricing](https://openrouter.ai/pricing) · [free model collection](https://openrouter.ai/collections/free-models/) · [rate limits](https://openrouter.ai/docs/api/reference/limits) · [provider privacy registry](https://openrouter.ai/Providers) · [ZDR](https://openrouter.ai/blog/insights/zero-data-retention/)
- [Cohere FAQ](https://docs.cohere.com/v1/docs/cohere-faqs) · [trial-to-production guidance](https://docs.cohere.com/docs/going-live)
- [Cerebras pricing](https://www.cerebras.ai/pricing)
- [NVIDIA NIM FAQ](https://docs.api.nvidia.com/nim/docs/product)
- [Alibaba new-user free quota](https://help.aliyun.com/en/model-studio/new-free-quota) · [validity adjustment](https://help.aliyun.com/en/model-studio/new-free-quota-validity-adjustment) · [model pricing](https://help.aliyun.com/en/model-studio/model-pricing)
- [Hugging Face versioned pricing](https://huggingface.co/docs/inference-providers/pricing) · [current main pricing](https://huggingface.co/docs/inference-providers/main/pricing)
- [Together AI model page](https://www.together.ai/models/llama-4-scout)
- [Fireworks pricing](https://fireworks.ai/pricing) · [inference product](https://fireworks.ai/product/inference)
- [DeepInfra pricing](https://deepinfra.com/pricing) · [DeepStart](https://deepinfra.com/deepstart) · [NVIDIA Inception offer](https://deepinfra.com/blog/nvidia-inception-deepstart)
- [Mistral API usage and rate limits](https://docs.mistral.ai/admin/billing-usage/usage-limits)
- [SambaNova plans](https://cloud.sambanova.ai/plans)
- [GitHub Models retirement notice](https://github.blog/changelog/2026-07-01-github-models-is-being-fully-retired-on-july-30-2026/) · [retired docs](https://docs.github.com/en/github-models)
- [OpenAI prepaid API billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing) · [usage tiers/rate limits](https://developers.openai.com/api/docs/guides/rate-limits) · [subscription API credits](https://developers.openai.com/api/docs/guides/chatgpt-api-credits)
- [Anthropic Claude Platform pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- [xAI API pricing](https://docs.x.ai/developers/pricing) · [xAI API FAQ](https://x.ai/api)
- [Perplexity consumer plans](https://www.perplexity.ai/enterprise/pricing) · [API docs](https://docs.perplexity.ai/)
- [Replicate billing](https://replicate.com/docs/topics/billing) · [free model trials](https://replicate.com/collections/try-for-free) · [prepaid credit](https://replicate.com/docs/topics/billing/prepaid-credit)
- [AI21 terms](https://www.ai21.com/terms-policies/terms-of-use/)

## Verification performed

- Reviewed official provider pricing, free-tier, rate-limit, privacy, and terms documentation available on 2026-12-02.
- Cross-checked the repository's existing xAI provider integration and the provider-pooling requirements from Task E/PR #9.
- No provider accounts were created, no API keys were generated or stored, and no API requests were sent.
- Free-tier details can change after this date; the runtime must revalidate and fail closed rather than assuming this snapshot stays current.
