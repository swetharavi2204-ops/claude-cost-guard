import { describe, expect, it } from "vitest";
import { validateCacheBreakpoints } from "../src/cache.js";

const longText = "x".repeat(8000); // ~2000 estimated tokens, above the 1024 minimum
const shortText = "hello there"; // a handful of tokens

describe("validateCacheBreakpoints", () => {
  it("passes a breakpoint on a sufficiently long static prefix", () => {
    const warnings = validateCacheBreakpoints([
      { type: "text", text: longText, cache_control: { type: "ephemeral" } },
    ]);
    expect(warnings).toHaveLength(0);
  });

  it("flags a breakpoint on a prefix below the token minimum", () => {
    const warnings = validateCacheBreakpoints([
      { type: "text", text: shortText, cache_control: { type: "ephemeral" } },
    ]);
    expect(warnings.map((w) => w.code)).toContain("below-min-tokens");
  });

  it("accumulates tokens across system and messages for the prefix size", () => {
    // System alone is short, but the message before the breakpoint pushes the
    // cached prefix over the minimum.
    const warnings = validateCacheBreakpoints(shortText, [
      {
        content: [
          { type: "text", text: longText },
          { type: "text", text: "tail", cache_control: { type: "ephemeral" } },
        ],
      },
    ]);
    expect(warnings).toHaveLength(0);
  });

  it("flags more than four breakpoints", () => {
    const block = { type: "text", text: longText, cache_control: { type: "ephemeral" } };
    const warnings = validateCacheBreakpoints([block, block, block, block, block]);
    expect(warnings.map((w) => w.code)).toContain("too-many-breakpoints");
  });

  it("returns no warnings when no breakpoints are set", () => {
    const warnings = validateCacheBreakpoints("just a plain system prompt", [
      { content: "hi" },
    ]);
    expect(warnings).toHaveLength(0);
  });
});
