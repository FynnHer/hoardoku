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
  const isPhone = /iPhone|iPod/.test(ua) || (isAndroid && /Mobile/.test(ua));
  // Browsers inside other apps usually cannot install. On iPhones those leave out "Safari" or add their own name.
  const isInApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|musical_ly|BytedanceWebview|TikTok|Snapchat|Pinterest|LinkedInApp|GSA\//.test(ua) ||
    (isIOS && !/Safari\//.test(ua)) || (isAndroid && /; wv\)/.test(ua));
  const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  // The game is in English. Only the names of the phone's own menus follow the phone's language.
  const MENU = /^de/i.test(navigator.language)
    ? { share: "Teilen", add: "Zum Home-Bildschirm", web: "Als Web-App öffnen", confirm: "Hinzufügen", create: "Installieren", home: "Zum Startbildschirm hinzufügen", install: "Installieren" }
    : { share: "Share", add: "Add to Home Screen", web: "Open as Web App", confirm: "Add", create: "Install and create shortcut", home: "Add to Home screen", install: "Install" };
  const IPHONE_STEPS = [
    /CriOS/.test(ua)
      ? `Tap <b>${MENU.share}</b> in the address bar.`
      : `Tap <b>${MENU.share}</b>. If you don’t see it, tap the <b>three dots</b> next to the address first.`,
    `Scroll down and tap <b>${MENU.add}</b>.`,
    `Leave <b>${MENU.web}</b> on if it is shown, then tap <b>${MENU.confirm}</b>.`,
  ];
  const ANDROID_STEPS = [
    "Tap the <b>three dots</b> next to the address.",
    `Tap <b>${MENU.create}</b> or <b>${MENU.home}</b>.`,
    `Tap <b>${MENU.install}</b>.`,
  ];
  if (!isIOS || isInApp || /FxiOS|EdgiOS|OPT\//.test(ua)) IPHONE_STEPS.unshift("Open this page in <b>Safari</b>.");
  if (!isAndroid || isInApp || !/Chrome\//.test(ua) || /SamsungBrowser|EdgA|OPR\//.test(ua)) ANDROID_STEPS.unshift("Open this page in <b>Chrome</b>.");
  const stepList = (list) => `<ol>${list.map((s) => `<li><span>${s}</span></li>`).join("")}</ol>`;

  // ---- Notices ---------------------------------------------------------------
  // They wait for the start screen, so nothing ever covers a map.
  const inMap = () => Boolean(document.querySelector("#game:not([hidden])"));
  let pending = null;

  function notice(text, no, yes, onYes) {
    pending = () => {
      document.querySelector(".pwa-toast")?.remove();
      const toast = document.createElement("div");
      toast.className = "pwa-toast";
      toast.setAttribute("role", "status");
      toast.innerHTML = `<span>${text}</span><button type="button" class="plain">${no}</button><button type="button" class="primary">${yes}</button>`;
      toast.querySelector(".plain").onclick = () => toast.remove();
      toast.querySelector(".primary").onclick = () => { toast.remove(); onYes(); };
      document.body.append(toast);
    };
    showPending();
  }

  function showPending() {
    if (inMap()) return document.querySelector(".pwa-toast")?.remove();
    pending?.();
    pending = null;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const game = document.querySelector("#game");
    if (!game) return;
    new MutationObserver(() => {
      showPending();
      if (!inMap()) welcome();
    }).observe(game, { attributeFilter: ["hidden"] });
  });

  // ---- Install -------------------------------------------------------------
  let installPrompt = null;

  function refreshInstallButtons() {
    const canInstall = !isInstalled();
    doc.classList.toggle("pwa-can-install", canInstall);
    if (canInstall) document.querySelectorAll("[data-pwa-install][hidden]").forEach((el) => (el.hidden = false));
  }

  function showInstallHelp() {
    const both = !isIOS && !isAndroid;
    const sheet = document.createElement("dialog");
    sheet.className = "sheet pwa-sheet";
    sheet.setAttribute("aria-label", "Add the game to your home screen");
    sheet.innerHTML =
      `<h2 tabindex="-1" autofocus>On your home screen</h2><p>Opens full screen and works without internet.</p>` +
      (isIOS || both ? `${both ? "<h3>iPhone</h3>" : ""}${stepList(IPHONE_STEPS)}<small>The installed game starts with an empty hoard, separate from Safari. Save a copy of your progress first, then open it there under Settings.</small>` : "") +
      (isAndroid || both ? `${both ? "<h3>Android</h3>" : ""}${stepList(ANDROID_STEPS)}` : "") +
      (isIOS && document.querySelector("#open-copy") ? `<button type="button" class="plain">Save a copy first</button>` : "") +
      `<button type="button" class="primary">Got it</button>`;
    const copy = sheet.querySelector(".plain");
    if (copy) copy.onclick = () => { sheet.close(); document.querySelector("#open-copy").click(); };
    sheet.querySelector(".primary").onclick = () => sheet.close();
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
    if ((await prompt.userChoice)?.outcome === "accepted") document.querySelector(".pwa-welcome")?.close();
  }

  // The first visit on a phone opens with a page about installing. Someone who comes for a friend's
  // challenge plays first, because the link would not reach the installed app, and sees it afterwards.
  function welcome() {
    if (isInstalled() || !isPhone || inMap() || document.querySelector("dialog[open]")) return;
    let hasProgress;
    try {
      if (localStorage.getItem("hoardoku.welcomed")) return;
      localStorage.setItem("hoardoku.welcomed", "1");
      hasProgress = Number(localStorage.getItem("hoardoku.wins")) > 0;
    } catch {
      return; // Without storage the page would come back every time.
    }
    const page = document.createElement("dialog");
    page.className = "pwa-welcome";
    page.setAttribute("aria-label", "Install Hoardoku");
    const close = () => page.close();

    function fill() {
      const browser = isIOS ? "Safari" : "Chrome";
      const ready = Boolean(installPrompt);
      const copyFirst = isIOS && !isInApp && hasProgress && document.querySelector("#open-copy");
      const help = isInApp
        ? `<p>This app’s own browser can’t install games. Open the page in <b>${browser}</b>: look for that choice in the menu, or copy the link and paste it there.</p>`
        : ready ? "" : stepList(isIOS ? IPHONE_STEPS : ANDROID_STEPS);
      page.innerHTML =
        `<div class="pwa-welcome-top"><img src="${new URL("icons/icon-192.png", root)}" alt="" width="96" height="96">` +
        `<h2 tabindex="-1" autofocus>Install Hoardoku</h2><p>Free, full screen, and it works without internet.</p></div>` +
        (help ? `<div class="paper">${help}${copyFirst ? "<small>The installed game starts with an empty hoard. Save a copy of your progress to take it along.</small>" : ""}</div>` : "") +
        `<div class="pwa-welcome-end">` +
        (ready ? `<button type="button" class="primary" data-do="install">Install</button>` : "") +
        (isInApp ? `<button type="button" class="primary" data-do="link">Copy link</button>` : "") +
        (copyFirst ? `<button type="button" class="primary" data-do="copy">Save a copy first</button>` : "") +
        `<button type="button" class="quiet" data-do="play">Play in the browser</button></div>`;
    }
    page.onclick = async (event) => {
      const button = event.target.closest("[data-do]");
      switch (button?.dataset.do) {
        case "install": return install();
        case "play": return close();
        case "copy": close(); return document.querySelector("#open-copy").click();
        case "link":
          try {
            await navigator.clipboard.writeText(root.href);
            button.textContent = "Link copied";
          } catch {
            button.outerHTML = `<input class="pwa-link" readonly aria-label="Link to the game" value="${root.href}">`;
            page.querySelector(".pwa-link").select();
          }
      }
    };
    page.onclose = () => page.remove();
    // Android browsers often allow the install button only after a while.
    addEventListener("beforeinstallprompt", () => page.open && fill());
    addEventListener("appinstalled", close);
    fill();
    document.body.append(page);
    page.showModal();
  }

  // Right after the opening title.
  document.addEventListener("DOMContentLoaded", () => {
    if (/level=/.test(location.hash)) return;
    const title = document.querySelector("#title-card");
    if (!title) return welcome();
    new MutationObserver((_, watch) => {
      if (title.isConnected) return;
      watch.disconnect();
      welcome();
    }).observe(title.parentNode, { childList: true });
  });

  // The installed iPhone app starts empty, so the first time it offers to bring the progress along.
  document.addEventListener("DOMContentLoaded", () => {
    if (!isIOS || !isInstalled() || !document.querySelector("#open-copy")) return;
    try {
      if (localStorage.getItem("hoardoku.wins") || localStorage.getItem("hoardoku.bringOffered")) return;
      localStorage.setItem("hoardoku.bringOffered", "1");
    } catch {
      return;
    }
    notice("Played in Safari before?", "No", "Bring my progress", () => document.querySelector("#open-copy").click());
  });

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
  let switchedAt = 0; // when a new version was taken without asking
  const startedByLink = /level=/.test(location.hash);
  let hadController = Boolean(sw.controller);

  const offerUpdate = (onAccept) => notice("A new version is ready.", "Later", "Update", onAccept);

  // Browsers now and then let the request lie, so it is repeated while the new version still waits.
  function askToSwitch(registration, tries = 6) {
    if (!registration.waiting || !tries) return;
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
    setTimeout(() => askToSwitch(registration, tries - 1), 1000);
  }

  // At the start and on the way back from the background nothing is lost: an open map is
  // paused and saved, and comes back after the reload. In between, the player is asked.
  function takeWaiting(registration) {
    if (!registration.waiting || !sw.controller || document.querySelector("dialog[open]")) return false;
    switchedAt = Date.now();
    askToSwitch(registration);
    return true;
  }

  function offerWaiting(registration) {
    if (!registration.waiting || !sw.controller) return;
    offerUpdate(() => {
      if (!registration.waiting) return location.reload();
      accepted = true;
      askToSwitch(registration);
    });
  }

  sw.addEventListener("controllerchange", () => {
    const since = Date.now() - switchedAt;
    const idle = !inMap() && !document.querySelector("dialog[open]");
    if (accepted || since < 2500 || (since < 8000 && idle)) return location.reload();
    // Another tab accepted the update. Never reload a running level unasked.
    if (hadController) offerUpdate(() => location.reload());
    hadController = true;
  });

  addEventListener("load", async () => {
    try {
      const registration = await sw.register(new URL("sw.js", root), { scope: root.href, updateViaCache: "none" });
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => worker.state === "installed" && offerWaiting(registration));
      });
      // Installed apps can stay open for days, so look again when the player returns.
      let lastCheck = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" || takeWaiting(registration) || Date.now() - lastCheck < 5 * 60_000) return;
        lastCheck = Date.now();
        registration.update().catch(() => {});
      });
      if (!startedByLink && takeWaiting(registration)) return;
      offerWaiting(registration);
      // Sound comes last, and not at all when the player has data saving on.
      if (!navigator.connection?.saveData) sw.ready.then((r) => r.active.postMessage({ type: "STORE_EXTRAS" }));
    } catch (error) {
      console.warn("Offline support is not available:", error);
    }
  });
})();
