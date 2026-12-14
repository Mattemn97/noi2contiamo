// Avviso fisso in basso mentre l'app salva (anche operazioni lunghe come "Applica" o "Riapplica").
import { useIsMutating } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { t } from "../i18n/it";
import { cx } from "./cx";
import styles from "./BusyIndicator.module.css";

export function BusyIndicator() {
  const busy = useIsMutating() > 0;
  return (
    <div role="status" aria-live="polite" className={cx(styles.busy)} data-visible={busy}>
      {busy ? (
        <>
          <Loader2 aria-hidden="true" size={18} className={cx(styles.spin)} />
          {t("app.busy")}
        </>
      ) : null}
    </div>
  );
}
