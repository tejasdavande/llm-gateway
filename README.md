# llm-gateway

One HTTP API in front of several LLM providers (OpenAI, Anthropic, and Llama through Ollama or a hosted provider), built on NestJS.

Every backend that calls an LLM ends up rebuilding the same things: a client per provider, retries, a fallback when one provider is down, limits so a single user can't burn the monthly budget, a cache for repeated prompts, and a record of what each request cost. This service does that once, so applications send one request format and get one response format whichever model answers it.

## Tech stack

Node.js 22, TypeScript, NestJS 11, Redis 7 (ioredis), class-validator, Jest, Docker, GitHub Actions.

## Quick start

```
docker compose up -d redis
cp .env.example .env
npm install
npm run start:dev
```

Or run the API in Docker too: `cp .env.example .env && docker compose up --build`. All settings are listed in `.env.example`.

`GET /health` returns `{"status":"ok","redis":"up"}`, or 503 when Redis is down. The app still boots without Redis and reconnects when it comes back.

## API

| Method | Path | Notes |
|---|---|---|
| `GET` | `/health` | 200 when Redis answers a ping within 1s, else 503 |

## Tests

```
npm test
npm run test:e2e
```

The e2e tests need Redis on `REDIS_HOST:REDIS_PORT`.

## License

MIT
