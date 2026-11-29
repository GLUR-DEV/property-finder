// Runs on Marketplace pages. On request, scrolls the rentals feed and collects the
// accessible label of every listing link, e.g.
//   "2 beds 1 bath Flat/apartment, NZ$575, Auckland, New Zealand, listing 24954888290801094"
// which api/marketplace.py parse_card() reads.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function itemId(href) {
  const m = /\/marketplace\/item\/(\d+)/.exec(href || "");
  return m ? m[1] : null;
}

function labelFor(a) {
  const id = itemId(a.getAttribute("href"));
  if (!id) return null;
  let label = (a.getAttribute("aria-label") || "").trim();
  if (!label) {
    // Fallback: build the same shape from the card's visible lines (price, title, place).
    const lines = a.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
    const price = lines.find((l) => /^(NZ\$[\d,]+|FREE)$/i.test(l));
    const rest = lines.filter((l) => l !== price && !/^NZ\$/.test(l));
    if (!price || rest.length < 2) return null;
    const place = rest[rest.length - 1].replace(/,\s*New Zealand$/i, "");
    const title = rest.slice(0, -1).join(" ");
    label = `${title}, ${price}, ${place}, New Zealand`;
  }
  if (!/listing \d+\s*$/.test(label)) label = `${label}, listing ${id}`;
  return label;
}

function collect() {
  const labels = new Map();
  for (const a of document.querySelectorAll('a[href*="/marketplace/item/"]')) {
    const id = itemId(a.getAttribute("href"));
    const label = labelFor(a);
    if (id && label && !labels.has(id)) labels.set(id, label);
  }
  return labels;
}

async function scrollAndCollect(maxScrolls, onProgress) {
  const all = new Map();
  let still = 0;
  for (let i = 0; i < maxScrolls && still < 4; i++) {
    const before = all.size;
    for (const [id, label] of collect()) all.set(id, label);
    onProgress?.(all.size);
    still = all.size === before ? still + 1 : 0;
    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(1500 + Math.random() * 1000);
  }
  for (const [id, label] of collect()) all.set(id, label);
  return [...all.values()];
}

function regionSlug() {
  // /marketplace/auckland/propertyrentals -> "auckland"
  const m = /^\/marketplace\/([^/]+)\/propertyrentals/.exec(location.pathname);
  return m ? m[1].toLowerCase() : "";
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "collectCards") return;
  if (!/\/propertyrentals/.test(location.pathname)) {
    reply({ error: "Open a Marketplace Property Rentals page first (facebook.com/marketplace/<city>/propertyrentals)." });
    return;
  }
  scrollAndCollect(msg.maxScrolls ?? 30, (n) =>
    chrome.runtime.sendMessage({ type: "progress", text: `Found ${n} listings…` })
  ).then((labels) => reply({ labels, regionSlug: regionSlug() }));
  return true; // async reply
});
