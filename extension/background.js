// Service worker: per-tab toolbar badge + Alt+P ("toggle-mask") command.
// Every chrome callback consumes chrome.runtime.lastError so the worker never logs/crashes on closed tabs.
importScripts('src/consts.js', 'src/settings.js');

(function () {
  const GM = globalThis.GM;
  const C = GM.C;
  const B = C.BADGE;
  const K = C.STORAGE_KEYS;

  // TODO(orchestrator): move to consts.js
  const L = Object.freeze({
    PEEK_TEXT: 'PEEK',
    PEEK_COLOR: '#bc4c00',
    PEEK_TITLE: 'Gift Mask: peeking (prices visible)',
    NA_TITLE: 'Gift Mask: not available on this page',
    STATUS_TIMEOUT_MS: 800,
    RECOMPUTE_DELAY_MS: 300, // let content scripts apply a settings change before asking them
    PENDING_AT_KEY: 'pendingAt',
    PENDING_TAB_KEY: 'pendingTab',
    PENDING_DISABLE: 'disable',
    POPUP_PATH: 'popup/popup.html',
    POPUP_W: 320,
    POPUP_H: 480,
  });

  const ignore = () => void chrome.runtime.lastError;

  function setBadge(tabId, state) {
    let text = '';
    let color = B.ON_COLOR;
    let title = '';
    if (state === 'on') { text = B.ON_TEXT; title = B.ON_TITLE; }
    else if (state === 'off') { text = B.OFF_TEXT; color = B.OFF_COLOR; title = B.OFF_TITLE; }
    else if (state === 'peek') { text = L.PEEK_TEXT; color = L.PEEK_COLOR; title = L.PEEK_TITLE; }
    else { title = L.NA_TITLE; }
    try {
      chrome.action.setBadgeText({ tabId, text }, ignore);
      if (text) chrome.action.setBadgeBackgroundColor({ tabId, color }, ignore);
      chrome.action.setTitle({ tabId, title }, ignore);
    } catch (_) { /* tab gone */ }
  }

  // Ask the top frame of a tab for status. Resolves reply or null; never rejects.
  function askStatus(tabId) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => finish(null), L.STATUS_TIMEOUT_MS);
      try {
        chrome.tabs.sendMessage(tabId, { type: C.MSG.STATUS }, { frameId: 0 }, (res) => {
          void chrome.runtime.lastError;
          finish(res || null);
        });
      } catch (_) { finish(null); }
    });
  }

  // Badge from settings + host (deterministic) rather than the content's possibly-stale `active`.
  async function recompute(tabId, settings) {
    const st = await askStatus(tabId);
    if (!st || !st.host) return setBadge(tabId, 'none');
    const s = settings || (await GM.settings.load());
    if (!GM.settings.isActiveFor(st.host, s)) return setBadge(tabId, 'off');
    setBadge(tabId, st.peeking ? 'peek' : 'on');
  }

  async function recomputeAll() {
    let tabs = [];
    try { tabs = await chrome.tabs.query({}); } catch (_) { return; }
    const s = await GM.settings.load();
    await Promise.all(tabs.map((t) => (t.id >= 0 ? recompute(t.id, s).catch(() => {}) : null)));
  }

  // ---- content reports ----
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!msg || msg.type !== C.MSG.REPORT || !sender || !sender.tab) return;
    if (sender.frameId !== undefined && sender.frameId !== 0) return; // only the top frame decides the badge
    const state = !msg.active ? 'off' : msg.peeking ? 'peek' : 'on';
    setBadge(sender.tab.id, state);
  });

  chrome.tabs.onActivated.addListener(({ tabId }) => { recompute(tabId).catch(() => {}); });
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info && info.status === 'complete') recompute(tabId).catch(() => {});
  });
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area !== 'sync') return;
    setTimeout(() => { recomputeAll().catch(() => {}); }, L.RECOMPUTE_DELAY_MS);
  });

  // ---- Alt+P ----
  async function activeTab() {
    try {
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return t || null;
    } catch (_) { return null; }
  }

  async function openUnlockPopup(tabId) {
    try {
      await chrome.action.openPopup();
      return;
    } catch (_) { /* no focused window / unsupported: fall back */ }
    const q = tabId != null ? `?mode=unlock&tab=${tabId}` : '?mode=unlock';
    try {
      await chrome.windows.create({
        url: chrome.runtime.getURL(L.POPUP_PATH + q),
        type: 'popup',
        width: L.POPUP_W,
        height: L.POPUP_H,
      });
    } catch (_) {}
  }

  async function onToggleCommand() {
    const s = await GM.settings.load();
    const tab = await activeTab();
    const st = tab ? await askStatus(tab.id) : null;
    const host = st && st.host;
    // Known host: toggle by what this page shows. Unknown host (chrome://, no content): global toggle.
    const isOn = host ? GM.settings.isActiveFor(host, s) : s.enabled;
    if (isOn) {
      try {
        await chrome.storage.session.set({
          [K.PENDING_ACTION]: L.PENDING_DISABLE,
          [L.PENDING_AT_KEY]: Date.now(),
          [L.PENDING_TAB_KEY]: tab ? tab.id : null,
        });
      } catch (_) {}
      await openUnlockPopup(tab ? tab.id : null);
      return;
    }
    // Turning ON never needs the passcode.
    const patch = { [K.ENABLED]: true };
    if (host && s.siteOff[host]) {
      const next = Object.assign({}, s.siteOff);
      delete next[host];
      patch[K.SITE_OFF] = next;
    }
    try { await GM.settings.save(patch); } catch (_) {}
  }

  chrome.commands.onCommand.addListener((cmd) => {
    if (cmd === 'toggle-mask') onToggleCommand().catch(() => {});
  });

  // Exposed for tests only.
  GM.background = { onToggleCommand, recompute, setBadge };
})();
