/**
 * Prompt-cache breakpoint validation.
 *
 * Anthropic caches the *prefix* of a request up to each `cache_control`
 * breakpoint. Two things commonly go wrong:
 *
 *   1. The cached prefix is shorter than the ~1024-token minimum, so the
 *      breakpoint is silently ignored and you pay full price anyway.
 *   2. More than four breakpoints are set (the documented maximum).
 *
 * This module estimates the cached prefix size and flags both, without making
 * a network call. Estimation is deliberately rough (≈4 chars/token); treat the
 * warnings as a lint, not a billing guarantee.
 */

/** Minimum tokens a prefix must reach for a cache breakpoint to take effect. */
export const MIN_CACHEABLE_TOKENS = 1024;

/** Maximum number of `cache_control` breakpoints Anthropic allows per request. */
export const MAX_CACHE_BREAKPOINTS = 4;

/** A single static-analysis finding about cache usage. */
export interface CacheWarning {
  code: "below-min-tokens" | "too-many-breakpoints";
  message: string;
}

interface TextLikeBlock {
  type?: string;
  text?: string;
  cache_control?: unknown;
}

type ContentParam = string | TextLikeBlock[] | undefined;

interface MessageLike {
  content?: ContentParam;
}

/** Rough token estimate from character count (~4 chars per token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function blocksOf(content: ContentParam): TextLikeBlock[] {
  if (content == null) return [];
  if (typeof content === "string") return [{ type: "text", text: content }];
  return content;
}

/**
 * Validate cache breakpoints across the `system` prompt and `messages`, in the
 * order Anthropic concatenates them. Returns one warning per problem found;
 * an empty array means nothing looked wrong.
 */
export function validateCacheBreakpoints(
  system?: ContentParam,
  messages?: MessageLike[],
): CacheWarning[] {
  const warnings: CacheWarning[] = [];

  const ordered: TextLikeBlock[] = [
    ...blocksOf(system),
    ...(messages ?? []).flatMap((m) => blocksOf(m.content)),
  ];

  let cumulativeTokens = 0;
  let breakpoints = 0;

  for (const block of ordered) {
    if (typeof block.text === "string") {
      cumulativeTokens += estimateTokens(block.text);
    }
    if (block.cache_control != null) {
      breakpoints += 1;
      if (cumulativeTokens < MIN_CACHEABLE_TOKENS) {
        warnings.push({
          code: "below-min-tokens",
          message:
            `Cache breakpoint at ~${cumulativeTokens} estimated tokens is below the ` +
            `${MIN_CACHEABLE_TOKENS}-token minimum and will likely be ignored — ` +
            `you would pay full input price for this prefix.`,
        });
      }
    }
  }

  if (breakpoints > MAX_CACHE_BREAKPOINTS) {
    warnings.push({
      code: "too-many-breakpoints",
      message:
        `${breakpoints} cache breakpoints set; Anthropic allows at most ` +
        `${MAX_CACHE_BREAKPOINTS}. Extra breakpoints are rejected.`,
    });
  }

  return warnings;
}
