// Editor delle condizioni come espressione E / O / NON con gruppi annidati (le parentesi).
import { Plus, X } from "lucide-react";
import { t, type MessageKey } from "../../i18n/it";
import { Button, IconButton, MoneyField, Select, TextField, Checkbox, type Option } from "../../ui";
import { cx } from "../../ui/cx";
import {
  isDraftGroup,
  newCond,
  type CondField,
  type DescOp,
  type DraftCond,
  type DraftGroup,
  type DraftNode,
} from "./ruleForm";
import own from "./rules.module.css";

const MAX_DEPTH = 6;
const FIELDS: readonly CondField[] = ["description", "type", "account", "payee", "member", "amount"];

export interface ExprChoices {
  readonly account: readonly Option[];
  readonly payee: readonly Option[];
  readonly member: readonly Option[];
}

type Path = readonly number[];

/** Sostituisce il nodo al percorso dato (copia immutabile); `null` lo toglie. */
function replaceAt(g: DraftGroup, path: Path, next: DraftNode | null): DraftGroup {
  const [head, ...rest] = path;
  if (head === undefined) return next !== null && isDraftGroup(next) ? next : g;
  const items = g.items.flatMap((n, i): DraftNode[] => {
    if (i !== head) return [n];
    if (rest.length === 0) return next === null ? [] : [next];
    return isDraftGroup(n) ? [replaceAt(n, rest, next)] : [n];
  });
  return { ...g, items };
}

const toggleNot = <T extends { readonly not?: true | undefined }>(n: T): T => {
  if (n.not === true) {
    return Object.fromEntries(Object.entries(n).filter(([k]) => k !== "not")) as T;
  }
  return { ...n, not: true };
};

export function RuleExprEditor({
  value,
  onChange,
  choices,
}: {
  readonly value: DraftGroup;
  readonly onChange: (next: DraftGroup) => void;
  readonly choices: ExprChoices;
}) {
  const update = (path: Path, next: DraftNode | null) => {
    onChange(replaceAt(value, path, next));
  };
  return (
    <div className={cx(own.expr)}>
      <p className={cx(own.help)}>{t("rules.expr.help")}</p>
      <p className={cx(own.help)}>{t("rules.descHelp")}</p>
      <GroupView group={value} path={[]} update={update} choices={choices} />
    </div>
  );
}

interface ViewProps {
  readonly path: Path;
  readonly update: (path: Path, next: DraftNode | null) => void;
  readonly choices: ExprChoices;
}

function GroupView({ group, path, update, choices }: ViewProps & { readonly group: DraftGroup }) {
  const root = path.length === 0;
  const join = t(group.op === "and" ? "rules.expr.joinAnd" : "rules.expr.joinOr");
  return (
    <fieldset className={cx(own.exprGroup)} data-negated={group.not === true} data-root={root}>
      <legend className={cx(own.exprHead)}>
        <Checkbox
          isSelected={group.not === true}
          onChange={() => {
            update(path, toggleNot(group));
          }}
        >
          <span title={t("rules.expr.notGroup")}>{t("rules.expr.not")}</span>
        </Checkbox>
        <Select
          label={t(root ? "rules.expr.root" : "rules.expr.group")}
          sort={false}
          options={[
            { id: "and", label: t("rules.expr.op.and") },
            { id: "or", label: t("rules.expr.op.or") },
          ]}
          value={group.op}
          onChange={(key) => {
            update(path, { ...group, op: key === "or" ? "or" : "and" });
          }}
        />
        {root ? null : (
          <IconButton
            label={t("rules.expr.removeGroup")}
            icon={<X aria-hidden="true" size={18} />}
            onPress={() => {
              update(path, null);
            }}
          />
        )}
      </legend>
      {group.items.length === 0 ? <p className={cx(own.help)}>{t("rules.expr.empty")}</p> : null}
      {group.items.map((n, i) => {
        const p = [...path, i];
        return (
          <div key={p.join(".")} className={cx(own.exprItem)}>
            {i > 0 ? <span className={cx(own.exprJoin)}>{join}</span> : null}
            {isDraftGroup(n) ? (
              <GroupView group={n} path={p} update={update} choices={choices} />
            ) : (
              <CondView cond={n} path={p} update={update} choices={choices} />
            )}
          </div>
        );
      })}
      <div className={cx(own.exprActions)}>
        <Button
          variant="secondary"
          size="sm"
          icon={<Plus aria-hidden="true" size={16} />}
          onPress={() => {
            update(path, { ...group, items: [...group.items, newCond("description")] });
          }}
        >
          {t("rules.expr.addCond")}
        </Button>
        {path.length + 1 < MAX_DEPTH ? (
          <Button
            variant="ghost"
            size="sm"
            icon={<Plus aria-hidden="true" size={16} />}
            onPress={() => {
              update(path, {
                ...group,
                items: [
                  ...group.items,
                  { op: "or", items: [newCond("description"), newCond("description")] },
                ],
              });
            }}
          >
            {t("rules.expr.addGroup")}
          </Button>
        ) : null}
      </div>
    </fieldset>
  );
}

