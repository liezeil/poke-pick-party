// Entry point: wiring only. All other modules are called defensively (feature-checked).
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  const C = GM.C;
  const host = location.hostname;

  let active = false;
  let peeking = false;
  let peekTimer = null;
  let started = false;
  let booted = false;
  let siteCfg = null;

  const call = (ns, fn, ...args) => (GM[ns] && typeof GM[ns][fn] === 'function' ? GM[ns][fn](...args) : undefined);
  // Write the state directly when observer.js itself is missing (prehide.css still reacts to it).
  const ATTR_STATE = (C && C.ATTR_STATE) || 'data-gm-state';
  const ATTR_PENDING = 'data-gm-pending'; // TODO(orchestrator): move to consts.js (mirrors observer.ATTR_PENDING)
  function rawState(v) {
    try { if (document.documentElement) document.documentElement.setAttribute(ATTR_STATE, v); } catch (_) { /* ignore */ }
  }
  const fail = () => {
    try {
      if (GM.observer && typeof GM.observer.markFailed === 'function') GM.observer.markFailed();
      else rawState((C && C.STATE_FAILED) || 'failed');
    } catch (_) { rawState('failed'); }
  };
  // Settings storage that never answers must not leave the page unmasked: race a timeout, mask with defaults.
  const SETTINGS_TIMEOUT_MS = 1500; // TODO(orchestrator): move to consts.js

  // Every module the masking pipeline needs. If one failed to load, masking cannot be trusted: never "ready".
  const REQUIRED = [
    ['C', null], ['detect', 'looksLikePrice'], ['detect', 'scan'], ['tier', 'label'], ['mask', 'processSubtree'],
    ['attrs', 'sanitizeSubtree'], ['observer', 'start'], ['observer', 'markReady'], ['sites', 'configFor'],
    ['settings', 'load'],
  ];
  function missingModules() {
    const out = [];
    for (const [ns, fn] of REQUIRED) {
      const m = GM[ns];
      if (!m || (fn && typeof m[fn] !== 'function')) out.push(fn ? ns + '.' + fn : ns);
    }
    if (typeof GM.tierForPrice !== 'function') out.push('tierForPrice');
    return out;
  }

  // Degraded = masking ran but something is wrong (settings unknown, a step threw, mask fatal). The state is
  // "failed" (price-ish classes hidden on top of masking) instead of "ready".
  const degraded = new Set();
  let hardFail = false; // masking pipeline unusable: fallback hides price-bearing elements instead

  // Fallback when masking is unusable or a root failed: hide (quarantine) every element whose text looks like
  // a price or has digits next to a currency marker. Layout is kept; nothing is rewritten.
  const CUR_RX = /[$¢£€¥₩₹₽₺₪₫฿₱₦]|\b(?:USD|US|CAD|CDN|AUD|NZD|EUR|GBP|JPY|CHF|MXN|INR)\b/i; // TODO(orchestrator): move to consts.js
  function priceish(text, el) {
    if (!/\d/.test(text)) return false;
    try { if (GM.detect && GM.detect.looksLikePrice(text)) return true; } catch (_) { return true; }
    if (CUR_RX.test(text)) return true;
    const p = el && el.parentElement;
    try { return !!(p && CUR_RX.test(p.textContent || '')); } catch (_) { return true; }
  }
  function quarantineEl(el) {
    if (!el || el.nodeType !== 1) return;
    if (GM.observer && typeof GM.observer.quarantine === 'function') { GM.observer.quarantine(el); return; }
    try {
      el.setAttribute(ATTR_PENDING, '');
      el.style.setProperty('visibility', 'hidden', 'important');
    } catch (_) { /* ignore */ }
  }
  function quarantinePrices(root) {
    try {
      let r = root;
      if (r.nodeType === 9) r = r.body || r.documentElement;
      if (!r) return;
      if (r.nodeType === 11 && r.host) quarantineEl(r.host); // shadow root: hide the whole widget
      const doc = r.ownerDocument || document;
      const tw = doc.createTreeWalker(r, 4 /* SHOW_TEXT */);
      let n;
      while ((n = tw.nextNode())) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(p.tagName)) continue;
        if (priceish(n.data, p)) quarantineEl(p);
      }
      // readonly/disabled field values and visible attributes
      const els = r.querySelectorAll ? r.querySelectorAll('input,textarea,[placeholder],[label]') : [];
      for (const el of els) {
        const v = (el.value || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('label') || '');
        if (priceish(v, null)) quarantineEl(el);
      }
    } catch (_) { /* ignore */ }
  }
  function isLargeRoot(r) {
    return !r || r.nodeType === 9 || r === document.body || r === document.documentElement;
  }

  let lastFatal = false;
  function maskFatalNow() {
    try {
      const st = GM.mask && GM.mask.stats && GM.mask.stats();
      return !!(st && st.fatal);
    } catch (_) { return false; }
  }
  function finishState() {
    if (hardFail || degraded.size) fail();
    else call('observer', 'markReady');
  }

  function report() {
    try {
      chrome.runtime.sendMessage({ type: C.MSG.REPORT, active, peeking }, () => void chrome.runtime.lastError);
    } catch (_) { /* extension context may be gone; nothing to do */ }
  }

  // ---- SITES wiring (added by SITES builder) ----
  // Blur/hide targets come from GM.sites.styleTargets (hard selectors + control-gated soft selectors +
  // facet groups whose heading says "Price"). Scoped to `root` so observer batches (added nodes) are
  // covered, not only the first full pass. Turning off removes every class we added.
  let dimOn = true; // settings.dimOverBudget, default ON
  function applySiteStyles(cfg, on, root) {
    if (!on) {
      for (const cls of [C.CLS_BLUR, C.CLS_HIDE]) {
        try { document.querySelectorAll('.' + cls).forEach((el) => el.classList.remove(cls)); } catch (_) { /* ignore */ }
      }
      return;
    }
    let t = null;
    try { t = GM.sites && GM.sites.styleTargets ? GM.sites.styleTargets(root || document, cfg) : null; } catch (_) { t = null; }
    if (!t) return;
    t.blur.forEach((el) => el.classList.add(C.CLS_BLUR));
    t.hide.forEach((el) => el.classList.add(C.CLS_HIDE));
  }

  // Tier 8 dimming over the whole document (cards may change because a price inside them changed).
  // Only the outermost dimmed element is kept, so nested card selectors never double-dim.
  function applyDim(enabled) {
    if (!siteCfg) return;
    call('mask', 'dimCards', document, siteCfg, enabled);
    if (!enabled) return;
    try { document.querySelectorAll('.' + C.CLS_DIM + ' .' + C.CLS_DIM).forEach((el) => el.classList.remove(C.CLS_DIM)); } catch (_) { /* ignore */ }
  }

  function fullPass(root) {
    const r = root || document;
    call('sites', 'prepare', r, siteCfg); // tags summary rows / soft masks; must precede processSubtree
    call('mask', 'processSubtree', r, siteCfg);
    call('attrs', 'sanitizeSubtree', r.nodeType === 9 ? r.documentElement || r : r);
    applySiteStyles(siteCfg, true, r);
  }

  // Returns the roots whose processing failed; observer.js keeps those hidden (quarantine).
  function onNodes(roots) {
    if (!active || peeking) return undefined;
    if (hardFail) {
      for (const n of roots) quarantinePrices(n);
      return undefined;
    }
    const failed = [];
    for (const n of roots) {
      try { fullPass(n); } catch (e) { failed.push(n); }
    }
    try { applyDim(dimOn); } catch (_) { /* cosmetic */ }
    if (maskFatalNow() && !lastFatal) {
      lastFatal = true;
      degraded.add('mask-fatal');
      for (const n of roots) if (!failed.includes(n)) failed.push(n);
    }
    if (failed.length) {
      degraded.add('root-failed');
      fail();
      for (const n of failed) if (isLargeRoot(n)) quarantinePrices(n);
      return failed.filter((n) => !isLargeRoot(n));
    }
    return undefined;
  }

  // Each step is isolated: one throwing step degrades to "failed" but the observer still starts, so content
  // added later is still masked.
  function startMasking() {
    const missing = missingModules();
    if (missing.length) {
      hardFail = true;
      fail();
      quarantinePrices(document);
      try { call('attrs', 'sanitizeSubtree', document.documentElement); } catch (_) { /* ignore */ }
      try { call('observer', 'start', onNodes); } catch (_) { /* ignore */ }
      started = true;
      return;
    }
    if (started) {
      // re-enable after being off
      try { call('mask', 'remaskAll'); } catch (_) { degraded.add('remask'); }
      try { call('attrs', 'remaskAll'); } catch (_) { degraded.add('remask'); }
    }
    try {
      siteCfg = (GM.sites && GM.sites.configFor(host)) || {};
    } catch (e) {
      siteCfg = {};
      degraded.add('site-config');
    }
    try { fullPass(document); } catch (e) {
      degraded.add('first-pass');
      quarantinePrices(document);
    }
    try { applyDim(dimOn); } catch (_) { /* cosmetic */ }
    try { call('attrs', 'sanitizeTitle'); } catch (_) { degraded.add('title'); }
    if (maskFatalNow()) { lastFatal = true; degraded.add('mask-fatal'); }
    try { call('observer', 'start', onNodes); } catch (e) { degraded.add('observer'); quarantinePrices(document); }
    started = true;
    finishState();
  }

  function stopMasking() {
    endPeek(true);
    call('observer', 'stop');
    call('mask', 'revealAll');
    call('attrs', 'revealAll');
    if (siteCfg) applySiteStyles(siteCfg, false);
    applyDim(false);
    call('observer', 'markOff');
  }

  function apply(s) {
    try {
      if (s && s.timedOut) degraded.add('settings-timeout');
      else degraded.delete('settings-timeout');
      let next = true; // settings.js broken: defaults are ON
      try { next = GM.settings.isActiveFor(host, s); } catch (_) { next = true; }
      const nextDim = !s || s.dimOverBudget !== false;
      if (booted && next === active) {
        // dimOverBudget toggled live (SITES wiring)
        if (nextDim !== dimOn) { dimOn = nextDim; if (active) applyDim(dimOn); }
        if (active && !peeking) finishState(); // e.g. real settings arrived after a storage timeout
        return;
      }
      dimOn = nextDim;
      booted = true;
      active = next;
      if (active) startMasking(); else stopMasking();
    } catch (e) {
      fail();
      // Never leave the page without an observer when masking should be on.
      try { if (active && !(GM.observer && GM.observer.isRunning && GM.observer.isRunning())) call('observer', 'start', onNodes); } catch (_) { /* ignore */ }
    }
    report();
  }

  // ---- peek ----
  function beginPeek() {
    if (!active) return;
    peeking = true;
    call('observer', 'stop');
    call('mask', 'revealAll');
    call('attrs', 'revealAll');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => endPeek(false), C.PEEK_MS);
    report();
  }

  function endPeek(silent) {
    clearTimeout(peekTimer);
    peekTimer = null;
    if (!peeking) return;
    peeking = false;
    try {
      if (active && !silent) {
        call('mask', 'remaskAll');
        call('attrs', 'remaskAll');
        try { fullPass(document); } catch (e) { degraded.add('first-pass'); quarantinePrices(document); } // arrived while revealed
        try { applyDim(dimOn); } catch (_) { /* cosmetic */ }
        call('observer', 'start', onNodes);
        finishState();
      }
    } catch (e) {
      fail();
      try { if (active) call('observer', 'start', onNodes); } catch (_) { /* ignore */ }
    }
    if (!silent) report();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') endPeek(false);
  });

  try {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === C.MSG.PEEK) {
        beginPeek();
        reply({ ok: true });
      } else if (msg.type === C.MSG.STATUS) {
        const st = (GM.mask && GM.mask.stats && GM.mask.stats()) || {};
        reply({ active, peeking, host, pills: st.pills || 0, masks: st.masks || 0 });
      }
    });
  } catch (_) { /* no runtime: ignore */ }

  // ---- boot: pending must be set synchronously, before any await ----
  try {
    if (GM.observer && typeof GM.observer.markPending === 'function') GM.observer.markPending();
    else rawState('pending');
  } catch (e) { rawState('pending'); }
  try {
    const p = GM.settings.load({ timeoutMs: SETTINGS_TIMEOUT_MS });
    p.then((s) => {
      apply(s);
      // Storage answered late: apply the real settings (may turn masking off, or clear the degraded state).
      if (s && s.timedOut && s.late && typeof s.late.then === 'function') s.late.then(apply, () => {});
    }, () => { apply(null); fail(); });
    GM.settings.onChange(apply);
  } catch (e) {
    // settings.js missing/broken: mask with defaults (ON); the missing-module check marks the page failed.
    try { apply(null); } catch (_) { /* ignore */ }
    fail();
  }
})();
