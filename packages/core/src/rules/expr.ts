// Condizioni delle regole come espressione AND / OR / NOT, con gruppi annidati (le parentesi).
// Ogni condizione ha un solo valore: «conto = A OR conto = B» si fa con un gruppo in OR.
import { z } from "zod";
import { isUuidV7 } from "../ids";

export const RULE_EXPR_MAX_DEPTH = 6;
export const RULE_EXPR_MAX_NODES = 200;

const idValue = z.string().refine(isUuidV7, "id non valido");
const negation = { not: z.literal(true).optional() };

export const ruleCondSchema = z.discriminatedUnion("field", [
  z.strictObject({ field: z.literal("type"), value: z.enum(["expense", "income"]), ...negation }),
  z.strictObject({ field: z.literal("account"), value: idValue, ...negation }),
  z.strictObject({ field: z.literal("payee"), value: idValue, ...negation }),
  z.strictObject({ field: z.literal("member"), value: idValue, ...negation }),
  z.strictObject({
    field: z.literal("description"),
    op: z.enum(["contains", "startsWith", "equals", "pattern"]),
    value: z.string().trim().min(1).max(200),
    ...negation,
  }),
  z.strictObject({
    field: z.literal("amount"),
    op: z.enum(["gte", "lte"]),
    value: z.int().positive(),
    ...negation,
  }),
]);

export type RuleCond = z.output<typeof ruleCondSchema>;
export type RuleCondField = RuleCond["field"];

export interface RuleGroup {
  readonly op: "and" | "or";
  readonly not?: true | undefined;
  readonly items: readonly RuleNode[];
}
export type RuleNode = RuleCond | RuleGroup;

export const isGroup = (n: RuleNode): n is RuleGroup => "items" in n;

const groupShape: z.ZodType<RuleGroup, RuleGroup> = z.lazy(() =>
  z.strictObject({
    op: z.enum(["and", "or"]),
    ...negation,
    items: z.array(z.union([ruleCondSchema, groupShape])).max(RULE_EXPR_MAX_NODES),
  }),
);

/** Profondità del gruppo (1 = nessun sottogruppo). */
export const exprDepth = (g: RuleGroup): number => 1 + Math.max(0, ...g.items.filter(isGroup).map(exprDepth));

/** Condizioni presenti in tutto l'albero. */
export const exprConditions = (g: RuleGroup): RuleCond[] =>
  g.items.flatMap((n) => (isGroup(n) ? exprConditions(n) : [n]));

export const ruleGroupSchema = groupShape
  .refine((g) => exprDepth(g) <= RULE_EXPR_MAX_DEPTH, "troppi gruppi annidati")
  .refine((g) => exprConditions(g).length <= RULE_EXPR_MAX_NODES, "troppe condizioni");

/** Gruppo senza condizioni, né dirette né nei sottogruppi: non conta. */
export const exprIsEmpty = (g: RuleGroup): boolean => exprConditions(g).length === 0;

/**
 * Valuta l'espressione. `test` dice se una condizione (senza il suo NOT) vale. I gruppi vuoti sono neutri
 * (non contano nel gruppo che li contiene); un'espressione tutta vuota non corrisponde a niente.
 */
export function evaluateExpr(g: RuleGroup, test: (c: RuleCond) => boolean): boolean {
  const ev = (n: RuleNode): boolean | null => {
    if (!isGroup(n)) return test(n) !== (n.not === true);
    const results = n.items.map(ev).filter((x): x is boolean => x !== null);
    if (results.length === 0) return null;
    const v = n.op === "and" ? results.every(Boolean) : results.some(Boolean);
    return n.not === true ? !v : v;
  };
  return ev(g) ?? false;
}

/** Vero se l'espressione può valere solo per movimenti di quel tipo (per filtrare le categorie). */
export function exprOnlyType(g: RuleGroup): "expense" | "income" | null {
  if (g.op !== "and" || g.not === true) return null;
  const types = new Set(
    g.items.flatMap((n) => (!isGroup(n) && n.field === "type" && n.not !== true ? [n.value] : [])),
  );
  const [only] = types;
  return types.size === 1 && only !== undefined ? only : null;
}

type Flat = {
  readonly match?: "all" | "any" | undefined;
  readonly types?: readonly ("expense" | "income" | "transfer")[] | undefined;
  readonly accountIds?: readonly string[] | undefined;
  readonly payeeIds?: readonly string[] | undefined;
  readonly memberIds?: readonly string[] | undefined;
  readonly description?:
    { readonly op: "contains" | "startsWith" | "equals" | "pattern"; readonly value: string } | undefined;
  readonly amountMinCents?: number | undefined;
  readonly amountMaxCents?: number | undefined;
};

/**
 * Le condizioni nel vecchio formato (un elenco per campo, tutte o almeno una) come espressione equivalente:
 * più valori dello stesso campo diventano un gruppo in OR, l'intervallo di importo un gruppo in AND.
 */
export function exprFromFlat(c: Flat): RuleGroup {
  const anyOf = (conds: RuleCond[]): RuleNode[] =>
    conds.length === 0 ? [] : conds.length === 1 ? conds : [{ op: "or", items: conds }];
  const types = (c.types ?? []).filter((x): x is "expense" | "income" => x !== "transfer");
  const items: RuleNode[] = [
    ...anyOf(types.map((value) => ({ field: "type", value }))),
    ...anyOf((c.accountIds ?? []).map((value) => ({ field: "account", value }))),
    ...anyOf((c.payeeIds ?? []).map((value) => ({ field: "payee", value }))),
    ...anyOf((c.memberIds ?? []).map((value) => ({ field: "member", value }))),
    ...(c.description ? [{ field: "description", ...c.description } as const] : []),
  ];
  const amount: RuleCond[] = [
    ...(c.amountMinCents !== undefined
      ? [{ field: "amount", op: "gte", value: c.amountMinCents } as const]
      : []),
    ...(c.amountMaxCents !== undefined
      ? [{ field: "amount", op: "lte", value: c.amountMaxCents } as const]
      : []),
  ];
  if (c.match === "any" && amount.length === 2) items.push({ op: "and", items: amount });
  else items.push(...amount);
  return { op: c.match === "any" ? "or" : "and", items };
}
