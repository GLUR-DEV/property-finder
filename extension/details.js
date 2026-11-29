// Injected into a listing tab (facebook.com/marketplace/item/<id>/) by background.js.
// Returns the fields MarketplaceDetails in api/main.py accepts. Facebook's class names are
// obfuscated and change often, so everything here is found by visible text and structure.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const main = document.querySelector('[role="main"]') || document.body;

  // Wait for the page to render (title or a "not available" message).
  for (let i = 0; i < 30; i++) {
    if (main.querySelector("h1") || /isn't available|no longer available|not available/i.test(main.innerText)) break;
    await sleep(500);
  }
  const bodyText = main.innerText || "";
  if (!main.querySelector("h1") && /(this listing|this content) (isn't|is no longer|is not) available|no longer available/i.test(bodyText)) {
    return { gone: true };
  }

  // Expand the description ("See more").
  for (const el of main.querySelectorAll('[role="button"], span')) {
    if (/^see more$/i.test(clean(el.textContent))) { el.click(); await sleep(400); break; }
  }

  const h1 = main.querySelector("h1");
  const title = clean(h1?.innerText);

  // Short leaf texts in reading order, used to find labelled sections.
  const leaves = [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.children.length === 0 || n.tagName === "SPAN" && ![...n.children].some((c) => c.innerText)) {
      const t = clean(n.innerText);
      if (t && n.offsetParent !== null) leaves.push({ el: n, t });
    }
  }
  const dedup = (arr) => arr.filter((x, i) => i === 0 || x.t !== arr[i - 1].t);
  const L = dedup(leaves);
  const idx = (re, from = 0) => L.findIndex((x, i) => i >= from && re.test(x.t));

  const start = Math.max(0, idx(new RegExp("^" + title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$")));
  const priceText = L.slice(start, start + 8).map((x) => x.t).find((t) => /^(NZ)?\$\s?[\d,]/.test(t)) || "";
  const listedText = L.slice(start, start + 15).map((x) => x.t).find((t) => /^(just )?listed\b/i.test(t)) || "";

  // "Unit details" block: lines until the next section heading.
  const HEADINGS = /^(description|seller('s)? description|seller information|location is approximate|rental location|today's picks|send seller a message|details|about this rental)$/i;
  let details = [];
  const ud = idx(/^(unit|rental|property) details$/i);
  if (ud >= 0) {
    for (let i = ud + 1; i < L.length && details.length < 40; i++) {
      if (HEADINGS.test(L[i].t)) break;
      if (L[i].t.length < 80) details.push(L[i].t);
    }
  }

  // Description: the longest text under a Description heading, else the longest block on the page.
  let description = "";
  const di = idx(/^(seller('s)? )?description$/i, start);
  const pool = di >= 0 ? L.slice(di + 1, di + 6) : L.slice(start);
  for (const x of pool) if (x.t.length > description.length && !HEADINGS.test(x.t)) description = x.el.innerText.trim();
  description = description.replace(/\s*See less$/i, "");

  // Location line: the text near "Location is approximate", or "Listed ... in <place>".
  let loc = "";
  const li = idx(/location is approximate/i);
  if (li > 0) loc = L.slice(Math.max(0, li - 3), li).map((x) => x.t).filter((t) => t.length < 80).pop() || "";
  if (!loc) { const m = / in ([^·]+)$/.exec(listedText); if (m) loc = m[1]; }

  // Photos: only the listing's own gallery images, which Facebook labels alt="Photo of <title>".
  // The rest of the page (contacts/chat sidebar, seller avatar, ads, other listings) also uses
  // fbcdn images, so anything without that label is ignored. De-duplicated by file path
  // (the gallery repeats the first photo as the large preview).
  const photos = [];
  const seenPaths = new Set();
  for (const img of document.querySelectorAll('img[alt^="Photo of "]')) {
    if (!/fbcdn\.net/.test(img.src) || img.closest('a[href*="/marketplace/item/"]')) continue;
    const path = new URL(img.src).pathname;
    if (seenPaths.has(path)) continue;
    seenPaths.add(path);
    photos.push(img.src);
    if (photos.length >= 20) break;
  }

  // Raw capture: everything in the listing panel, in reading order, minus the sponsored ad,
  // the message box and the report line. The API doesn't store this yet (it ignores unknown
  // fields); it's sent so the server can start keeping it later without changing the extension.
  const root = (() => {
    let el = h1;
    while (el && el !== document.body && !el.querySelector('img[alt^="Photo of "]')) el = el.parentElement;
    return el || main;
  })();
  // The sponsored block is the smallest ancestor of its "About ads" link that also holds its
  // "Learn more" button.
  let adBlock = null;
  for (let el = root.querySelector('a[href*="/ads/about"]'); el && el !== root; el = el.parentElement) {
    if (el.querySelector('[aria-label="Learn more"], [aria-label="Advertiser link"]')) { adBlock = el; break; }
  }
  const inAd = (el) => adBlock && adBlock.contains(el);
  const UI_LINE = /^(send seller a message|hi, is this available\?|send|message|save|share|see more|see less|view listing location|\(|\))$/i;
  const REPORT = /^report this listing/i;

  const adText = new Set(adBlock ? adBlock.innerText.split("\n").map(clean).filter(Boolean) : []);
  const lines = [];
  let inAdLines = false;
  for (const t of root.innerText.split("\n").map(clean)) {
    if (!t) continue;
    if (t === "Ad") { inAdLines = true; continue; }
    if (inAdLines && /^seller information$/i.test(t)) inAdLines = false;
    if (inAdLines || adText.has(t) || UI_LINE.test(t) || REPORT.test(t)) continue;
    lines.push(t);
  }

  const images = [];
  for (const img of root.querySelectorAll("img")) {
    if (inAd(img) || !/fbcdn\.net/.test(img.src)) continue;
    if (!img.alt && img.closest('[aria-hidden="true"]')) continue;
    images.push({ alt: img.alt || "", src: img.src });
  }
  for (const im of root.querySelectorAll("image")) {
    if (inAd(im)) continue;
    const src = im.getAttribute("xlink:href") || im.getAttribute("href") || "";
    const label = im.closest("[aria-label]")?.getAttribute("aria-label") || "";
    if (src) images.push({ alt: label, src, kind: "avatar" });
  }
  const links = [];
  for (const a of root.querySelectorAll("a[href]")) {
    if (inAd(a)) continue;
    links.push({ text: clean(a.innerText) || a.getAttribute("aria-label") || "", href: a.href });
  }
  const labels = [...new Set([...root.querySelectorAll("[aria-label]")].filter((e) => !inAd(e))
    .map((e) => e.getAttribute("aria-label")))];

  const raw = { url: location.href, capturedAt: new Date().toISOString(), lines, images, links, labels };

  return {
    title,
    priceText: priceText.slice(0, 100),
    listedText: listedText.slice(0, 200),
    details,
    location: loc.slice(0, 200),
    description: description.slice(0, 20000),
    photos,
    raw,
  };
})();
