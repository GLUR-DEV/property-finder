// Flow (matches api/marketplace.py ingest_cards):
//   1. cards.js scrolls the rentals page and reads every card (title, price, place, thumbnail, label)
//   2. POST /api/marketplace/cards {cards: [...]} in batches; the API stores them as they are.
// No listing pages are opened. IDs stay strings (17 digits). Fetches run here, in the service
// worker, because the API has no CORS headers and host_permissions lets the extension reach it.

const DEFAULTS = { api: "http://127.0.0.1:8000", maxScrolls: 30 };
const BATCH = 100;
let running = false;

const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) });

function status(text) {
  chrome.storage.local.set({ status: { text, at: Date.now(), running } });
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

async function run(tabId) {
  if (running) return;
  running = true;
  const s = await settings();
  try {
    status("Scrolling the rentals page…");
    const page = await chrome.tabs.sendMessage(tabId, { type: "collectCards", maxScrolls: s.maxScrolls });
    if (page?.error) throw new Error(page.error);
    const cards = page.cards.map((c) => ({ ...c, regionSlug: page.regionSlug }));

    let fresh = 0, known = 0, skipped = 0;
    for (let i = 0; i < cards.length; i += BATCH) {
      status(`Sending cards ${i + 1}–${Math.min(i + BATCH, cards.length)} of ${cards.length}…`);
      const res = await post(s.api, "/api/marketplace/cards", { cards: cards.slice(i, i + BATCH) });
      fresh += res.new; known += res.known;
      skipped += Object.values(res.skipped || {}).reduce((a, b) => a + b, 0);
    }
    running = false;
    status(`Done. ${cards.length} cards: ${fresh} new, ${known} already saved, ${skipped} skipped (not rentals).`);
  } catch (e) {
    running = false;
    status(`Error: ${e.message}`);
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "start") run(msg.tabId);
  if (msg?.type === "progress") status(msg.text);
});
