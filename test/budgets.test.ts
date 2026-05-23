import { describe, expect, it } from "vitest";
import { clampMaxTokens, defineBudgets } from "../src/budgets.js";

describe("defineBudgets", () => {
  it("returns the budgets unchanged", () => {
    const b = defineBudgets({ whatsapp_turn: { maxTokens: 300 } });
    expect(b.whatsapp_turn.maxTokens).toBe(300);
  });
});

describe("clampMaxTokens", () => {
  const budget = { maxTokens: 300 };

  it("uses the cap when nothing is requested", () => {
    expect(clampMaxTokens(budget)).toBe(300);
  });

  it("keeps a request below the cap", () => {
    expect(clampMaxTokens(budget, 120)).toBe(120);
  });

  it("lowers a request above the cap to the cap", () => {
    expect(clampMaxTokens(budget, 5000)).toBe(300);
  });

  it("treats a requested value equal to the cap as allowed", () => {
    expect(clampMaxTokens(budget, 300)).toBe(300);
  });
});
