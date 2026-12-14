// Da cosa è fatto il saldo di un membro: per conto, per tipo di movimento e i movimenti che pesano di più.
import {
  balanceItems,
  cents,
  effectivePayer,
  type BalanceContext,
  type BalanceItem,
  type Transaction,
} from "@noi2contiamo/core";
import { getLocalTimeZone, parseDate } from "@internationalized/date";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { t, type MessageKey } from "../../i18n/it";
import { Amount, Button, Link, formatDate } from "../../ui";
import { cx } from "../../ui/cx";
import { NetAmount } from "./BalancePage";
import local from "./balance.module.css";

const SHOWN = 25;

type Kind = "expense" | "expenseRefund" | "income" | "transfer" | "settlement";
const KIND_KEYS: Readonly<Record<Kind, MessageKey>> = {
  expense: "balance.kind.expense",
  expenseRefund: "balance.kind.expenseRefund",
  income: "balance.kind.income",
  transfer: "balance.kind.transfer",
  settlement: "balance.kind.settlement",
};

const kindOf = (tx: Transaction): Kind =>
  tx.type === "transfer"
    ? tx.settlement
      ? "settlement"
      : "transfer"
    : tx.type === "income"
      ? "income"
      : tx.isRefund
        ? "expenseRefund"
        : "expense";

/** Somma degli effetti per chiave, dal gruppo che pesa di più. */
function groupBy(
  items: readonly BalanceItem<Transaction>[],
  memberId: string,
  key: (tx: Transaction) => string,
): { key: string; cents: number; count: number }[] {
  const map = new Map<string, { cents: number; count: number }>();
  for (const { tx, effect } of items) {
    const k = key(tx);
    const cur = map.get(k) ?? { cents: 0, count: 0 };
    map.set(k, { cents: cur.cents + (effect[memberId] ?? 0), count: cur.count + 1 });
  }
  return [...map].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
}

export function BalanceBreakdown({
  memberId,
  netCents,
  name,
  transactions,
  ctx,
  accountName,
  memberName,
}: {
  readonly memberId: string;
  readonly netCents: number;
  readonly name: string;
  readonly transactions: readonly Transaction[];
  readonly ctx: BalanceContext;
  readonly accountName: (id: string) => string;
  readonly memberName: (id: string) => string;
}) {
  const [all, setAll] = useState(false);
  const items = balanceItems(transactions, ctx, memberId);
  const byAccount = groupBy(items, memberId, (tx) => tx.accountId);
  const byKind = groupBy(items, memberId, kindOf);
  const shown = all ? items : items.slice(0, SHOWN);
  const split = (tx: Transaction) =>
    tx.split
      ? Object.entries(tx.split.shares)
          .map(([id, bp]) => `${memberName(id)} ${String(Math.round(bp / 100))}%`)
          .join(" · ") + ` (${t(`split.source.${tx.split.source}` as MessageKey)})`
      : "";
  const payer = (tx: Transaction) => {
    const id = effectivePayer(tx, ctx.accounts);
    return id ? memberName(id) : t("tx.commonFund");
  };

  return (
    <details className={cx(local.breakdown)}>
      <summary className={cx(local.summary)}>
        <ChevronRight aria-hidden="true" size={18} className={cx(local.chevron)} />
        <span className={cx(local.summaryName)}>{name}</span>
        <NetAmount value={netCents} />
        <span className={cx(local.muted)}>{t("balance.items", { count: String(items.length) })}</span>
      </summary>
      <div className={cx(local.breakdownBody)}>
        <p className={cx(local.muted)}>{t("balance.breakdownHelp", { name })}</p>
        <div className={cx(local.groups)}>
          <section>
            <h4 className={cx(local.groupTitle)}>{t("balance.byKind")}</h4>
            <ul className={cx(local.sums)}>
              {byKind.map((g) => (
                <li key={g.key}>
                  <span>
                    {t(KIND_KEYS[g.key as Kind])} <span className={cx(local.muted)}>({g.count})</span>
                  </span>
                  <NetAmount value={g.cents} />
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h4 className={cx(local.groupTitle)}>{t("balance.byAccount")}</h4>
            <ul className={cx(local.sums)}>
              {byAccount.map((g) => (
                <li key={g.key}>
                  <span>
                    {accountName(g.key)} <span className={cx(local.muted)}>({g.count})</span>
                  </span>
                  <NetAmount value={g.cents} />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <h4 className={cx(local.groupTitle)}>{t("balance.topItems")}</h4>
        <div className={cx(local.tableWrap)}>
          <table className={cx(local.table)}>
            <thead>
              <tr>
                <th scope="col">{t("balance.col.date")}</th>
                <th scope="col">{t("balance.col.what")}</th>
                <th scope="col">{t("balance.col.why")}</th>
                <th scope="col" className={cx(local.end)}>
                  {t("balance.col.amount")}
                </th>
                <th scope="col" className={cx(local.end)}>
                  {t("balance.col.effect", { name })}
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ tx, effect }) => (
                <tr key={tx.id}>
                  <td>{formatDate(parseDate(tx.date).toDate(getLocalTimeZone()))}</td>
                  <td>
                    <Link href={`/movimenti/${tx.id}`}>{tx.description || t(KIND_KEYS[kindOf(tx)])}</Link>
                    <div className={cx(local.muted)}>{accountName(tx.accountId)}</div>
                  </td>
                  <td className={cx(local.muted)}>
                    {tx.type === "transfer"
                      ? t("balance.why.transfer", {
                          from: accountName(tx.accountId),
                          to: accountName(tx.toAccountId ?? ""),
                        })
                      : t(tx.type === "income" ? "balance.why.income" : "balance.why.expense", {
                          payer: payer(tx),
                          split: split(tx),
                        })}
                  </td>
                  <td className={cx(local.end)}>
                    <Amount value={cents(tx.amountCents)} />
                  </td>
                  <td className={cx(local.end)}>
                    <NetAmount value={effect[memberId] ?? 0} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {items.length > SHOWN ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              setAll(!all);
            }}
          >
            {all ? t("balance.showLess") : t("balance.showAll", { count: String(items.length) })}
          </Button>
        ) : null}
      </div>
    </details>
  );
}
