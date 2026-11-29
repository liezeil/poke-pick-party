// Popup UI: master/site/dim toggles, peek, passcode setup + prompt, tier legend.
// Policy: turning masking ON never needs the passcode; OFF, peek, legend, and settings changes do.
// Unlock state lives in memory only and is lost when the popup closes. This is a casual lock.
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  const C = GM.C;
  const K = C.STORAGE_KEYS;

  // TODO(orchestrator): move to consts.js
  const L = Object.freeze({
    MIN_PASS_LEN: 4,
    WRONG_PASS_DELAY_MS: 800,
    STATUS_TIMEOUT_MS: 800,
    STATUS_REFRESH_MS: 350,
    PENDING_TTL_MS: 60000,
    PENDING_AT_KEY: 'pendingAt',
    PENDING_TAB_KEY: 'pendingTab',
    PENDING_DISABLE: 'disable',
    MODE_UNLOCK: 'unlock',
    CURRENCY_SYMBOLS: Object.freeze({ USD: '$' }),
  });

  // ---------- pure helpers (tested in Node) ----------
  function legendLines(tiers) {
    if (!tiers || !Array.isArray(tiers.tiers)) return [];
    const sym = L.CURRENCY_SYMBOLS[tiers.currency] || '';
    const money = (n) => sym + n;
    return tiers.tiers.map((t) => {
      if (t.max === null || t.max === undefined) return `${t.label} = ${money(t.min)} and up`;
      if (!t.min) return `${t.label} = under ${money(t.max)}`;
      return `${t.label} = ${money(t.min)} to under ${money(t.max)}`;
    });
  }

  // Returns '' when valid, otherwise an error message.
  function validateNewPasscode(pass, confirm) {
    if (typeof pass !== 'string' || pass.length < L.MIN_PASS_LEN) return `Use at least ${L.MIN_PASS_LEN} characters.`;
    if (pass !== confirm) return 'Passcodes do not match.';
    return '';
  }

  function statusText(status, s) {
    if (!status || !status.host) return { text: 'Not available on this page', off: false, na: true };
    const active = GM.settings.isActiveFor(status.host, s);
    if (!active) return { text: `Masking OFF on ${status.host}`, off: true };
    if (status.peeking) return { text: `Peeking on ${status.host}`, off: false };
    const n = (status.pills || 0) + (status.masks || 0);
    return { text: `Masking ON · ${n} prices hidden on ${status.host}`, off: false };
  }

  function pendingIsFresh(action, at, now) {
    return action === L.PENDING_DISABLE && typeof at === 'number' && now - at >= 0 && now - at <= L.PENDING_TTL_MS;
  }

  GM.popupLogic = { L, legendLines, validateNewPasscode, statusText, pendingIsFresh };

  // In Node tests there is no popup DOM: stop here.
  if (typeof document === 'undefined' || !document.getElementById('main')) return;

  // ---------- popup runtime ----------
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const isUnlockWindow = params.get('mode') === L.MODE_UNLOCK;

  let unlocked = false;
  let settings = null;
  let tabId = params.has('tab') ? Number(params.get('tab')) : null;
  let host = null;
  let pendingResolve = null;
  let peekTimer = null;

  const show = (id, on) => { $(id).hidden = !on; };

  async function activeTabId() {
    if (tabId != null && Number.isFinite(tabId)) return tabId;
    try {
      const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
      tabId = t ? t.id : null;
    } catch (_) { tabId = null; }
    return tabId;
  }

  function sendToTab(msg, opts) {
    return new Promise(async (resolve) => {
      const id = await activeTabId();
      if (id == null) return resolve(null);
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => finish(null), L.STATUS_TIMEOUT_MS);
      try {
        chrome.tabs.sendMessage(id, msg, opts || {}, (res) => {
          void chrome.runtime.lastError;
          finish(res || null);
        });
      } catch (_) { finish(null); }
    });
  }

  // Status/host from the top frame only, so an iframe can't answer with its own host.
  const getStatus = () => sendToTab({ type: C.MSG.STATUS }, { frameId: 0 });

  function setLocked(on) {
    unlocked = !on;
    const el = $('lockState');
    el.textContent = unlocked ? 'Unlocked' : 'Locked';
    el.classList.toggle('open', unlocked);
    el.title = unlocked ? 'Unlocked until this popup closes' : 'Locked: changes need the passcode';
  }

  async function render() {
    settings = await GM.settings.load();
    const st = await getStatus();
    host = st && st.host ? st.host : null;
    const s = statusText(st, settings);
    $('status').textContent = s.text;
    $('status').classList.toggle('off', !!s.off);
    $('status').classList.toggle('na', !!s.na);
    document.body.classList.toggle('off', !!s.off || !settings.enabled);
    $('master').checked = settings.enabled;
    $('site').checked = !!host && !(settings.siteOff && settings.siteOff[host]);
    $('site').disabled = !host;
    $('siteLabel').textContent = host ? `This site (${host})` : 'This site';
    $('dim').checked = settings.dimOverBudget;
    $('peek').disabled = !host || !GM.settings.isActiveFor(host, settings);
  }

  // ---------- passcode prompt ----------
  function askPasscode(title) {
    if (unlocked) return Promise.resolve(true);
    if (pendingResolve) pendingResolve(false);
    $('promptTitle').textContent = title || 'Enter passcode';
    $('promptError').textContent = '';
    $('promptPass').value = '';
    show('prompt', true);
    show('main', false);
    $('promptPass').focus();
    return new Promise((resolve) => { pendingResolve = resolve; });
  }

  function closePrompt(result) {
    show('prompt', false);
    show('main', true);
    const r = pendingResolve;
    pendingResolve = null;
    if (r) r(result);
  }

  $('promptForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('promptOk');
    btn.disabled = true;
    const ok = await GM.settings.verifyPasscode($('promptPass').value);
    $('promptPass').value = '';
    if (ok) {
      setLocked(false);
      btn.disabled = false;
      closePrompt(true);
    } else {
      await new Promise((r) => setTimeout(r, L.WRONG_PASS_DELAY_MS));
      $('promptError').textContent = 'Wrong passcode.';
      btn.disabled = false;
      $('promptPass').focus();
    }
  });
  $('promptCancel').addEventListener('click', () => closePrompt(false));

  // ---------- first-run setup ----------
  $('setupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = validateNewPasscode($('setupPass').value, $('setupConfirm').value);
    if (err) { $('setupError').textContent = err; return; }
    await GM.settings.setPasscode($('setupPass').value);
    $('setupPass').value = $('setupConfirm').value = '';
    setLocked(false); // setting it unlocks this session
    show('setup', false);
    show('main', true);
    await render();
  });

  // ---------- toggles ----------
  $('master').addEventListener('change', async (e) => {
    const want = e.target.checked;
    if (want) {
      await GM.settings.save({ [K.ENABLED]: true });
    } else {
      e.target.checked = true; // stay on until verified
      if (!(await askPasscode('Passcode to turn masking OFF'))) return render();
      await GM.settings.save({ [K.ENABLED]: false });
    }
    render();
  });

  $('site').addEventListener('change', async (e) => {
    if (!host) return render();
    const want = e.target.checked;
    const s = await GM.settings.load();
    const siteOff = Object.assign({}, s.siteOff);
    if (want) {
      delete siteOff[host];
    } else {
      e.target.checked = true;
      if (!(await askPasscode(`Passcode to turn masking OFF on ${host}`))) return render();
      siteOff[host] = true;
    }
    await GM.settings.save({ [K.SITE_OFF]: siteOff });
    render();
  });

  $('dim').addEventListener('change', async (e) => {
    const want = e.target.checked;
    e.target.checked = !want;
    if (!(await askPasscode('Passcode to change settings'))) return render();
    await GM.settings.save({ [K.DIM_OVER_BUDGET]: want });
    render();
  });

  // ---------- peek ----------
  $('peek').addEventListener('click', async () => {
    if (!(await askPasscode('Passcode to peek'))) return;
    await sendToTab({ type: C.MSG.PEEK }); // all frames
    const btn = $('peek');
    let left = Math.round(C.PEEK_MS / 1000);
    btn.disabled = true;
    btn.textContent = `Peeking… ${left}s`;
    clearInterval(peekTimer);
    peekTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(peekTimer);
        btn.textContent = 'Peek';
        render();
      } else {
        btn.textContent = `Peeking… ${left}s`;
      }
    }, 1000);
  });

  // ---------- legend (tiers.js injected only after unlock) ----------
  function loadTiers() {
    if (GM.TIERS) return Promise.resolve(GM.TIERS);
    return new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = '../tiers.js';
      sc.onload = () => resolve(GM.TIERS);
      sc.onerror = reject;
      document.body.appendChild(sc);
    });
  }

  $('legendBtn').addEventListener('click', async () => {
    const slot = $('legendSlot');
    if (slot.firstChild) { slot.textContent = ''; return; } // toggle off
    if (!(await askPasscode('Passcode to view the tier legend'))) return;
    try {
      const lines = legendLines(await loadTiers());
      const ul = document.createElement('ul');
      ul.className = 'legend';
      for (const line of lines) {
        const li = document.createElement('li');
        li.textContent = line;
        ul.appendChild(li);
      }
      slot.appendChild(ul);
    } catch (_) {
      slot.textContent = 'Legend unavailable.';
    }
  });

  window.addEventListener('pagehide', () => {
    const slot = $('legendSlot');
    if (slot) slot.textContent = '';
  });

  // ---------- change passcode ----------
  $('changeBtn').addEventListener('click', async () => {
    if (!(await askPasscode('Passcode to change it'))) return;
    $('changeError').textContent = '';
    show('main', false);
    show('change', true);
    $('changePass').focus();
  });
  $('changeCancel').addEventListener('click', () => { show('change', false); show('main', true); });
  $('changeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = validateNewPasscode($('changePass').value, $('changeConfirm').value);
    if (err) { $('changeError').textContent = err; return; }
    await GM.settings.setPasscode($('changePass').value);
    $('changePass').value = $('changeConfirm').value = '';
    show('change', false);
    show('main', true);
  });

  // ---------- Alt+P pending disable ----------
  async function clearPending() {
    try { await chrome.storage.session.remove([K.PENDING_ACTION, L.PENDING_AT_KEY, L.PENDING_TAB_KEY]); } catch (_) {}
  }

  async function handlePending() {
    let p = {};
    try { p = await chrome.storage.session.get([K.PENDING_ACTION, L.PENDING_AT_KEY, L.PENDING_TAB_KEY]); } catch (_) {}
    const fresh = pendingIsFresh(p[K.PENDING_ACTION], p[L.PENDING_AT_KEY], Date.now());
    if (!fresh && !isUnlockWindow) { if (p[K.PENDING_ACTION]) await clearPending(); return; }
    if (tabId == null && p[L.PENDING_TAB_KEY] != null) tabId = p[L.PENDING_TAB_KEY];
    const ok = await askPasscode('Passcode to turn masking OFF (Alt+P)');
    await clearPending();
    if (ok) await GM.settings.save({ [K.ENABLED]: false });
    await render();
    if (isUnlockWindow) window.close();
  }

  // ---------- boot ----------
  GM.settings.onChange(() => render());
  (async () => {
    setLocked(true);
    if (!(await GM.settings.hasPasscode())) {
      show('setup', true);
      $('status').textContent = 'Masking is ON. Set a passcode to finish setup.';
      $('setupPass').focus();
      return;
    }
    show('main', true);
    await render();
    await handlePending();
    setInterval(render, L.STATUS_REFRESH_MS * 10); // keep the hidden-count fresh without hammering
  })();
})();
