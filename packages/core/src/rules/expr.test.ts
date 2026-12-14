import { describe, expect, it } from "vitest";
import { ruleConditionsSchema } from "../model/schemas";
import { exprFromFlat, exprOnlyType, type RuleGroup } from "./expr";
import { conditionsMatch, type RuleSubject } from "./match";

const A = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const B = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c";
const tx = (over: Partial<RuleSubject> = {}): RuleSubject => ({
  type: "expense",
  amountCents: 5000,
  accountId: A,
  description: "PAGAMENTO ESSELUNGA MILANO",
  ...over,
});
const matches = (expr: RuleGroup, subject: RuleSubject) => conditionsMatch({ match: "all", expr }, subject);

describe("espressione delle regole", () => {
  const expr: RuleGroup = {
    op: "and",
    items: [
      { field: "type", value: "expense" },
      {
        op: "or",
        items: [
          { field: "account", value: A },
          { field: "account", value: B },
        ],
      },
      { field: "description", op: "contains", value: "esselunga", not: true },
    ],
  };

  it("AND di condizioni, OR nel gruppo, NOT sulla condizione", () => {
    expect(matches(expr, tx({ description: "Coop" }))).toBe(true);
    expect(matches(expr, tx({ accountId: B, description: "Coop" }))).toBe(true);
    expect(matches(expr, tx())).toBe(false);
    expect(matches(expr, tx({ type: "income", description: "Coop" }))).toBe(false);
  });

  it("NOT su un gruppo intero e importi", () => {
    const g: RuleGroup = {
      op: "and",
      items: [
        {
          op: "or",
          not: true,
          items: [
            { field: "amount", op: "lte", value: 1000 },
            { field: "amount", op: "gte", value: 10000 },
          ],
        },
      ],
    };
    expect(matches(g, tx())).toBe(true);
    expect(matches(g, tx({ amountCents: 500 }))).toBe(false);
  });

  it("un'espressione vuota non prende niente e non si salva", () => {
    expect(matches({ op: "and", items: [{ op: "or", items: [] }] }, tx())).toBe(false);
    expect(ruleConditionsSchema.safeParse({ expr: { op: "and", items: [] } }).success).toBe(false);
  });

  it("il vecchio formato diventa un'espressione equivalente", () => {
    const flat = { match: "any" as const, types: ["expense" as const], accountIds: [A, B] };
    const g = exprFromFlat(flat);
    for (const s of [tx(), tx({ type: "income", accountId: "x" }), tx({ type: "income" })])
      expect(matches(g, s)).toBe(conditionsMatch(flat, s));
  });

  it("riconosce il tipo unico per filtrare le categorie", () => {
    expect(exprOnlyType(expr)).toBe("expense");
    expect(exprOnlyType({ op: "or", items: [{ field: "type", value: "income" }] })).toBeNull();
  });
});
