const DEFAULTS = { api: "http://127.0.0.1:5080", maxScrolls: 10 };
const $ = (id) => document.getElementById(id);

chrome.storage.local.get([...Object.keys(DEFAULTS), "status"]).then((s) => {
  for (const k of Object.keys(DEFAULTS)) {
    $(k).value = s[k] ?? DEFAULTS[k];
    $(k).onchange = () => chrome.storage.local.set({ [k]: $(k).type === "number" ? Number($(k).value) : $(k).value });
  }
  if (s.status?.text) $("status").textContent = s.status.text;
});

$("start").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.runtime.sendMessage({ type: "start", tabId: tab.id });
};
chrome.runtime.onMessage.addListener((m) => { if (m.type === "status") $("status").textContent = m.text; });

// Watch link: the extension checks in with the API every 30 seconds while Chrome is open.
chrome.storage.local.get("lastCheckIn").then(({ lastCheckIn: c }) => {
  $("link").textContent = !c ? "Watches: waiting for first check-in…"
    : c.ok ? `Watches: connected to the app (checked in ${Math.round((Date.now() - c.at) / 1000)}s ago).`
    : "Watches: can't reach the app. Is python run.py running?";
});
