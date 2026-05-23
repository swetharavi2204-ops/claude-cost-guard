import { describe, expect, it } from "vitest";
import { costOf, resolveRates, DEFAULT_PRICING_USD, type PricingTable } from "../src/pricing.js";

describe("resolveRates", () => {
  it("matches an exact model id", () => {
    expect(resolveRates("claude-sonnet")).toBe(DEFAULT_PRICING_USD["claude-sonnet"]);
  });

  it("resolves a dated model id to its family by prefix", () => {
    expect(resolveRates("claude-haiku-4-5-20251001")).toBe(
      DEFAULT_PRICING_USD["claude-haiku"],
    );
  });

  it("prefers the longest matching prefix", () => {
    const pricing: PricingTable = {
      "claude": { input: 1, output: 1, cacheWrite: 1, cacheRead: 1 },
      "claude-opus": { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 },
    };
    expect(resolveRates("claude-opus-4-1", pricing)).toBe(pricing["claude-opus"]);
  });

  it("returns undefined when nothing matches", () => {
    expect(resolveRates("gpt-4o")).toBeUndefined();
  });
});

describe("costOf", () => {
  it("sums the four token categories at their rates", () => {
    // 1M input @0.8 + 1M output @4 + 1M cacheWrite @1 + 1M cacheRead @0.08
    const cost = costOf("claude-haiku", {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(0.8 + 4 + 1 + 0.08, 10);
  });

  it("treats missing token fields as zero", () => {
    const cost = costOf("claude-sonnet", { input_tokens: 1_000_000 });
    expect(cost).toBeCloseTo(3.0, 10);
  });

  it("applies the cache-read discount (~0.1x input)", () => {
    const uncached = costOf("claude-sonnet", { input_tokens: 1_000_000 });
    const cached = costOf("claude-sonnet", { cache_read_input_tokens: 1_000_000 });
    expect(cached).toBeCloseTo(uncached * 0.1, 10);
  });

  it("works with a custom (e.g. pence) pricing table", () => {
    const pence: PricingTable = {
      "claude-haiku": { input: 78, output: 390, cacheWrite: 97.5, cacheRead: 7.8 },
    };
    const cost = costOf("claude-haiku-4-5", { input_tokens: 1_000_000 }, pence);
    expect(cost).toBeCloseTo(78, 10);
  });

  it("throws on an unknown model rather than reporting zero cost", () => {
    expect(() => costOf("mystery-model", { input_tokens: 100 })).toThrow(/no pricing/i);
  });
});
