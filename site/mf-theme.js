// mf-theme: tema chiaro/scuro condiviso con https://www.matteo-filippini.it
// Va caricato nel <head>: applica subito il tema salvato per evitare il flash.
(() => {
  const root = document.documentElement;
  try {
    const salvato = localStorage.getItem("theme");
    if (salvato) root.setAttribute("data-theme", salvato);
  } catch {
    // Storage non disponibile: resta il tema del sistema.
  }

  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element) || !e.target.closest("#mfTheme")) return;
    const attuale =
      root.getAttribute("data-theme") ??
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const prossimo = attuale === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", prossimo);
    try {
      localStorage.setItem("theme", prossimo);
    } catch {
      // Storage non disponibile: il tema vale solo per questa visita.
    }
  });
})();
