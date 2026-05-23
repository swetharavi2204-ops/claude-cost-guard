/**
 * Telemetry record emitted for every call.
 *
 * Deliberately PII-safe: it carries token counts, cost, and routing metadata —
 * never prompt or completion content. Safe to log, persist, and aggregate.
 */

/** One row of cost telemetry for a single Claude call. */
export interface LlmCallTelemetry {
  /** Resolved model id the request was sent with. */
  model: string;
  /** Purpose name the call was made under. */
  purpose: string;
  /** Uncached input tokens. */
  inputTokens: number;
  /** Generated output tokens. */
  outputTokens: number;
  /** Tokens served from the prompt cache. */
  cacheReadTokens: number;
  /** Tokens written to the prompt cache. */
  cacheWriteTokens: number;
  /** True when any tokens were served from cache. */
  cacheHit: boolean;
  /** Computed cost in the currency unit of the active pricing table. */
  cost: number;
  /** The `max_tokens` cap actually applied (after clamping to budget). */
  maxTokensCap: number;
  /** Stop reason reported by the API, if present. */
  stopReason?: string | null;
  /** Wall-clock duration of the request in milliseconds. */
  durationMs: number;
}

/** Sink invoked once per call with its telemetry. May be async. */
export type TelemetrySink = (record: LlmCallTelemetry) => void | Promise<void>;
