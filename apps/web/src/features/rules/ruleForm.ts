// Dal modulo della regola al documento e ritorno, più il riassunto in italiano (spec 0007, AC-11, AC-14).
import { formatBasisPoints, formatCents } from "../../ui/format";
import {
  exprFromFlat,
  isGroup,
  type BasisPoints,
  type Cents,
  type Payee,
  type Rule,
  type RuleCond,
  type RuleGroup,
  type RuleNode,
  type WriteDocOf,
} from "@noi2contiamo/core";
import { t, type MessageKey } from "../../i18n/it";
import type { SplitDraft } from "../transactions/newTransaction";
import { resolvePayee } from "../transactions/newTransaction";

export type DescOp = "contains" | "startsWith" | "equals" | "pattern";
export type EntryKind = "expense" | "income";
export type CondField = RuleCond["field"];

/** Condizione in modifica: il valore può mancare ancora ("" o null). */
export type DraftCond =
  | { readonly field: "type"; readonly value: EntryKind; readonly not?: true | undefined }
  | {
      readonly field: "account" | "payee" | "member";
      readonly value: string;
      readonly not?: true | undefined;
    }
  | {
      readonly field: "description";
      readonly op: DescOp;
      readonly value: string;
      readonly not?: true | undefined;
    }
  | {
      readonly field: "amount";
      readonly op: "gte" | "lte";
      readonly value: Cents | null;
      readonly not?: true | undefined;
    };
export interface DraftGroup {
  readonly op: "and" | "or";
  readonly not?: true | undefined;
  readonly items: readonly DraftNode[];
}
export type DraftNode = DraftCond | DraftGroup;
export const isDraftGroup = (n: DraftNode): n is DraftGroup => "items" in n;

/** Una condizione nuova per il campo scelto, col valore ancora da scegliere. */
export function newCond(field: CondField): DraftCond {
  switch (field) {
    case "type":
      return { field, value: "expense" };
    case "description":
      return { field, op: "contains", value: "" };
    case "amount":
      return { field, op: "gte", value: null };
    default:
      return { field, value: "" };
  }
}

const notOf = (n: { readonly not?: true | undefined }) => (n.not === true ? { not: true as const } : {});

/** Dall'espressione salvata a quella in modifica. */
export function draftOf(g: RuleGroup): DraftGroup {
  return {
    op: g.op,
    ...notOf(g),
    items: g.items.map((n: RuleNode): DraftNode =>
      isGroup(n) ? draftOf(n) : n.field === "amount" ? { ...n, value: n.value as Cents } : n,
    ),
  };
}

/** Il testo della prima condizione sulla descrizione (per suggerire il destinatario). */
export function firstDescription(g: DraftGroup): string | null {
  for (const n of g.items) {
    const found = isDraftGroup(n)
      ? firstDescription(n)
      : n.field === "description" && n.not !== true && n.value.trim() !== ""
        ? n.value
        : null;
    if (found !== null) return found;
  }
  return null;
}

/** Dall'espressione in modifica a quella da salvare: condizioni incomplete e gruppi vuoti tolti. */
export function exprOf(g: DraftGroup): RuleGroup {
  const items = g.items.flatMap((n): RuleNode[] => {
    if (isDraftGroup(n)) {
      const sub = exprOf(n);
      return sub.items.length > 0 ? [sub] : [];
    }
    if (n.field === "amount") return n.value !== null && n.value > 0 ? [{ ...n, value: n.value }] : [];
    if (n.field === "description") {
      const value = n.value.trim();
      return value !== "" ? [{ ...n, value }] : [];
    }
    return n.value !== "" ? [n] : [];
  });
  return { op: g.op, ...notOf(g), items };
}

export interface RuleFormState {
  readonly name: string;
  readonly enabled: boolean;
  /** Le condizioni come espressione AND / OR / NOT; le condizioni incomplete non si salvano. */
  readonly expr: DraftGroup;
  readonly categoryId: string | null;
  readonly payeeText: string;
  readonly splitOn: boolean;
  readonly split: SplitDraft;
  readonly transferAccountId: string | null;
  readonly recurring: boolean;
}

