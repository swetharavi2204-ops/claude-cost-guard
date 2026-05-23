/**
 * Per-model pricing and cost computation.
 *
 * Rates are expressed per 1,000,000 tokens in whatever currency unit you like —
 * the library never assumes a currency. Pass your own table to work in pence,
 * cents, or anything else; the bundled defaults are in US dollars.
 */

/** Price (per 1M tokens) for each token category of a single model. */
export interface ModelRates {
  /** Uncached input tokens. */
  input: number;
  /** Output (generated) tokens. */
  output: number;
  /** Tokens written to the prompt cache (cache creation). */
  cacheWrite: number;
  /** Tokens read from the prompt cache (typically ~0.1x input). */
  cacheRead: number;
}

/** A lookup from model id (or model-id prefix) to its rates. */
export type PricingTable = Record<string, ModelRates>;

/**
 * Token counts as returned on the Anthropic `usage` object. `input_tokens`
 * excludes cached tokens — cache reads and writes are reported separately —
 * so the four categories sum without double counting.
 */
export interface TokenUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

/**
 * Example rates in USD per 1M tokens. These are STARTING DEFAULTS for local
 * estimation, not a source of truth — Anthropic changes pricing, so verify the
 * current published rates and override this table before you rely on the numbers.
 *
 * Keys are matched as prefixes, so a dated model id such as
 * `claude-haiku-4-5-20251001` resolves to the `claude-haiku` entry.
 */
export const DEFAULT_PRICING_USD: PricingTable = {
  "claude-haiku": { input: 0.8, output: 4.0, cacheWrite: 1.0, cacheRead: 0.08 },
  "claude-sonnet": { input: 3.0, output: 15.0, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-opus": { input: 15.0, output: 75.0, cacheWrite: 18.75, cacheRead: 1.5 },
};

/**
 * Resolve the rates for a model id: exact match first, then the longest
 * matching key prefix (so versioned ids resolve to their family).
 */
export function resolveRates(
  model: string,
  pricing: PricingTable = DEFAULT_PRICING_USD,
): ModelRates | undefined {
  const exact = pricing[model];
  if (exact) return exact;

  let best: ModelRates | undefined;
  let bestLen = 0;
  for (const [key, rates] of Object.entries(pricing)) {
    if (model.startsWith(key) && key.length > bestLen) {
      best = rates;
      bestLen = key.length;
    }
  }
  return best;
}

/**
 * Cost of a single call given its token usage, in the currency unit of the
 * supplied pricing table. Throws if the model has no matching rates — silent
 * zero-cost would defeat the point of a cost guard.
 */
export function costOf(
  model: string,
  usage: TokenUsage,
  pricing: PricingTable = DEFAULT_PRICING_USD,
): number {
  const rates = resolveRates(model, pricing);
  if (!rates) {
    throw new Error(
      `claude-cost-guard: no pricing found for model "${model}". ` +
        `Add it to your pricing table (keys match by prefix).`,
    );
  }

  const perMillion = (tokens: number | null | undefined, rate: number): number =>
    ((tokens ?? 0) / 1_000_000) * rate;

  return (
    perMillion(usage.input_tokens, rates.input) +
    perMillion(usage.output_tokens, rates.output) +
    perMillion(usage.cache_creation_input_tokens, rates.cacheWrite) +
    perMillion(usage.cache_read_input_tokens, rates.cacheRead)
  );
}