function CondView({ cond, path, update, choices }: ViewProps & { readonly cond: DraftCond }) {
  const set = (next: DraftCond) => {
    update(path, cond.not === true ? { ...next, not: true } : next);
  };
  return (
    <div className={cx(own.exprCond)} data-negated={cond.not === true}>
      <Checkbox
        isSelected={cond.not === true}
        onChange={() => {
          update(path, toggleNot(cond));
        }}
      >
        <span title={t("rules.expr.notCond")}>{t("rules.expr.not")}</span>
      </Checkbox>
      <Select
        label={t("rules.expr.field")}
        options={FIELDS.map((f) => ({ id: f, label: t(`rules.expr.field.${f}` as MessageKey) }))}
        value={cond.field}
        onChange={(key) => {
          const field = String(key ?? "description") as CondField;
          if (field !== cond.field) set(newCond(field));
        }}
      />
      <CondValue cond={cond} set={set} choices={choices} />
      <IconButton
        label={t("rules.expr.removeCond")}
        icon={<X aria-hidden="true" size={18} />}
        onPress={() => {
          update(path, null);
        }}
      />
    </div>
  );
}

function CondValue({
  cond,
  set,
  choices,
}: {
  readonly cond: DraftCond;
  readonly set: (next: DraftCond) => void;
  readonly choices: ExprChoices;
}) {
  switch (cond.field) {
    case "type":
      return (
        <Select
          label={t("rules.expr.value")}
          options={[
            { id: "expense", label: t("tx.type.expense") },
            { id: "income", label: t("tx.type.income") },
          ]}
          value={cond.value}
          onChange={(key) => {
            set({ ...cond, value: key === "income" ? "income" : "expense" });
          }}
        />
      );
    case "account":
    case "payee":
    case "member": {
      const options = choices[cond.field];
      const known = cond.value === "" || options.some((o) => o.id === cond.value);
      return (
        <Select
          label={t("rules.expr.value")}
          options={known ? options : [...options, { id: cond.value, label: t("rules.sum.missing") }]}
          value={cond.value === "" ? null : cond.value}
          onChange={(key) => {
            set({ ...cond, value: key === null ? "" : String(key) });
          }}
        />
      );
    }
    case "description":
      return (
        <>
          <Select
            label={t("rules.expr.op")}
            sort={false}
            options={(["contains", "startsWith", "equals", "pattern"] as const).map((op) => ({
              id: op,
              label: t(`rules.descOp.${op}`),
            }))}
            value={cond.op}
            onChange={(key) => {
              set({ ...cond, op: (key ?? "contains") as DescOp });
            }}
          />
          <TextField
            label={t("rules.descValue")}
            value={cond.value}
            onChange={(v) => {
              set({ ...cond, value: v });
            }}
          />
        </>
      );
    case "amount":
      return (
        <>
          <Select
            label={t("rules.expr.op")}
            sort={false}
            options={[
              { id: "gte", label: t("rules.expr.amount.gte") },
              { id: "lte", label: t("rules.expr.amount.lte") },
            ]}
            value={cond.op}
            onChange={(key) => {
              set({ ...cond, op: key === "lte" ? "lte" : "gte" });
            }}
          />
          <MoneyField
            label={t("rules.expr.value")}
            value={cond.value}
            onChange={(v) => {
              set({ ...cond, value: v });
            }}
          />
        </>
      );
  }
}
