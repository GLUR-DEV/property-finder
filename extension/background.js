// Two ways cards reach the API (api/marketplace.py):
//   Manual: you click "Scan this page" on a Marketplace rentals page. The page's URL is saved
//           (POST /api/marketplace/urls) so watches can use it, and the cards are sent in
//           batches to POST /api/marketplace/cards.
//   Watch:  every 30 seconds the extension checks in (GET /api/marketplace/task). When a watch
//           wants a scan, it opens that URL in a background tab, scrolls, sends the cards to
//           POST /api/marketplace/task/{id} and closes the tab. No clicks needed.
// IDs stay strings (17 digits). Fetches run here, in the service worker, because the API has
// no CORS headers and host_permissions lets the extension reach it anyway.

const DEFAULTS = { api: "http://127.0.0.1:8000", maxScrolls: 30 };
const BATCH = 100;
let running = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) });

function status(text) {
  chrome.storage.local.set({ status: { text, at: Date.now(), running } });
  chrome.runtime.sendMessage({ type: "status", text, running }).catch(() => {});
}

async function request(api, path, body) {
  const r = await fetch(api + path, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${await r.text()}`);
  return r.json();
}

// Ask a tab's cards.js to scroll and read the cards. Right after a tab loads the content
// script may not be listening yet, so retry for a few seconds.
async function collect(tabId, maxScrolls) {
  for (let attempt = 0; ; attempt++) {
    try {
      const page = await chrome.tabs.sendMessage(tabId, { type: "collectCards", maxScrolls });
      if (page?.error) throw new Error(page.error);
      return { ...page, cards: page.cards.map((c) => ({ ...c, regionSlug: page.regionSlug })) };
    } catch (e) {
      if (attempt >= 10 || !/Receiving end does not exist|Could not establish connection/.test(e.message)) throw e;
      await sleep(1000);
    }
  }
}

// ---------------------------------------------------------------- manual scan

async function runManual(tabId) {
  if (running) return;
  running = true;
  const s = await settings();
  try {
    status("Scrolling the rentals page…");
    const page = await collect(tabId, s.maxScrolls);
    await request(s.api, "/api/marketplace/urls", { url: page.pageUrl });   // for watches

    let fresh = 0, known = 0, skipped = 0;
    for (let i = 0; i < page.cards.length; i += BATCH) {
      status(`Sending cards ${i + 1}–${Math.min(i + BATCH, page.cards.length)} of ${page.cards.length}…`);
      const res = await request(s.api, "/api/marketplace/cards", { cards: page.cards.slice(i, i + BATCH) });
      fresh += res.new; known += res.known;
      skipped += Object.values(res.skipped || {}).reduce((a, b) => a + b, 0);
    }
    status(`Done. ${page.cards.length} cards: ${fresh} new, ${known} already saved, ${skipped} skipped (not rentals). Page saved for watches.`);
  } catch (e) {
    status(`Error: ${e.message}`);
  } finally {
    running = false;
  }
}

// ---------------------------------------------------------------- watch scans

function waitForLoad(tabId, timeoutMs = 45000) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(listener); clearTimeout(timer); resolve(); };
    const listener = (id, info) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function runTask(api, task, maxScrolls) {
  running = true;
  status("Watch: scanning Marketplace in a background tab…");
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url: task.url, active: false });
    await waitForLoad(tab.id);
    await sleep(2000);
    const page = await collect(tab.id, maxScrolls);
    await request(api, `/api/marketplace/task/${task.id}`, { cards: page.cards });
    status(`Watch: sent ${page.cards.length} cards (${new Date().toLocaleTimeString()}).`);
  } catch (e) {
    await request(api, `/api/marketplace/task/${task.id}`, { cards: [], error: e.message.slice(0, 500) }).catch(() => {});
    status(`Watch scan failed: ${e.message}`);
  } finally {
    if (tab) chrome.tabs.remove(tab.id).catch(() => {});
    running = false;
  }
}

async function checkIn() {
  if (running) return;   // the API still sees us as live from the previous check-in
  const s = await settings();
  try {
    const { task } = await request(s.api, "/api/marketplace/task");
    chrome.storage.local.set({ lastCheckIn: { at: Date.now(), ok: true } });
    if (task) await runTask(s.api, task, s.maxScrolls);
  } catch {
    chrome.storage.local.set({ lastCheckIn: { at: Date.now(), ok: false } });   // API not running
  }
}

// Every 30 seconds while Chrome is open (the shortest alarm Chrome allows).
chrome.alarms.create("checkIn", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === "checkIn") checkIn(); });
chrome.runtime.onStartup.addListener(checkIn);
chrome.runtime.onInstalled.addListener(checkIn);

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "start") runManual(msg.tabId);
  if (msg?.type === "progress") status(msg.text);
});
