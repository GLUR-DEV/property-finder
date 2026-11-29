// Flow (matches api/marketplace.py):
//   1. cards.js scrolls the rentals page and returns every card's label
//   2. POST /api/marketplace/cards {labels}            -> {need: ["<id>", ...]}  (IDs are strings: 17 digits)
//   3. for each needed ID: open the item page in a background tab, run details.js,
//      POST /api/marketplace/details {id, cardLabel, regionSlug, ...}, close the tab.
// Fetches run here, in the service worker, because the API has no CORS headers and
// host_permissions lets the extension reach it anyway.

const DEFAULTS = { api: "http://127.0.0.1:8000", maxPerRun: 40, delaySec: 6, maxScrolls: 30 };
let running = false;
let stopRequested = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) });

function status(text, extra = {}) {
  chrome.storage.local.set({ status: { text, at: Date.now(), running, ...extra } });
  chrome.runtime.sendMessage({ type: "status", text, running }).catch(() => {});
}

async function post(api, path, body) {
  const r = await fetch(api + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${await r.text()}`);
  return r.json();
}

function waitForLoad(tabId, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(listener); clearTimeout(t); resolve(); };
    const listener = (id, info) => { if (id === tabId && info.status === "complete") done(); };
    const t = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function readListing(id) {
  const tab = await chrome.tabs.create({ url: `https://www.facebook.com/marketplace/item/${id}/`, active: false });
  try {
    await waitForLoad(tab.id);
    await sleep(2000);
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["details.js"] });
    return res?.result || null;
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function run(tabId) {
  if (running) return;
  running = true; stopRequested = false;
  const s = await settings();
  try {
    status("Scrolling the rentals page…");
    const page = await chrome.tabs.sendMessage(tabId, { type: "collectCards", maxScrolls: s.maxScrolls });
    if (page?.error) throw new Error(page.error);
    const { labels, regionSlug } = page;

    const cards = await post(s.api, "/api/marketplace/cards", { labels: labels.slice(0, 3000) });
    const skipped = Object.values(cards.skipped || {}).reduce((a, b) => a + b, 0);
    const need = cards.need.slice(0, s.maxPerRun);
    status(`${cards.seen} cards: ${cards.known} known, ${skipped} skipped, ${cards.need.length} new. Opening ${need.length}…`);

    const labelById = new Map(labels.map((l) => [/listing (\d+)\s*$/.exec(l)?.[1], l]));
    let stored = 0, gone = 0, failed = 0;
    for (const [i, id] of need.entries()) {
      if (stopRequested) break;
      status(`Reading listing ${i + 1}/${need.length}…`);
      try {
        const d = await readListing(id);
        if (!d) throw new Error("no result");
        const res = await post(s.api, "/api/marketplace/details", {
          id, cardLabel: labelById.get(id) || "", regionSlug, ...d,
        });
        res.gone ? gone++ : stored++;
      } catch (e) {
        failed++; console.warn("listing", id, e);
      }
      await sleep((s.delaySec + Math.random() * s.delaySec) * 1000);   // be gentle, look human
    }
    running = false;
    status(`Done. ${stored} saved, ${gone} gone, ${failed} failed${cards.need.length > need.length ? `, ${cards.need.length - need.length} left for next run` : ""}.`);
  } catch (e) {
    running = false;
    status(`Error: ${e.message}`);
  } finally {
    running = false;
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "start") run(msg.tabId);
  if (msg?.type === "stop") { stopRequested = true; status("Stopping after this listing…"); }
  if (msg?.type === "progress") status(msg.text);
});
