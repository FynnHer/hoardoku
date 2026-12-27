// Install help, offline support and updates. Loaded by the tags build.mjs adds.
(() => {
  // Installing and offline use need https, and http would keep separate saved times.
  if (location.protocol === "http:" && !["localhost", "127.0.0.1"].includes(location.hostname)) {
    location.protocol = "https:";
    return;
  }
  const root = new URL("../", document.currentScript.src);
  const doc = document.documentElement;
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  // The steps name buttons in the phone's own menus, so they follow the phone's language.
  const TEXT = {
    en: {
      title: "Add the game to your home screen",
      intro: "It opens full screen and works without internet.",
      ios: ["Open this page in <b>Safari</b>.", "Tap <b>Share</b>. If you don’t see it, tap the <b>three dots</b> next to the address first.", "Scroll down and tap <b>Add to Home Screen</b>.", "Leave <b>Open as Web App</b> on if it is shown, then tap <b>Add</b>."],
      iosNote: "The installed game keeps its own times, separate from Safari.",
      android: ["Open this page in <b>Chrome</b>.", "Tap the <b>three dots</b> next to the address.", "Tap <b>Install and create shortcut</b> or <b>Add to Home screen</b>.", "Tap <b>Install</b>."],
      close: "Got it", ready: "A new version is ready.", update: "Update", later: "Later",
    },
    de: {
      title: "Spiel zum Home-Bildschirm hinzufügen",
      intro: "Es startet im Vollbild und läuft auch ohne Internet.",
      ios: ["Öffne diese Seite in <b>Safari</b>.", "Tippe auf <b>Teilen</b>. Falls du es nicht siehst, tippe zuerst auf die <b>drei Punkte</b> neben der Adresse.", "Scrolle nach unten und tippe auf <b>Zum Home-Bildschirm</b>.", "Lass <b>Als Web-App öffnen</b> an, falls es angezeigt wird, und tippe auf <b>Hinzufügen</b>."],
      iosNote: "Das installierte Spiel speichert eigene Zeiten, getrennt von Safari.",
      android: ["Öffne diese Seite in <b>Chrome</b>.", "Tippe auf die <b>drei Punkte</b> neben der Adresse.", "Tippe auf <b>Installieren</b> oder <b>Zum Startbildschirm hinzufügen</b>.", "Bestätige mit <b>Installieren</b>."],
      close: "Alles klar", ready: "Eine neue Version ist bereit.", update: "Aktualisieren", later: "Später",
    },
  };
  const lang = /^de/i.test(navigator.language) ? "de" : "en";
  const t = TEXT[lang];

  // ---- Install -------------------------------------------------------------
  let installPrompt = null;

  function refreshInstallButtons() {
    const canInstall = !isInstalled();
    doc.classList.toggle("pwa-can-install", canInstall);
    if (canInstall) document.querySelectorAll("[data-pwa-install][hidden]").forEach((el) => (el.hidden = false));
  }

  function showInstallHelp() {
    const steps = (list) => `<ol>${list.map((s) => `<li><span>${s}</span></li>`).join("")}</ol>`;
    const both = !isIOS && !isAndroid;
    const sheet = document.createElement("dialog");
    sheet.className = "pwa-sheet";
    sheet.lang = lang;
    sheet.setAttribute("aria-label", t.title);
    sheet.innerHTML =
      `<h2>${t.title}</h2><p>${t.intro}</p>` +
      (isIOS || both ? `${both ? "<h3>iPhone</h3>" : ""}${steps(t.ios)}<small>${t.iosNote}</small>` : "") +
      (isAndroid || both ? `${both ? "<h3>Android</h3>" : ""}${steps(t.android)}` : "") +
      `<button type="button">${t.close}</button>`;
    sheet.querySelector("button").onclick = () => sheet.close();
    sheet.onclick = (e) => e.target === sheet && sheet.close();
    sheet.onclose = () => sheet.remove();
    document.body.append(sheet);
    sheet.showModal();
  }

  async function install() {
    if (!installPrompt) return showInstallHelp();
    const prompt = installPrompt;
    installPrompt = null; // The browser allows each prompt to be used once.
    await prompt.prompt();
  }

  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
  });
  addEventListener("appinstalled", () => doc.classList.remove("pwa-can-install"));
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-pwa-install]")) install();
  });
  document.addEventListener("DOMContentLoaded", refreshInstallButtons);
  refreshInstallButtons();
  window.PiratePWA = { install, showInstallHelp, isInstalled };

  // Ask the browser not to clear saved times when storage runs low.
  if (isInstalled()) navigator.storage?.persist?.().catch(() => {});

  // ---- Offline and updates ---------------------------------------------------
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  let accepted = false;
  let hadController = Boolean(sw.controller);

  function offerUpdate(onAccept) {
    document.querySelector(".pwa-toast")?.remove();
    const toast = document.createElement("div");
    toast.className = "pwa-toast";
    toast.setAttribute("role", "status");
    toast.lang = lang;
    toast.innerHTML = `<span>${t.ready}</span><button type="button" class="pwa-later">${t.later}</button><button type="button" class="pwa-update">${t.update}</button>`;
    toast.querySelector(".pwa-later").onclick = () => toast.remove();
    toast.querySelector(".pwa-update").onclick = onAccept;
    document.body.append(toast);
  }

  function offerWaiting(registration) {
    if (!registration.waiting || !sw.controller) return;
    offerUpdate(() => {
      if (!registration.waiting) return location.reload();
      accepted = true;
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
    });
  }

  sw.addEventListener("controllerchange", () => {
    if (accepted) return location.reload();
    // Another tab accepted the update. Never reload a running level unasked.
    if (hadController) offerUpdate(() => location.reload());
    hadController = true;
  });

  addEventListener("load", async () => {
    try {
      const registration = await sw.register(new URL("sw.js", root), { scope: root.href, updateViaCache: "none" });
      offerWaiting(registration);
      // Sound comes last, and not at all when the player has data saving on.
      if (!navigator.connection?.saveData) sw.ready.then((r) => r.active.postMessage({ type: "STORE_EXTRAS" }));
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => worker.state === "installed" && offerWaiting(registration));
      });
      // Installed apps can stay open for days, so look again when the player returns.
      let lastCheck = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" || Date.now() - lastCheck < 30 * 60_000) return;
        lastCheck = Date.now();
        registration.update().catch(() => {});
      });
    } catch (error) {
      console.warn("Offline support is not available:", error);
    }
  });
})();
