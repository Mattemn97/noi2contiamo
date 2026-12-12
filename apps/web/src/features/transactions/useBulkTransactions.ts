// Azioni su più movimenti insieme: si ripetono le operazioni singole dell'adapter, una dopo l'altra.
import type { Transaction } from "@noi2contiamo/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAdapter } from "../../data/AdapterContext";
import { keys, unwrap } from "../../data/queries";
import { t } from "../../i18n/it";
import { useToast } from "../../ui";

/** Campi modificabili in blocco; `null` sul conto non è ammesso, sulla categoria sì (nessuna). */
export interface BulkPatch {
  readonly categoryId?: string | null;
  readonly accountId?: string;
}

/** Il movimento con la modifica applicata, o `null` se la modifica non ha senso per lui (giroconti e categorie). */
export function patched(tx: Transaction, patch: BulkPatch): Transaction | null {
  if (patch.categoryId !== undefined && tx.type === "transfer") return null;
  if (patch.accountId !== undefined && tx.toAccountId === patch.accountId) return null;
  return {
    ...tx,
    ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
    ...(patch.accountId !== undefined ? { accountId: patch.accountId } : {}),
  };
}

export function useBulkTransactions(familyId: string, onDone: () => void) {
  const adapter = useAdapter();
  const client = useQueryClient();
  const toast = useToast();
  const refresh = async () => {
    onDone();
    await client.invalidateQueries({ queryKey: keys.collection(familyId, "transactions") });
  };

  const remove = useMutation({
    mutationFn: async (ids: readonly string[]) => {
      for (const id of ids) unwrap(await adapter.remove(familyId, "transactions", id));
      return ids.length;
    },
    onSuccess: async (count) => {
      toast.show({ message: t("tx.bulk.deleted", { count: String(count) }) });
      await refresh();
    },
    onError: refresh,
  });

  const update = useMutation({
    mutationFn: async ({ txs, patch }: { txs: readonly Transaction[]; patch: BulkPatch }) => {
      const next = txs.map((tx) => patched(tx, patch)).filter((tx) => tx !== null);
      for (const tx of next) unwrap(await adapter.put(familyId, "transactions", tx));
      return { done: next.length, skipped: txs.length - next.length };
    },
    onSuccess: async ({ done, skipped }) => {
      toast.show({
        message:
          skipped > 0
            ? t("tx.bulk.updatedSkipped", { count: String(done), skipped: String(skipped) })
            : t("tx.bulk.updated", { count: String(done) }),
      });
      await refresh();
    },
    onError: refresh,
  });

  return { remove, update };
}
