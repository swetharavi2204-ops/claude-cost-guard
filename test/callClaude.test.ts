import { describe, expect, it, vi } from "vitest";
import { createClaudeClient, type AnthropicLike, type MessageResponse } from "../src/callClaude.js";
import { defineBudgets } from "../src/budgets.js";
import type { LlmCallTelemetry } from "../src/telemetry.js";

const budgets = defineBudgets({
  whatsapp_turn: { maxTokens: 300, model: "claude-haiku" },
  daily_brief: { maxTokens: 1200, model: "claude-sonnet" },
});

function fakeAnthropic(usage: MessageResponse["usage"]): {
  client: AnthropicLike;
  calls: Array<Record<string, unknown>>;
} {
  const calls: Array<Record<string, unknown>> = [];
  const client: AnthropicLike = {
    messages: {
      create: vi.fn(async (params: Record<string, unknown>) => {
        calls.push(params);
        return { usage, stop_reason: "end_turn" } satisfies MessageResponse;
      }),
    },
  };
  return { client, calls };
}

describe("createClaudeClient", () => {
  it("clamps max_tokens above the budget down to the cap", async () => {
    const { client, calls } = fakeAnthropic({ input_tokens: 10, output_tokens: 5 });
    const callClaude = createClaudeClient({ anthropic: client, budgets });

    await callClaude({ purpose: "whatsapp_turn", max_tokens: 5000, messages: [] });

    expect(calls[0]?.max_tokens).toBe(300);
  });

  it("falls back to the budget cap when no max_tokens is given", async () => {
    const { client, calls } = fakeAnthropic({ input_tokens: 10 });
    const callClaude = createClaudeClient({ anthropic: client, budgets });

    await callClaude({ purpose: "daily_brief", messages: [] });

    expect(calls[0]?.max_tokens).toBe(1200);
  });

  it("resolves the model from the budget when not supplied", async () => {
    const { client, calls } = fakeAnthropic({ input_tokens: 1 });
    const callClaude = createClaudeClient({ anthropic: client, budgets });

    await callClaude({ purpose: "whatsapp_turn", messages: [] });

    expect(calls[0]?.model).toBe("claude-haiku");
  });

  it("emits PII-safe telemetry with computed cost and cache hit", async () => {
    const { client } = fakeAnthropic({
      input_tokens: 1_000_000,
      output_tokens: 0,
      cache_read_input_tokens: 1_000_000,
    });
    const records: LlmCallTelemetry[] = [];
    const callClaude = createClaudeClient({
      anthropic: client,
      budgets,
      onTelemetry: (r) => void records.push(r),
    });

    await callClaude({ purpose: "whatsapp_turn", messages: [] });

    const rec = records[0]!;
    expect(rec.purpose).toBe("whatsapp_turn");
    expect(rec.cacheHit).toBe(true);
    // 1M input @0.8 + 1M cache_read @0.08
    expect(rec.cost).toBeCloseTo(0.8 + 0.08, 10);
    expect(rec).not.toHaveProperty("messages");
  });

  it("surfaces cache warnings through the callback", async () => {
    const { client } = fakeAnthropic({ input_tokens: 1 });
    const onCacheWarning = vi.fn();
    const callClaude = createClaudeClient({ anthropic: client, budgets, onCacheWarning });

    await callClaude({
      purpose: "whatsapp_turn",
      system: [{ type: "text", text: "too short", cache_control: { type: "ephemeral" } }],
      messages: [],
    });

    expect(onCacheWarning).toHaveBeenCalledOnce();
  });

  it("throws on an unknown purpose", async () => {
    const { client } = fakeAnthropic({ input_tokens: 1 });
    const callClaude = createClaudeClient({ anthropic: client, budgets });
    const promise = callClaude({
      // @ts-expect-error — 'unknown_purpose' is not a defined budget key
      purpose: "unknown_purpose",
      messages: [],
    });
    await expect(promise).rejects.toThrow(/unknown purpose/i);
  });
});
