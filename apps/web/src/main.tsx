import type { DataAdapter } from "@noi2contiamo/data";
import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, createHashRouter, RouterProvider } from "react-router";
import { loadAdapter } from "./adapter";
import { applyDebugParam, logError, logInfo } from "./debug/log";
import { withLogging } from "./debug/loggedAdapter";
import { AdapterProvider } from "./data/AdapterContext";
import { createQueryClient } from "./queryClient";
import { routes } from "./routes";
import { UiProvider } from "./ui";
import "./ui/tokens.css";
import "./ui/accents.css";
import "./ui/base.css";
import { BusyIndicator } from "./ui/BusyIndicator";

const root = document.getElementById("root");
if (!root) throw new Error("Elemento #root mancante");

// Catalogo dei componenti solo in sviluppo: in produzione il ramo sparisce dal bundle.
const UiCatalog = import.meta.env.DEV
  ? lazy(() => import("./dev/UiCatalog").then((module) => ({ default: module.UiCatalog })))
  : null;

// Fascia della demo del sito: solo in quella build.
const DemoBanner =
  import.meta.env.VITE_BACKEND === "demo"
    ? lazy(() => import("./demo/DemoBanner").then((module) => ({ default: module.DemoBanner })))
    : null;

function render(adapter: DataAdapter, container: HTMLElement) {
  // La demo sta in una sottocartella di GitHub Pages, che non sa riscrivere i percorsi verso index.html.
  const demo = import.meta.env.VITE_BACKEND === "demo";
  const router = demo ? createHashRouter(routes) : createBrowserRouter(routes);
  // Solo il percorso: i parametri possono contenere codici di accesso (ritorno dalla banca, inviti).
  router.subscribe((state) => {
    logInfo("nav", { path: state.location.pathname });
  });
  const page =
    UiCatalog && window.location.pathname === "/dev/ui" ? <UiCatalog /> : <RouterProvider router={router} />;
  createRoot(container).render(
    <StrictMode>
      <UiProvider>
        {DemoBanner ? (
          <Suspense fallback={null}>
            <DemoBanner />
          </Suspense>
        ) : null}
        <AdapterProvider adapter={adapter}>
          <QueryClientProvider client={createQueryClient()}>
            <Suspense fallback={null}>{page}</Suspense>
            <BusyIndicator />
          </QueryClientProvider>
        </AdapterProvider>
      </UiProvider>
    </StrictMode>,
  );
}

applyDebugParam(window.location.search);
window.addEventListener("error", (event) => {
  logError("window.error", event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  logError("window.unhandledrejection", event.reason);
});

// Dopo un deploy una scheda aperta da tempo può chiedere file che non esistono più: si ricarica una volta
// (al massimo ogni 30 secondi, per non entrare in un giro infinito) invece di restare su una pagina nera.
const RELOAD_KEY = "n2c.reloadedAt";
function reloadOnce(reason: string): boolean {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? "0");
  if (Date.now() - last < 30_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  logError("app.reload", reason);
  window.location.reload();
  return true;
}
window.addEventListener("vite:preloadError", (event) => {
  if (reloadOnce("preloadError")) event.preventDefault();
});

/** Messaggio di ripiego senza React: compare se l'app non riesce a partire. */
function showStartupError(): void {
  if (!root) return;
  if (root.childElementCount > 0) return;
  const box = document.createElement("div");
  box.setAttribute("role", "alert");
  box.style.cssText =
    "max-width:28rem;margin:20vh auto;padding:1.5rem;font:16px system-ui,sans-serif;color:var(--color-text);text-align:center";
  const text = document.createElement("p");
  text.textContent = "L'app non è partita. Di solito basta ricaricare la pagina.";
  const button = document.createElement("button");
  button.textContent = "Ricarica";
  button.style.cssText = "padding:.5rem 1.25rem;font:inherit;cursor:pointer";
  button.addEventListener("click", () => {
    window.location.reload();
  });
  box.append(text, button);
  root.append(box);
}

// Se dopo 20 secondi non c'è ancora niente sullo schermo, almeno un pulsante per ricaricare.
window.setTimeout(showStartupError, 20_000);

void loadAdapter()
  .catch((error: unknown) => {
    logError("app.adapter", error);
    if (!reloadOnce("adapter")) showStartupError();
    return new Promise<never>(() => undefined);
  })
  .then((adapter) => {
    logInfo("app.start", {
      backend: import.meta.env.VITE_BACKEND,
      version: import.meta.env.VITE_APP_VERSION ?? "dev",
      path: window.location.pathname,
    });
    render(withLogging(adapter), root);
  });
