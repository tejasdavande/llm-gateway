# llm-gateway

One HTTP API in front of several LLM providers (OpenAI, Anthropic, and Llama through Ollama or a hosted provider), built on NestJS.

Every backend that calls an LLM ends up rebuilding the same things: a client per provider, retries, a fallback when one provider is down, limits so a single user can't burn the monthly budget, a cache for repeated prompts, and a record of what each request cost. This service does that once, so applications send one request format and get one response format whichever model answers it.

## Tech stack

Node.js 22, TypeScript, NestJS 11, OpenAI and Anthropic SDKs, Redis 7 (ioredis), PostgreSQL 16 with Prisma 7, class-validator, Jest, Docker, GitHub Actions.

## Quick start

```
docker compose up -d redis postgres
cp .env.example .env
# set ADMIN_API_KEY in .env, e.g. to the output of: openssl rand -hex 32
npm install
npm run migrate:deploy
npm run start:dev
```

Or run the API in Docker too: `cp .env.example .env && docker compose up --build`, after applying migrations from the host with `npm run migrate:deploy`. All settings are listed in `.env.example`.

`npm install` also runs `prisma generate`, which writes the typed client to `src/generated/prisma` (gitignored). After changing `prisma/schema.prisma`, add a migration (`npm run migrate:dev -- --name <change>`) and run `npx prisma generate`, because Prisma 7's `migrate dev` no longer regenerates the client.

`GET /health` returns `{"status":"ok","redis":"up","postgres":"up"}`, or 503 naming whichever is down. The app still boots without either and reconnects when they come back.

## API

