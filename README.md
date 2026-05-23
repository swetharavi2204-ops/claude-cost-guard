# claude-cost-guard

**Stop guessing your Claude bill.** One chokepoint for the Anthropic SDK that enforces per-purpose token budgets, lints your prompt-cache breakpoints, and reports the cost of every call.

[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Zero runtime deps](https://img.shields.io/badge/runtime%20deps-0-brightgreen.svg)](#design-principles)

In production, LLM cost leaks in three places: a single call generating far more
than it should, prompt-cache breakpoints that silently don't take effect, and no
per-feature visibility into what anything actually costs. `claude-cost-guard`
closes all three by routing every call through one guarded function — so the
policy is the default, not a thing you remember to do.

```
                         ┌─────────────────────────────┐
  callClaude({           │        callClaude           │
    purpose,        ───▶ │ 1. clamp max_tokens → budget│ ───▶  anthropic.messages.create
    ...params })         │ 2. resolve model            │
                         │ 3. lint cache breakpoints   │ ◀───  usage
                         │ 4. cost + telemetry         │
                         └─────────────┬───────────────┘
                                       └─▶ onTelemetry({ tokens, cost, cacheHit, ... })
```

## Install

```bash
npm install claude-cost-guard @anthropic-ai/sdk
```

`@anthropic-ai/sdk` is an optional peer dependency — the library only needs an
object with a `messages.create()` method, so it stays a zero-runtime-dependency
wrapper and is trivial to test against a fake.

## Quickstart

```ts
import Anthropic from "@anthropic-ai/sdk";
import { createClaudeClient, defineBudgets } from "claude-cost-guard";

const anthropic = new Anthropic();

// Declare, in one place, what each kind of call may spend.
const budgets = defineBudgets({
  whatsapp_turn: { maxTokens: 300, model: "claude-haiku-4-5" },
  daily_brief:   { maxTokens: 1200, model: "claude-sonnet-4-5" },
});

const callClaude = createClaudeClient({
  anthropic,
  budgets,
  onTelemetry: (t) =>
    console.log(`[${t.purpose}] cost=$${t.cost.toFixed(6)} cache=${t.cacheHit}`),
});

// max_tokens is clamped to the budget cap (300), and a model is filled in
// from the budget. Purpose names are type-checked against your budgets.
const reply = await callClaude({
  purpose: "whatsapp_turn",
  messages: [{ role: "user", content: "Any slots free on Friday?" }],
});
```

## What it does

### 1. Per-purpose token budgets

Every call has a *purpose*. Each purpose gets a hard `maxTokens` cap, so a
runaway generation can't quietly 10× your bill. A `max_tokens` above the cap is
clamped down; omit it and the cap is used.

```ts
defineBudgets({
  voice_turn:   { maxTokens: 150 },  // keep voice replies tight
  daily_brief:  { maxTokens: 1200 },
});
```

### 2. Prompt-cache breakpoint linting

Caching only kicks in when the cached prefix clears Anthropic's ~1024-token
minimum, and you get at most four breakpoints. `validateCacheBreakpoints`
estimates the prefix size and warns when a breakpoint will be silently ignored
or when you've set too many — before you ship the leak.

```ts
import { validateCacheBreakpoints } from "claude-cost-guard";

validateCacheBreakpoints(systemBlocks, messages);
// → [{ code: "below-min-tokens", message: "Cache breakpoint at ~80 estimated tokens…" }]
```

### 3. Cost + PII-safe telemetry

Every call emits one telemetry record with tokens, cost, cache hit, and timing —
and **never** prompt or completion content. Safe to log, persist, and aggregate
straight into your warehouse.

```ts
onTelemetry: (t) => db.insert("llm_calls", t)
// { model, purpose, inputTokens, outputTokens, cacheReadTokens,
//   cacheWriteTokens, cacheHit, cost, maxTokensCap, stopReason, durationMs }
```

Pricing is a plain table you control. The bundled `DEFAULT_PRICING_USD` is for
quick local estimation only — **verify current Anthropic pricing and override
it.** Rates are per 1M tokens in any currency unit, so you can work in pence,
cents, or anything else:

```ts
import { costOf } from "claude-cost-guard";

const pencePerMillion = {
  "claude-haiku": { input: 78, output: 390, cacheWrite: 97.5, cacheRead: 7.8 },
};
costOf("claude-haiku-4-5", usage, pencePerMillion); // cost in pence
```

Model ids are matched by prefix, so dated ids like
`claude-haiku-4-5-20251001` resolve to their family automatically.

## API

| Export | Purpose |
| --- | --- |
| `createClaudeClient(options)` | Build the guarded `callClaude` chokepoint. |
| `defineBudgets(budgets)` | Declare per-purpose caps with type-safe purpose names. |
| `clampMaxTokens(budget, requested?)` | The clamping rule, exposed for reuse. |
| `validateCacheBreakpoints(system?, messages?)` | Lint cache breakpoints; returns warnings. |
| `costOf(model, usage, pricing?)` | Cost of one call from its token usage. |
| `resolveRates(model, pricing?)` | Resolve a model's rates (exact, then prefix). |
| `DEFAULT_PRICING_USD` | Example USD rate table — override before relying on it. |

## Design principles

- **One chokepoint.** If a call doesn't go through `callClaude`, no policy
  applies — so make it the only path.
- **Zero runtime dependencies.** The SDK is injected structurally; nothing to
  pin, nothing to break, fully fakeable in tests.
- **PII-safe by construction.** Telemetry carries counts and cost, never content.
- **You own the prices.** Rates are data you pass in, not magic constants baked
  into the library.

## What it isn't

Not a proxy, gateway, or rate limiter, and not a billing oracle — token
estimates are heuristic and prices are whatever you configure. It's a thin,
honest guard rail that makes the right thing the default.

## Develop

```bash
npm install
npm test          # vitest unit tests
npm run typecheck # tsc --noEmit (strict)
npm run build     # emit dist/
```

## License

MIT © [Bala P](https://github.com/swetharavi2204-ops) — AI automation & agent engineer.
Built from patterns used to run production Claude voice and WhatsApp agents at [Ciatel](https://www.ciatel-corp.com).
