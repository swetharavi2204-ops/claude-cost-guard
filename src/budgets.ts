/**
 * Per-purpose token budgets.
 *
 * Every call has a *purpose* (a WhatsApp reply, a voice turn, a nightly
 * summary…). Each purpose gets a hard `maxTokens` cap so a single runaway
 * generation can't blow the bill, plus an optional default model so callers
 * don't have to repeat it.
 */

/** Budget for one purpose. */
export interface Budget {
  /** Hard upper bound on `max_tokens` for this purpose. */
  maxTokens: number;
  /** Default model id for this purpose (overridable per call). */
  model?: string;
}

/** A map of purpose name → budget. */
export type Budgets<P extends string = string> = Record<P, Budget>;

/**
 * Identity helper that preserves the literal purpose names as a string union,
 * so `callClaude({ purpose: '...' })` is checked against the keys you defined.
 *
 * @example
 * const budgets = defineBudgets({
 *   whatsapp_turn: { maxTokens: 300, model: 'claude-haiku-4-5' },
 *   daily_brief:   { maxTokens: 1200, model: 'claude-sonnet-4-5' },
 * });
 */
export function defineBudgets<const P extends string>(
  budgets: Budgets<P>,
): Budgets<P> {
  return budgets;
}

/**
 * Clamp a requested `max_tokens` to a budget. When nothing is requested the
 * budget cap is used; a request above the cap is lowered to the cap.
 */
export function clampMaxTokens(budget: Budget, requested?: number): number {
  if (requested == null) return budget.maxTokens;
  return Math.min(requested, budget.maxTokens);
}
