// Counts a visit with GoatCounter (no cookies). build.mjs adds this only when app.config.json names a counter.
(() => {
  if (["localhost", "127.0.0.1"].includes(location.hostname)) return; // Test runs are not visitors.
  const { src, dataset } = document.currentScript;
  // Always the game's own folder, so index.html and links with extras count as one page.
  // Challenge links keep the map after the #, which is never sent.
  window.goatcounter = { path: new URL("../", src).pathname };
  // After everything else, so a slow or blocked counter can't hold up the game or its offline storage.
  addEventListener("load", () => {
    const script = document.createElement("script");
    script.async = true;
    script.dataset.goatcounter = dataset.counter;
    script.src = "https://gc.zgo.at/count.js";
    document.head.append(script);
  });
})();