type RuleBody = Pick<WriteDocOf<"rules">, "name" | "enabled" | "conditions" | "actions">;

export function emptyForm(memberIds: readonly string[]): RuleFormState {
  return {
    name: "",
    enabled: true,
    expr: { op: "and", items: [newCond("type"), newCond("description")] },
    categoryId: null,
    payeeText: "",
    splitOn: false,
    split: { kind: "bp", shares: Object.fromEntries(memberIds.map((id) => [id, null])) },
    transferAccountId: null,
    recurring: false,
  };
}

/** Lo stato del modulo da una regola salvata o da una bozza (per esempio quella dal movimento). */
export function formOf(
  rule: RuleBody,
  payees: readonly Pick<Payee, "id" | "name">[],
  memberIds: readonly string[],
  newPayeeName: string | null = null,
): RuleFormState {
  const c = rule.conditions;
  const a = rule.actions;
  const base = emptyForm(memberIds);
  return {
    ...base,
    name: rule.name,
    enabled: rule.enabled ?? true,
    expr: draftOf(c.expr ?? exprFromFlat(c)),
    categoryId: a.categoryId ?? null,
    payeeText: payees.find((p) => p.id === a.payeeId)?.name ?? newPayeeName ?? "",
    splitOn: a.split !== undefined,
    split: a.split ? { kind: "bp", shares: { ...base.split.shares, ...a.split.shares } } : base.split,
    transferAccountId: a.transferAccountId ?? null,
    recurring: a.recurring === true,
  };
}

/** Il documento della regola dallo stato del modulo; il destinatario nuovo si crea nello stesso commit. */
export function ruleOf(
  form: RuleFormState,
  base: { readonly id: string; readonly order: number },
  payees: readonly Payee[],
  newId: () => string,
): { readonly rule: WriteDocOf<"rules">; readonly createPayee: WriteDocOf<"payees"> | null } {
  const payee = resolvePayee(form.payeeText, payees, newId);
  const shares = Object.fromEntries(
    Object.entries(form.split.shares).filter((e): e is [string, number] => e[1] !== null && e[1] > 0),
  );
  const rule: WriteDocOf<"rules"> = {
    id: base.id,
    order: base.order,
    name: form.name.trim(),
    enabled: form.enabled,
    conditions: { match: "all", expr: exprOf(form.expr) },
    actions: {
      categoryId: form.transferAccountId ? undefined : (form.categoryId ?? undefined),
      payeeId: payee.payeeId ?? undefined,
      split: form.splitOn && !form.transferAccountId ? { kind: "bp", shares } : undefined,
      transferAccountId: form.transferAccountId ?? undefined,
      recurring: form.recurring ? true : undefined,
    },
  };
  return { rule: withoutUndefined(rule), createPayee: payee.create };
}

/** Le chiavi `undefined` non vanno scritte (Firestore le rifiuta, lo schema stretto le ignora). */
function withoutUndefined(rule: WriteDocOf<"rules">): WriteDocOf<"rules"> {
  const clean = <T extends object>(o: T): T =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  return { ...rule, conditions: clean(rule.conditions), actions: clean(rule.actions) };
}

export interface Names {
  readonly category: (id: string) => string | null;
  readonly payee: (id: string) => string | null;
  readonly account: (id: string) => string | null;
  readonly member: (id: string) => string | null;
}

const OP_KEYS: Readonly<Record<DescOp, MessageKey>> = {
  contains: "rules.descOp.contains",
  startsWith: "rules.descOp.startsWith",
  equals: "rules.descOp.equals",
  pattern: "rules.descOp.pattern",
};
const TYPE_KEYS: Readonly<Record<"expense" | "income" | "transfer", MessageKey>> = {
  expense: "tx.type.expense",
  income: "tx.type.income",
  transfer: "tx.type.transfer",
};

