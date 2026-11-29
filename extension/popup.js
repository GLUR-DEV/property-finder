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
