/**
 * Minimal end-to-end example.
 *
 * Run against the real API:
 *   npm i @anthropic-ai/sdk
 *   ANTHROPIC_API_KEY=sk-... npx tsx examples/basic.ts
 */
import Anthropic from "@anthropic-ai/sdk";
import { createClaudeClient, defineBudgets } from "claude-cost-guard";

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

// One place to declare what each kind of call is allowed to spend.
const budgets = defineBudgets({
  whatsapp_turn: { maxTokens: 300, model: "claude-haiku-4-5" },
  daily_brief: { maxTokens: 1200, model: "claude-sonnet-4-5" },
});

const callClaude = createClaudeClient({
  anthropic,
  budgets,
  // PII-safe: tokens and cost only, never message content.
  onTelemetry: (t) =>
    console.log(
      `[${t.purpose}] ${t.model} ${t.inputTokens}+${t.outputTokens} tok ` +
        `cache=${t.cacheHit ? "hit" : "miss"} cost=$${t.cost.toFixed(6)} ${t.durationMs}ms`,
    ),
  // Catch cache-breakpoint mistakes before they cost you.
  onCacheWarning: (warnings) =>
    warnings.forEach((w) => console.warn(`cache warning [${w.code}]: ${w.message}`)),
});

// max_tokens here (5000) is automatically clamped to the budget cap (300).
const reply = await callClaude({
  purpose: "whatsapp_turn",
  max_tokens: 5000,
  messages: [{ role: "user", content: "Do you have any appointments free on Friday?" }],
});

console.log(reply);