| Method | Path | Notes |
|---|---|---|
| `GET` | `/health` | 200 when Redis answers a ping and Postgres a `SELECT 1`, each within 1s, else 503 |
| `POST` | `/v1/chat/completions` | one chat completion from the provider named in `model`, see below. Needs a client API key |
| `POST` | `/v1/chat/completions/stream` | the same request, answered as server-sent events, see [Streaming](#streaming). Needs a client API key |
| `POST` | `/admin/api-keys` | create a client key from `{ "name", "requestsPerMinute"?, "monthlyTokenBudget"? }` (name 1-100 characters). Admin key |
| `GET` | `/admin/api-keys` | list keys, newest first, revoked ones included. Admin key |
| `PATCH` | `/admin/api-keys/:id` | change a key's `requestsPerMinute` (1-100000, `null` for the default) or `monthlyTokenBudget` (1-2000000000, `null` for no budget). Admin key |
| `GET` | `/admin/api-keys/:id/usage` | tokens the key used this month, `{ month, tokensUsed, monthlyTokenBudget }`, 503 when Redis is down. Admin key |
| `GET` | `/admin/api-keys/:id/completions` | the key's answered requests, newest first, see below. `limit` (1-100, default 20), `before` (`nextCursor` of the last page). Admin key |
| `GET` | `/admin/api-keys/:id/costs` | what the key spent in a UTC month, in total and per model. `month` (`YYYY-MM`, default the current one). Admin key |
| `DELETE` | `/admin/api-keys/:id` | revoke a key, 204. Revoking it again changes nothing. Admin key |
| `PUT` | `/admin/model-prices` | set or replace a model's price, see below. Admin key |
| `GET` | `/admin/model-prices` | list prices by model. Admin key |
| `DELETE` | `/admin/model-prices?model=<provider>/<model>` | remove a price, 204, or 404 if there is none. Admin key |
| `POST` | `/admin/prompts/:name/versions` | add a version of a prompt from `{ "template" }`, see below. Creates the prompt if the name is new. Admin key |
| `GET` | `/admin/prompts` | list prompts with their active and latest version. Admin key |
| `GET` | `/admin/prompts/:name` | one prompt with all its versions, newest first. Admin key |
| `PUT` | `/admin/prompts/:name/active-version` | make `{ "version" }` the active one, 204, or 404 if it doesn't exist. Admin key |

### API keys

Every client gets its own key, sent as `Authorization: Bearer <key>`. Keys are managed with the admin key from `ADMIN_API_KEY`, sent the same way:

```
curl -X POST http://localhost:3000/admin/api-keys -H "authorization: Bearer $ADMIN_API_KEY" \
  -H 'content-type: application/json' -d '{"name":"billing-service"}'
```

The response is the only place the full `key` appears. Postgres stores its SHA-256 hash, plus the first 12 characters (`keyPrefix`) so a key can be recognised in the list. The key is 32 random bytes, so a plain fast hash is enough: there is nothing to guess with a dictionary.

Each request looks the key up in Postgres, so a revoked key stops working on the next request. If Postgres is down the gateway answers 503 instead of letting requests through. The admin key only opens `/admin` routes, not chat.

### Rate limits

Each key may send `requestsPerMinute` chat requests, or `RATE_LIMIT_REQUESTS_PER_MINUTE` (default 60) when it has no limit of its own. The counter is in Redis, so every gateway instance shares it. Every authenticated request counts, including ones that fail, and retries and fallbacks inside the gateway don't count again.

Responses carry `x-ratelimit-limit`, `x-ratelimit-remaining` and `x-ratelimit-reset` (seconds until the next window). Over the limit the answer is 429 with `retry-after`, and no provider is called.

Windows are fixed clock minutes, which costs one counter per key. The tradeoff is that a client can send up to twice its limit in a short burst across a minute boundary. If Redis is down requests are let through, without the headers: an outage of the counter shouldn't stop every client.

### Token budgets

A key with a `monthlyTokenBudget` is refused with 429 `monthly token budget used up` once it has used that many tokens in the current UTC month. `retry-after` is the time until the next month. Input and output tokens both count, as the provider reports them. Failed requests and cached answers count nothing. Usage is counted for keys without a budget too.

The budget is checked before the call and the tokens are added after it, because the output length isn't known in advance. The request that crosses the line still completes, and requests running at the same time can each go over, so treat the budget as a stop, not an exact cap.

If Redis is down, keys with a budget get 503, since the gateway can't tell whether they may still spend. Keys without one keep working. If Redis goes down during a call, the answer is still returned and the uncounted tokens are logged.

### Request records

Every answered request is stored in Postgres (`completion_records`) under the `id` from its response:

```json
{
  "completions": [
    {
      "id": "e16280a7-c9de-48ab-9d96-2b8f5ee14afc",
      "requestedModel": "openai/gpt-4.1-mini",
      "provider": "openai",
      "model": "gpt-4.1-mini-2025-04-14",
      "usage": { "inputTokens": 9, "outputTokens": 2 },
      "cached": false,
      "interrupted": false,
      "latencyMs": 412,
      "costUsd": "0.0000068",
      "prompt": { "name": "support-reply", "version": 2 },
      "createdAt": "2026-12-28T09:30:00.000Z"
    }
  ],
  "nextCursor": null
}
```

`provider` and `model` are what answered, which differs from `requestedModel` after a fallback. `latencyMs` covers retries and fallbacks. `prompt` is the stored prompt version the request used, or `null`. `interrupted` marks a stream that broke or lost its client, whose `usage` may be an estimate. Prompts and answers are not stored here, and failed requests are not recorded. If the row can't be written the client still gets its answer, and the failure is logged with the request id.

### Model prices and cost

The gateway ships without prices, because providers change them. Set them per model, in USD per million tokens with up to 6 decimals:

```
curl -X PUT http://localhost:3000/admin/model-prices -H "authorization: Bearer $ADMIN_API_KEY" \
  -H 'content-type: application/json' \
  -d '{"model":"openai/gpt-4.1-mini","inputUsdPerMillion":0.4,"outputUsdPerMillion":1.6}'
```

`model` is the id clients send, not the versioned name the provider reports. Each request record then gets a `costUsd`, a decimal string so nothing is lost to floating point. After a fallback it uses the price of the model that answered.

- The cost is fixed when the request is answered. Changing a price later doesn't rewrite old records.
- `costUsd` is `null` when the model had no price, and `"0"` for a cached answer.
- `GET /admin/api-keys/:id/costs` adds the records up by the provider and model that answered, most expensive first. Requests without a price are left out of the cost and counted in `unpricedRequests`, so an incomplete total is visible. Token counts leave out cached answers.
- Provider discounts for cached prompt tokens are not applied, so the cost can be higher than the invoice.

### Prompt versions

A prompt has a name (lowercase letters, digits, `-` and `_`, up to 100 characters) and numbered versions:

```
curl -X POST http://localhost:3000/admin/prompts/support-reply/versions \
  -H "authorization: Bearer $ADMIN_API_KEY" -H 'content-type: application/json' \
  -d '{"template":"You answer support questions about {{product}}. Reply in {{language}}."}'
```

- A version never changes once added. An edit is a new version, numbered one higher.
- The first version is active straight away. Later ones only become active through `PUT /admin/prompts/:name/active-version`, which also rolls back to an older one.
- `{{name}}` marks a variable (letters, digits and `_`, not starting with a digit). The response lists the ones it found in `variables`. Any other braces are plain text.

### Chat completions

```
curl -X POST http://localhost:3000/v1/chat/completions -H "authorization: Bearer $GATEWAY_KEY" \
  -H 'content-type: application/json' \
  -d '{"model":"openai/gpt-4.1-mini","messages":[{"role":"user","content":"Say hello"}],"maxTokens":64}'
```

```json
{
  "id": "e16280a7-c9de-48ab-9d96-2b8f5ee14afc",
  "provider": "openai",
  "model": "gpt-4.1-mini-2025-04-14",
  "content": "Hello!",
  "finishReason": "stop",
  "usage": { "inputTokens": 9, "outputTokens": 2 },
  "fallbackFrom": [],
  "cached": false,
  "prompt": null
}
```

`model` is `<provider>/<model>`, with `openai`, `anthropic` or `ollama` as the provider. The part after the first slash goes to the provider unchanged, so `openai/gpt-4.1-mini` calls OpenAI's `gpt-4.1-mini`, `anthropic/claude-sonnet-5-5` calls Anthropic's `claude-sonnet-5-5` and `ollama/llama3.2:3b` calls the `llama3.2:3b` model pulled into Ollama. An unknown provider gets a 400 that lists the valid ones. The response `model` is the exact version the provider reports. `messages` takes 1-500 `system`/`user`/`assistant` messages, `maxTokens` (1-128000), `temperature` (0-2), `fallbacks`, `cacheSeconds` and `prompt` (see below) are optional.

The response has the same shape for every provider: `finishReason` is `stop`, `length`, `content_filter` or `other`, and `usage` counts input and output tokens as the provider reports them.

A provider is on when its key is set (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`), and Ollama when `OLLAMA_BASE_URL` is (its OpenAI-compatible API, e.g. `http://localhost:11434/v1`). `OPENAI_BASE_URL` points the OpenAI provider at any other OpenAI-compatible server. Requests time out after `PROVIDER_TIMEOUT_MS` (default 60s).

Failures that can pass on their own (connection errors, timeouts, 408, 409, 429, 5xx including Anthropic's 529 overloaded) are retried up to `PROVIDER_MAX_RETRIES` times (default 2). Before retry `n` (from 0) the gateway waits a random time between half and all of `PROVIDER_RETRY_BASE_MS * 2^n` (default base 500ms), so with the defaults the waits are about 250-500ms and 500-1000ms. Requests the provider rejects (400, 404, 422) and a rejected gateway key (401, 403) fail at once. Each try gets the full timeout, so the worst case is `(PROVIDER_MAX_RETRIES + 1) * PROVIDER_TIMEOUT_MS` plus the waits.

#### Using a stored prompt

```json
{
  "model": "openai/gpt-4.1-mini",
  "prompt": { "name": "support-reply", "variables": { "product": "Larkspur", "language": "Hindi" } },
  "messages": [{ "role": "user", "content": "How do I reset my password?" }]
}
```

The filled-in template is sent as the first `system` message, before everything in `messages`. Without a `version` the active one is used, so activating another version changes the prompt for every client that doesn't pin one. The response's `prompt` says which version was used. Any client key can use any prompt.

Every variable in the template needs a string value, and a name the template doesn't have is refused, so a typo is a 400 instead of a prompt with a hole in it. Values go in as they are: a `{{name}}` inside a value is not filled again.

#### Response cache

With `cacheSeconds` (1-86400) in the request, an identical earlier answer is returned from Redis if it is younger than that, with `cached: true`. Otherwise the provider is called and its answer is stored for that long. Without the field the cache is neither read nor written, because many callers want a fresh answer to a repeated prompt.

A request is identical when the client key, model, messages, `maxTokens` and `temperature` all match. Answers are never shared between client keys. The Redis key holds only a hash of the prompt, but the answer itself is stored as plain text until it expires.

- Only answers that finished normally (`finishReason: "stop"`) are stored.
- A cached answer keeps the original `usage` but adds nothing to the token budget. It does count towards the rate limit.
- Each model has its own entry. A fallback's answer is only reused while the models before it keep failing.
- Identical requests that arrive at the same time each call the provider.
- If Redis is down the request goes to the provider as usual.

### Fallbacks

`fallbacks` lists up to 3 more model ids (no duplicates) to try in order when the one before fails, after its own retries:

```json
{ "model": "openai/gpt-4.1-mini", "fallbacks": ["anthropic/claude-sonnet-5-5", "ollama/llama3.2:3b"], "messages": [...] }
```

Every model in the chain is checked before anything is called, so an unknown or unconfigured provider anywhere in it is a 400. The response comes from the first model that answers, and `fallbackFrom` lists the ones that failed before it (empty when the first model answered). What moves on to the next model:

| Failure | Next model? |
|---|---|
| connection error, timeout, 408, 409, 429, 5xx (after retries), 401, 403 | yes |
| 404 (the provider doesn't have that model) | yes, or a 400 when it was the last model |
| 400, 422 (the request itself is invalid) | no, 400 at once |

When every model fails the gateway answers 502 `all models failed: <model ids>`.

### Streaming

`POST /v1/chat/completions/stream` takes the same body and sends server-sent events:

```
event: start
data: {"id":"e16280a7-c9de-48ab-9d96-2b8f5ee14afc","provider":"openai","fallbackFrom":[],"cached":false,"prompt":null}

event: delta
data: {"text":"Hel"}

event: delta
data: {"text":"lo!"}

event: done
data: {"model":"gpt-4.1-mini-2025-04-14","finishReason":"stop","usage":{"inputTokens":9,"outputTokens":2}}
```

The response starts when the first text arrives. Until then retries and fallbacks work as usual, and errors are the same JSON errors as on the plain endpoint. Once text has been sent the gateway can't switch models without mixing two answers, so a later failure ends the stream with an `error` event (`{"message"}`) instead of `done`.

- When the client disconnects, the provider call is aborted.
- A stream that broke or lost its client is still recorded, with `interrupted: true`, and its tokens still count towards the budget. The provider only reports the final usage at the end of a stream, so for these the missing counts are estimated at 4 characters per token. A client that leaves before the first text is not recorded.
- A stream that sends nothing for `PROVIDER_TIMEOUT_MS` counts as failed.
- `cacheSeconds` works here too, and both endpoints share the entries. A cached answer comes as one `delta`. Only finished streams are stored.

What differs per provider:

| | OpenAI | Anthropic | Ollama |
|---|---|---|---|
| `system` messages | sent as messages | joined (blank line between them) into the Messages API's `system` field, wherever they appear | sent as messages |
| `maxTokens` | optional, sent as `max_completion_tokens` | required by the API, `ANTHROPIC_MAX_TOKENS` (default 4096) when the caller sends none | optional, sent as `max_tokens` |
| `temperature` | sent | dropped, the Messages API has no temperature parameter | sent |
| `usage.inputTokens` | prompt tokens | input tokens plus prompt-cache reads and writes | prompt tokens |
| `finishReason` | `stop`, `length`, `content_filter` | `end_turn`/`stop_sequence` → `stop`, `max_tokens`/`model_context_window_exceeded` → `length`, `refusal` → `content_filter` | same as OpenAI |

Other finish reasons (tool calls, a paused turn) come back as `other`.

| Case | Status |
|---|---|
| missing, unknown or revoked API key | 401 |
| body larger than 5 MB | 413 |
| the key is over its rate limit | 429, with `retry-after` |
| the key has used up its monthly token budget | 429, with `retry-after` |
| Redis is down and the key has a token budget | 503 |
| Postgres is down, so the key can't be checked | 503 |
| invalid body, model without a provider prefix, unknown provider, provider not configured, unknown prompt or version, missing or extra prompt variables | 400 |
| the provider rejects the request (400, 404 for an unknown model or one Ollama hasn't pulled, 422) | 400, with the provider's message |
| the provider (and every fallback) fails, times out, is overloaded or rate limits on every try, or rejects the gateway's key | 502 |

## Tests

```
npm test
npm run test:e2e
```

The e2e tests need Redis on `REDIS_HOST:REDIS_PORT` and a migrated Postgres at `DATABASE_URL`. They never call a real provider: `test/fake-openai.ts` and `test/fake-anthropic.ts` are small HTTP servers that answer like the OpenAI chat API and the Anthropic Messages API, and the suites point the SDK clients at them (a second `FakeOpenAi` stands in for Ollama).

## License

MIT
