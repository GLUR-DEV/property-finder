// Runs on Marketplace pages. On request, scrolls the rentals feed and collects every
// listing card, using only what the card itself shows (no listing pages are opened).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function itemId(href) {
  const m = /\/marketplace\/item\/(\d+)/.exec(href || "");
  return m ? m[1] : null;
}

// Everything a feed card shows, read from the card's own HTML:
//   <a aria-label="Room for rent in Blockhouse bay, NZ$280, Auckland, New Zealand, listing 1567…"
//      href="/marketplace/item/1567…/">
//     <img alt="Room for rent in Blockhouse bay in Auckland, New Zealand" src="…fbcdn.net/…">
//     <span>NZ$280</span> <span>Room for rent in Blockhouse bay</span> <span>Auckland, New Zealand</span>
function readCard(a) {
  const id = itemId(a.getAttribute("href"));
  if (!id) return null;
  const img = a.querySelector("img");
  // The text lines in order: price, title, place (some cards add a struck-out old price).
  const lines = [...a.querySelectorAll('span[dir="auto"]')]
    .filter((s) => !s.querySelector('span[dir="auto"]'))
    .map((s) => s.textContent.replace(/\s+/g, " ").trim()).filter(Boolean);
  const isPrice = (t) => /^(NZ)?\$\s?[\d,]|^free$/i.test(t);
  const prices = lines.filter(isPrice);
  const rest = lines.filter((t) => !isPrice(t));
  return {
    id,
    label: (a.getAttribute("aria-label") || "").trim(),
    priceText: prices[0] || "",
    title: rest[0] || "",
    place: rest[rest.length - 1] && rest.length > 1 ? rest[rest.length - 1] : "",
    image: img && /fbcdn\.net/.test(img.src) ? img.src : "",
    imageAlt: img?.alt || "",
  };
}

function collect() {
  const cards = new Map();
  for (const a of document.querySelectorAll('a[href*="/marketplace/item/"]')) {
    const card = readCard(a);
    if (card && !cards.has(card.id)) cards.set(card.id, card);
  }
  return cards;
}

async function scrollAndCollect(maxScrolls, onProgress) {
  const all = new Map();
  let still = 0;
  for (let i = 0; i < maxScrolls && still < 4; i++) {
    const before = all.size;
    for (const [id, card] of collect()) all.set(id, card);
    onProgress?.(all.size);
    still = all.size === before ? still + 1 : 0;
    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(1500 + Math.random() * 1000);
  }
  for (const [id, card] of collect()) all.set(id, card);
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
  ).then((cards) => reply({ cards, regionSlug: regionSlug(), pageUrl: location.origin + location.pathname + location.search }));
  return true; // async reply
});
