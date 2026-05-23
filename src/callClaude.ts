/**
 * The chokepoint.
 *
 * Every Claude call goes through one function so the same policy applies
 * everywhere: clamp `max_tokens` to the purpose budget, resolve a model, lint
 * cache breakpoints, time the request, compute its cost, and emit telemetry.
 *
 * The Anthropic client is injected as a minimal structural type, so this stays
 * a zero-dependency wrapper — pass the real SDK client, or a fake in tests.
 */

import { clampMaxTokens, type Budgets } from "./budgets.js";
import { validateCacheBreakpoints, type CacheWarning } from "./cache.js";
import { costOf, DEFAULT_PRICING_USD, type PricingTable, type TokenUsage } from "./pricing.js";
import type { LlmCallTelemetry, TelemetrySink } from "./telemetry.js";

/** Shape of an Anthropic message response we depend on. */
export interface MessageResponse {
  usage?: TokenUsage;
  stop_reason?: string | null;
  [key: string]: unknown;
}

/** Minimal structural type of the Anthropic SDK client. */
export interface AnthropicLike {
  messages: {
    create(params: Record<string, unknown>): Promise<MessageResponse>;
  };
}

export interface CreateClaudeClientOptions<P extends string> {
  /** An Anthropic SDK client (or anything matching {@link AnthropicLike}). */
  anthropic: AnthropicLike;
  /** Per-purpose token budgets. */
  budgets: Budgets<P>;
  /** Pricing table; defaults to bundled USD estimates. */
  pricing?: PricingTable;
  /** Called once per call with PII-safe telemetry. */
  onTelemetry?: TelemetrySink;
  /** Run cache-breakpoint linting before each call. Default: true. */
  validateCache?: boolean;
  /** Called with any cache warnings found (when validation is on). */
  onCacheWarning?: (warnings: CacheWarning[]) => void;
}

/** Params for a single call: standard message params plus a required purpose. */
export type CallClaudeParams<P extends string> = Record<string, unknown> & {
  purpose: P;
  model?: string;
  max_tokens?: number;
  system?: unknown;
  messages?: unknown;
};

/** A guarded callClaude function bound to a set of budgets and policy. */
export type CallClaude<P extends string> = (
  params: CallClaudeParams<P>,
) => Promise<MessageResponse>;

/**
 * Build a guarded `callClaude` from an Anthropic client and a set of budgets.
 *
 * @example
 * const callClaude = createClaudeClient({ anthropic, budgets, onTelemetry });
 * const res = await callClaude({ purpose: 'whatsapp_turn', messages });
 */
export function createClaudeClient<P extends string>(
  options: CreateClaudeClientOptions<P>,
): CallClaude<P> {
  const {
    anthropic,
    budgets,
    pricing = DEFAULT_PRICING_USD,
    onTelemetry,
    validateCache = true,
    onCacheWarning,
  } = options;

  return async function callClaude(params: CallClaudeParams<P>): Promise<MessageResponse> {
    const { purpose, ...rest } = params;

    const budget = budgets[purpose];
    if (!budget) {
      throw new Error(
        `claude-cost-guard: unknown purpose "${String(purpose)}". ` +
          `Define it in your budgets.`,
      );
    }

    const model = (rest.model as string | undefined) ?? budget.model;
    if (!model) {
      throw new Error(
        `claude-cost-guard: no model for purpose "${String(purpose)}". ` +
          `Set one on the budget or pass it per call.`,
      );
    }

    const maxTokensCap = clampMaxTokens(budget, rest.max_tokens as number | undefined);

    if (validateCache && onCacheWarning) {
      const warnings = validateCacheBreakpoints(
        rest.system as Parameters<typeof validateCacheBreakpoints>[0],
        rest.messages as Parameters<typeof validateCacheBreakpoints>[1],
      );
      if (warnings.length > 0) onCacheWarning(warnings);
    }

    const requestParams: Record<string, unknown> = {
      ...rest,
      model,
      max_tokens: maxTokensCap,
    };

    const start = Date.now();
    const response = await anthropic.messages.create(requestParams);
    const durationMs = Date.now() - start;

    if (onTelemetry) {
      const usage: TokenUsage = response.usage ?? {};
      const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
      const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;

      const record: LlmCallTelemetry = {
        model,
        purpose,
        inputTokens: usage.input_tokens ?? 0,
        outputTokens: usage.output_tokens ?? 0,
        cacheReadTokens,
        cacheWriteTokens,
        cacheHit: cacheReadTokens > 0,
        cost: costOf(model, usage, pricing),
        maxTokensCap,
        stopReason: response.stop_reason ?? null,
        durationMs,
      };
      await onTelemetry(record);
    }

    return response;
  };
}