/** "Se descrizione contiene «esselunga» → categoria Spesa, destinatario Esselunga". */
export function describeRule(rule: Pick<Rule, "conditions" | "actions">, names: Names): string {
  const c = rule.conditions;
  const a = rule.actions;
  const missing = t("rules.sum.missing");
  const list = (ids: readonly string[], name: (id: string) => string | null) =>
    ids.map((id) => name(id) ?? missing).join(", ");
  const conds: string[] = [];
  if (c.types)
    conds.push(t("rules.sum.type", { value: c.types.map((x) => t(TYPE_KEYS[x]).toLowerCase()).join(", ") }));
  if (c.accountIds) conds.push(t("rules.sum.account", { value: list(c.accountIds, names.account) }));
  if (c.payeeIds) conds.push(t("rules.sum.payee", { value: list(c.payeeIds, names.payee) }));
  if (c.memberIds) conds.push(t("rules.sum.member", { value: list(c.memberIds, names.member) }));
  if (c.description)
    conds.push(t("rules.sum.desc", { op: t(OP_KEYS[c.description.op]), value: c.description.value }));
  const min = c.amountMinCents;
  const max = c.amountMaxCents;
  if (min !== undefined && max !== undefined)
    conds.push(
      t("rules.sum.amountRange", { min: formatCents(min as Cents), max: formatCents(max as Cents) }),
    );
  else if (min !== undefined) conds.push(t("rules.sum.amountMin", { min: formatCents(min as Cents) }));
  else if (max !== undefined) conds.push(t("rules.sum.amountMax", { max: formatCents(max as Cents) }));
  const acts: string[] = [];
  if (a.categoryId) acts.push(t("rules.sum.category", { value: names.category(a.categoryId) ?? missing }));
  if (a.payeeId) acts.push(t("rules.sum.setPayee", { value: names.payee(a.payeeId) ?? missing }));
  if (a.split)
    acts.push(
      t("rules.sum.split", {
        value: Object.entries(a.split.shares)
          .map(([id, bp]) => `${names.member(id) ?? missing} ${formatBasisPoints(bp as BasisPoints)}`)
          .join(" · "),
      }),
    );
  if (a.transferAccountId)
    acts.push(t("rules.sum.transfer", { value: names.account(a.transferAccountId) ?? missing }));
  if (a.recurring) acts.push(t("rules.sum.recurring"));
  const joiner = c.match === "any" ? t("rules.sum.or") : t("rules.sum.and");
  const when = c.expr ? describeExpr(c.expr, names, true) : conds.join(joiner);
  return `${t("rules.sum.if")} ${when} → ${acts.join(", ")}`;
}

/** «tipo spesa e (conto A oppure conto B) e non descrizione contiene «x»». */
export function describeExpr(g: RuleGroup, names: Names, root = false): string {
  const missing = t("rules.sum.missing");
  const cond = (c: RuleCond): string => {
    switch (c.field) {
      case "type":
        return t("rules.sum.type", { value: t(TYPE_KEYS[c.value]).toLowerCase() });
      case "account":
        return t("rules.sum.account", { value: names.account(c.value) ?? missing });
      case "payee":
        return t("rules.sum.payee", { value: names.payee(c.value) ?? missing });
      case "member":
        return t("rules.sum.member", { value: names.member(c.value) ?? missing });
      case "description":
        return t("rules.sum.desc", { op: t(OP_KEYS[c.op]), value: c.value });
      case "amount":
        return c.op === "gte"
          ? t("rules.sum.amountMin", { min: formatCents(c.value as Cents) })
          : t("rules.sum.amountMax", { max: formatCents(c.value as Cents) });
    }
  };
  const parts = g.items.map((n) => {
    if (isGroup(n)) return describeExpr(n, names);
    return n.not === true ? `${t("rules.sum.not")} ${cond(n)}` : cond(n);
  });
  const text = parts.join(g.op === "or" ? t("rules.sum.or") : t("rules.sum.and"));
  if (g.not === true) return `${t("rules.sum.not")} (${text})`;
  return root || parts.length < 2 ? text : `(${text})`;
}
