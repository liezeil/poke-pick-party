// MutationObserver, debounce/idle flush, pre-hide state machine, no-flash hold for new nodes.
// Fail-safe: anything uncertain stays hidden (pending state / data-gm-pending / failed-state CSS).
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  const C = GM.C;

  // TODO(orchestrator): move to consts.js
  const ATTR_PENDING = 'data-gm-pending'; // per-element no-flash hold; prehide.css hides it
  // Sanitize-relevant attributes we watch. data-* cannot be wildcarded in attributeFilter,
  // so the common visible ones are listed. TODO(orchestrator): move to consts.js
  const OBSERVED_ATTRS = Object.freeze([
    'aria-label', 'aria-valuetext', 'aria-description', 'title', 'alt', 'placeholder', 'value', 'label',
    'data-price', 'data-label', 'data-tooltip', 'data-original-title', 'data-content', 'data-title',
    'data-bs-original-title', 'data-tippy-content',
  ]);
  // Attributes rendered on screen (not just tooltip/AT): the element is held hidden until sanitized.
  // TODO(orchestrator): move to consts.js
  const VISIBLE_ATTRS = Object.freeze(['value', 'placeholder', 'label']);
  // Events dispatched by src/main-world.js (MAIN world). They carry no data, only the target element.
  // Must match main-world.js. TODO(orchestrator): move to consts.js
  const EVT_SHADOW = 'gm:shadow';
  const EVT_VALUE = 'gm:value';
  // Idle sweep (fallback for attachShadow without the MAIN hook, data-* changes, script-set input values).
  // Interval adapts to its own cost: clamp(cost * SWEEP_COST_FACTOR, MIN, MAX). TODO(orchestrator): move to consts.js
  const SWEEP_MIN_MS = 250;
  const SWEEP_MAX_MS = 5000;
  const SWEEP_COST_FACTOR = 40;
  // Ancestor text longer than this is too broad to be a split price's container. TODO(orchestrator): move to consts.js
  const CTX_TEXT_CAP = 4000;
  // Currency markers used only to decide a no-flash hold (over-including is harmless: holds last one flush).
  // TODO(orchestrator): move to consts.js
  const CUR_MARK_RX = /[$¢£€¥₩₹₽₺₪₫฿₱₦]|\b(?:USD|US|CAD|CDN|AUD|NZD|EUR|GBP|JPY|CHF|MXN|INR)\b/i;
  // Specificity booster (+4 IDs) so a site's `#id .price{visibility:visible!important}` cannot beat holds.
  // TODO(orchestrator): move to consts.js
  const SPEC = ':not(#gm-n0):not(#gm-n1):not(#gm-n2):not(#gm-n3)';
  const ATTR_OWN_STYLE = 'data-gm-style'; // marks the <style> we inject into shadow roots (fallback path)

  const ELEMENT = 1;
  const TEXT = 3;
  const DOCUMENT = 9;
  const FRAGMENT = 11;

  // ---------------- state machine ----------------
  let state = null;
  let safetyTimer = null;
  let rootWaiter = null; // MO waiting for documentElement when markPending ran before it existed
  let stateGuard = null; // restores data-gm-state if the page strips/overwrites it

  function installStateGuard(de) {
    if (stateGuard || typeof MutationObserver !== 'function') return;
    try {
      stateGuard = new MutationObserver(() => {
        const cur = document.documentElement;
        if (cur && state != null && cur.getAttribute(C.ATTR_STATE) !== state) cur.setAttribute(C.ATTR_STATE, state);
      });
      stateGuard.observe(de, { attributes: true, attributeFilter: [C.ATTR_STATE] });
    } catch (_) { stateGuard = null; }
  }

  function writeState() {
    const de = document.documentElement;
    if (!de || state == null) return;
    if (de.getAttribute(C.ATTR_STATE) !== state) de.setAttribute(C.ATTR_STATE, state);
    installStateGuard(de);
  }

  function setState(v) {
    state = v;
    if (document.documentElement) { writeState(); return; }
    if (rootWaiter || typeof MutationObserver !== 'function') return;
    try {
      rootWaiter = new MutationObserver(() => {
        if (!document.documentElement) return;
        rootWaiter.disconnect();
        rootWaiter = null;
        writeState();
      });
      rootWaiter.observe(document, { childList: true });
    } catch (_) { rootWaiter = null; }
  }

  function clearSafety() {
    if (safetyTimer != null) clearTimeout(safetyTimer);
    safetyTimer = null;
  }

  function markPending() {
    clearSafety();
    setState(C.STATE_PENDING);
    // Slow load / hung settings: pending -> failed (candidates stay hidden), never -> ready.
    safetyTimer = setTimeout(() => {
      safetyTimer = null;
      if (state === C.STATE_PENDING) setState(C.STATE_FAILED);
    }, C.PREHIDE_MAX_MS);
  }
  function markReady() { clearSafety(); setState(C.STATE_READY); }
  function markOff() { clearSafety(); setState(C.STATE_OFF); }
  function markFailed() {
    if (flushing) flushFailed = true;
    clearSafety();
    setState(C.STATE_FAILED);
  }
  function getState() { return state; }

  // ---------------- helpers ----------------
  const SKIP = new Set(C.SKIP_TAGS);
  const tagOf = (el) => String(el.tagName || '').toUpperCase();
  const DONE_SEL = '[' + C.ATTR_DONE + ']';
  const OWN_SEL = '.' + C.CLS_PILL + ',.' + C.CLS_MASK + ',[' + C.ATTR_PILL + ']';

  function looksLikePrice(s) {
    if (!s) return false;
    try {
      return !!GM.detect.looksLikePrice(String(s));
    } catch (_) {
      return /\d/.test(String(s)); // detector broken: over-include anything with digits
    }
  }

  // Our own pills/masks (or anything inside them): their mutations must not loop back.
  function isOwnEl(el) {
    if (!el || el.nodeType !== ELEMENT) return false;
    try { return !!el.closest(OWN_SEL); } catch (_) { return false; }
  }
  function isOwn(node) {
    if (!node) return false;
    return node.nodeType === ELEMENT ? isOwnEl(node) : isOwnEl(node.parentElement);
  }

  // ---------------- queue / hold ----------------
  let mo = null;
  let onNodesCb = null;
  const queue = new Set();
  let held = new Set(); // elements carrying ATTR_PENDING, released after the flush that covers them
  const stuck = new Set(); // held elements whose processing failed; released only by stop()
  const observedRoots = new Set(); // open shadow roots we observe (cleared by stop())
  let debounceTimer = null;
  let idleHandle = null;
  let idleIsRic = false;

  const OBS_OPTS = Object.freeze({
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: OBSERVED_ATTRS.slice(),
  });

  const HOLD_CSS = '[' + ATTR_PENDING + ']' + SPEC + '{visibility:hidden!important;opacity:0!important}';
  const inlinePrev = new WeakMap(); // el -> previous inline visibility/opacity (restored on release)

  function setInlineHold(el) {
    const st = el.style;
    if (!st || typeof st.setProperty !== 'function') return;
    if (!inlinePrev.has(el)) {
      inlinePrev.set(el, {
        v: st.getPropertyValue('visibility'), vp: st.getPropertyPriority('visibility'),
        o: st.getPropertyValue('opacity'), op: st.getPropertyPriority('opacity'),
      });
    }
    st.setProperty('visibility', 'hidden', 'important');
    st.setProperty('opacity', '0', 'important');
  }
  function clearInlineHold(el) {
    const prev = inlinePrev.get(el);
    if (!prev) return;
    inlinePrev.delete(el);
    const st = el.style;
    if (!st) return;
    // Only undo what is still ours (the page may have restyled the element meanwhile).
    if (st.getPropertyValue('visibility') === 'hidden' && st.getPropertyPriority('visibility') === 'important') {
      if (prev.v) st.setProperty('visibility', prev.v, prev.vp); else st.removeProperty('visibility');
    }
    if (st.getPropertyValue('opacity') === '0' && st.getPropertyPriority('opacity') === 'important') {
      if (prev.o) st.setProperty('opacity', prev.o, prev.op); else st.removeProperty('opacity');
    }
    if (el.getAttribute('style') === '') el.removeAttribute('style');
  }

  function holdOne(el) {
    if (!el || el.nodeType !== ELEMENT || SKIP.has(tagOf(el)) || isOwnEl(el)) return;
    try {
      el.setAttribute(ATTR_PENDING, '');
      held.add(el);
      setInlineHold(el);
    } catch (_) { /* ignore */ }
  }
  // Elements inside a shadow tree: the hold rule is injected into each observed root, and the immediate host
  // (light DOM of the enclosing tree) is held too, so the hold works even where injection failed.
  function hold(el) {
    holdOne(el);
    try {
      const root = el && el.getRootNode ? el.getRootNode() : null;
      if (root && root.nodeType === FRAGMENT && root.host) holdOne(root.host);
    } catch (_) { /* ignore */ }
  }
  function holdHostOf(sr) {
    if (sr && sr.host) hold(sr.host);
  }
  // Price shown through an attribute (input value, placeholder, option label): textContent misses it.
  const VISIBLE_SEL = VISIBLE_ATTRS.map((a) => '[' + a + ']').join(',');
  function holdVisibleAttrs(n) {
    try {
      const els = n.matches(VISIBLE_SEL) ? [n] : [];
      if (n.firstElementChild) els.push(...n.querySelectorAll(VISIBLE_SEL));
      for (const el of els) {
        if (VISIBLE_ATTRS.some((a) => looksLikePrice(el.getAttribute(a)))) hold(el);
      }
    } catch (_) { /* ignore */ }
  }
  function release(el) {
    try { el.removeAttribute(ATTR_PENDING); } catch (_) { /* ignore */ }
    try { clearInlineHold(el); } catch (_) { /* ignore */ }
  }

  // Split prices: digits arriving in a node whose own text has no currency ("68" next to a "$" span).
  // Context = the node or an ancestor up to MAX_SPLIT_DEPTH (crossing into shadow hosts) whose text has a
  // currency marker or that contains one of our pills/masks (a lone "$" already masked to "•••").
  const HAS_DIGIT = /\d/;
  let ctxMemo = null; // Map(element -> bool), valid for one handleRecords batch
  function inCurrencyContext(el) {
    let a = el;
    const seen = [];
    let found = false;
    for (let i = 0; a && i <= C.MAX_SPLIT_DEPTH; i++) {
      if (ctxMemo && ctxMemo.has(a)) { found = ctxMemo.get(a); break; }
      seen.push(a);
      let t = '';
      try { t = a.textContent || ''; } catch (_) { t = ''; }
      if (t.length > CTX_TEXT_CAP) break;
      if (CUR_MARK_RX.test(t)) { found = true; break; }
      try { if (a.querySelector && a.querySelector(OWN_SEL)) { found = true; break; } } catch (_) { /* ignore */ }
      if (a.parentElement) a = a.parentElement;
      else {
        const pn = a.parentNode;
        a = pn && pn.nodeType === FRAGMENT && pn.host ? pn.host : null;
      }
    }
    if (ctxMemo) for (const x of seen) ctxMemo.set(x, found);
    return found;
  }
  // Text that should be held: price-like by itself, or digits inside a currency context.
  function needsHold(text, ctxEl) {
    if (!text || !HAS_DIGIT.test(text)) return false;
    if (looksLikePrice(text)) return true;
    return !!ctxEl && inCurrencyContext(ctxEl);
  }
  // Digits inside a SHORT price-ish element (PRICEISH_SEL): the currency may be drawn by an icon/SVG/img, so
  // there is no currency text to see (N08: <span class="product-price"><svg/>68</span>). mask.js masks any
  // bare number there; hold it until then. Bounded: short text only, at most PRICEISH_PEEK_MAX descendants.
  const PRICEISH_SEL = C.PRICEISH_SEL;
  const PRICEISH_SHORT = C.PRICEISH_SHORT_TEXT || 40;
  const PRICEISH_PEEK_MAX = 20; // TODO(orchestrator): move to consts.js
  const PRICEISH_PEEK_TEXT = 2000; // added subtrees with more text are not peeked into
  function shortPriceishWithDigits(el) {
    let t = '';
    try { t = el.textContent || ''; } catch (_) { return false; }
    return t.length <= PRICEISH_SHORT && HAS_DIGIT.test(t);
  }
  // el: the added element (or the parent of added/changed text); text: the added text.
  function priceishNeedsHold(el, text, peekDown) {
    if (!PRICEISH_SEL || !text || !HAS_DIGIT.test(text) || !el || el.nodeType !== ELEMENT) return false;
    try {
      const up = el.closest(PRICEISH_SEL);
      if (up && !isOwnEl(up) && shortPriceishWithDigits(up)) return true;
      if (peekDown && el.firstElementChild && text.length <= PRICEISH_PEEK_TEXT) {
        const list = el.querySelectorAll(PRICEISH_SEL);
        for (let i = 0; i < list.length && i < PRICEISH_PEEK_MAX; i++) {
          if (!isOwnEl(list[i]) && shortPriceishWithDigits(list[i])) return true;
        }
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  // Price text inside the open shadow roots of `n` or its descendants (bounded walk).
  const SHADOW_PEEK_MAX = 300;
  function shadowNeedsHold(n) {
    try {
      if (n.shadowRoot && looksLikePrice(n.shadowRoot.textContent)) return true;
      if (!n.firstElementChild) return false;
      const tw = document.createTreeWalker(n, 1);
      let el = tw.nextNode();
      for (let i = 0; el && i < SHADOW_PEEK_MAX; i++, el = tw.nextNode()) {
        if (el.shadowRoot && looksLikePrice(el.shadowRoot.textContent)) return true;
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  // Readonly / disabled text-like fields: their .value is page-set display text (sanitized by attrs.js).
  const RO_FIELD_SEL = 'input[readonly],input:disabled,textarea[readonly],textarea:disabled';
  function isRoField(el) {
    if (!el || el.nodeType !== ELEMENT) return false;
    const tag = tagOf(el);
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
    try { return !!(el.readOnly || el.matches(':disabled')); } catch (_) { return !!el.readOnly; }
  }

  // A change inside an element mask.js already marked done (its price text changed): drop the done
  // flag on the nearest done ancestor so it is re-processed, and queue that ancestor.
  function enqueueChangedIn(el) {
    if (!el) return;
    let target = el;
    try {
      const done = el.closest(DONE_SEL);
      if (done) {
        done.removeAttribute(C.ATTR_DONE);
        target = done;
      }
    } catch (_) { /* ignore */ }
    queue.add(target);
  }

  function handleRecords(records) {
    ctxMemo = new Map();
    try { handleRecordsInner(records); } finally { ctxMemo = null; }
  }

  function handleRecordsInner(records) {
    for (const r of records) {
      try {
        if (r.type === 'childList') {
          if (r.target && r.target.nodeType === FRAGMENT && observedRoots.has(r.target)) ensureShadowStyle(r.target);
          if (isOwn(r.target)) continue;
          for (const n of r.addedNodes) {
            if (n.nodeType === ELEMENT) {
              if (isOwnEl(n) || (SKIP.has(tagOf(n)) && tagOf(n) !== 'SVG')) continue; // SVG is queued: mask.js masks price text inside SVG roots
              const txt = n.textContent;
              const priceish = looksLikePrice(txt);
              // Moved, already-processed subtree with no price-like text left: unchanged, skip.
              if (n.hasAttribute(C.ATTR_DONE) && !priceish) continue;
              if (priceish || shadowNeedsHold(n) || needsHold(txt, n.parentElement || hostOf(n.parentNode) || n) || priceishNeedsHold(n, txt, true)) hold(n);
              else holdVisibleAttrs(n);
              const p = n.parentElement;
              if (p && p.closest(DONE_SEL)) enqueueChangedIn(p);
              else {
                if (n.hasAttribute(C.ATTR_DONE)) n.removeAttribute(C.ATTR_DONE);
                queue.add(n);
              }
            } else if (n.nodeType === TEXT) {
              const p = n.parentElement;
              if (!p) {
                if (r.target && r.target.nodeType === FRAGMENT) { // text directly in a shadow root: hold its host
                  if (needsHold(n.data, r.target.host)) holdHostOf(r.target);
                  queue.add(r.target);
                }
                continue;
              }
              if (SKIP.has(tagOf(p))) continue;
              if (needsHold(n.data, p) || priceishNeedsHold(p, n.data, false)) hold(p);
              enqueueChangedIn(p);
            }
          }
        } else if (r.type === 'characterData') {
          const p = r.target.parentElement;
          if (!p) {
            const pn = r.target.parentNode;
            if (pn && pn.nodeType === FRAGMENT) {
              if (needsHold(r.target.data, pn.host)) holdHostOf(pn);
              queue.add(pn);
            }
            continue;
          }
          if (isOwnEl(p) || SKIP.has(tagOf(p))) continue;
          if (needsHold(r.target.data, p) || priceishNeedsHold(p, r.target.data, false)) hold(p);
          enqueueChangedIn(p); // MUST re-process even if done: the price text changed
        } else if (r.type === 'attributes') {
          const el = r.target;
          if (isOwnEl(el)) continue;
          const v = el.getAttribute(r.attributeName);
          if (!looksLikePrice(v)) continue; // removed / non-price value (incl. our own sanitized output)
          if (VISIBLE_ATTRS.includes(r.attributeName)) hold(el);
          queue.add(el);
        }
      } catch (_) {
        // Could not classify: queue the target so it is processed anyway (fail-safe).
        try {
          const t = r.target;
          if (t) queue.add(t.nodeType === ELEMENT || t.nodeType === FRAGMENT ? t : t.parentNode);
        } catch (__) { /* ignore */ }
      }
    }
  }
  const hostOf = (pn) => (pn && pn.nodeType === FRAGMENT && pn.host ? pn.host : null);

  function onMutations(records) {
    handleRecords(records);
    if (queue.size) schedule();
  }

  function schedule() {
    if (debounceTimer != null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(flush, C.DEBOUNCE_MS);
    // Max-wait guarantee so a continuous mutation stream (infinite scroll) still flushes.
    if (idleHandle == null) {
      if (typeof requestIdleCallback === 'function') {
        idleIsRic = true;
        idleHandle = requestIdleCallback(() => flush(), { timeout: C.IDLE_TIMEOUT_MS });
      } else {
        idleIsRic = false;
        idleHandle = setTimeout(flush, C.IDLE_TIMEOUT_MS);
      }
    }
  }

  function cancelTimers() {
    if (debounceTimer != null) clearTimeout(debounceTimer);
    debounceTimer = null;
    if (idleHandle != null) {
      if (idleIsRic) { if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idleHandle); }
      else clearTimeout(idleHandle);
    }
    idleHandle = null;
  }

  // Drop disconnected nodes and nodes whose ancestor (same tree; no shadow crossing) is queued.
  function collapse(nodes) {
    const set = new Set(nodes.filter((n) => n && n.isConnected));
    const out = [];
    for (const n of set) {
      let a = n.parentNode;
      let covered = false;
      while (a) {
        if (set.has(a)) { covered = true; break; }
        a = a.parentNode; // ends at Document or ShadowRoot (parentNode null)
      }
      if (!covered) out.push(n);
    }
    return out;
  }

  // ---------------- shadow roots ----------------
  // Document CSS (prehide.css) does not reach shadow trees: inject the hold rule into every observed root.
  // Constructable sheet via adoptedStyleSheets (invisible to the page's DOM) when available, else a <style>.
  let sharedSheet = null;
  const styled = new WeakMap(); // shadow root -> CSSStyleSheet | HTMLStyleElement
  function ensureShadowStyle(sr) {
    try {
      const cur = styled.get(sr);
      if (cur) {
        if (cur.nodeType === ELEMENT) { if (cur.parentNode === sr) return; }
        else if (Array.prototype.includes.call(sr.adoptedStyleSheets || [], cur)) return;
      }
      if (sharedSheet === null) {
        sharedSheet = false;
        try {
          if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in sr) {
            const sh = new CSSStyleSheet();
            sh.replaceSync(HOLD_CSS);
            sharedSheet = sh;
          }
        } catch (_) { sharedSheet = false; }
      }
      if (sharedSheet) {
        try {
          sr.adoptedStyleSheets = Array.from(sr.adoptedStyleSheets || []).concat([sharedSheet]);
          styled.set(sr, sharedSheet);
          return;
        } catch (_) { /* fall through to <style> */ }
      }
      const st = (sr.ownerDocument || document).createElement('style');
      st.setAttribute(ATTR_OWN_STYLE, '');
      st.textContent = HOLD_CSS;
      sr.appendChild(st);
      styled.set(sr, st);
    } catch (_) { /* host also held for elements inside (see hold) */ }
  }

  function observeRoot(root) {
    if (!mo || observedRoots.has(root)) return false;
    try {
      mo.observe(root, OBS_OPTS);
      observedRoots.add(root);
      ensureShadowStyle(root);
      return true;
    } catch (_) { return false; }
  }

  // Find open shadow roots under `root` (recursively), observe them, return the newly found ones.
  function discoverShadowRoots(root, out) {
    out = out || [];
    let walker;
    try {
      const startNode = root.nodeType === DOCUMENT ? root.documentElement : root;
      if (!startNode) return out;
      walker = document.createTreeWalker(startNode, 1 /* NodeFilter.SHOW_ELEMENT */);
    } catch (_) { return out; }
    let el = walker.currentNode;
    while (el) {
      const sr = el.nodeType === ELEMENT ? el.shadowRoot : null;
      if (sr && observeRoot(sr)) {
        out.push(sr);
        discoverShadowRoots(sr, out);
      }
      el = walker.nextNode();
    }
    return out;
  }

  // ---------------- events from the MAIN-world hook (and page events on readonly fields) ----------------
  const targetOf = (e) => {
    try { const p = e.composedPath && e.composedPath(); if (p && p.length) return p[0]; } catch (_) { /* ignore */ }
    return e.target;
  };
  function onShadowEvent(e) {
    if (!mo) return;
    try {
      const h = targetOf(e);
      const sr = h && h.nodeType === ELEMENT ? h.shadowRoot : null; // closed roots are null: out of reach
      if (!sr) return;
      if (observeRoot(sr)) {
        if (needsHold(sr.textContent, h)) hold(h);
        queue.add(sr);
        schedule();
      }
    } catch (_) { /* ignore */ }
  }
  // Script-set value (gm:value from main-world.js) or input/change on a readonly/disabled field. Fields the
  // user can type into are never touched (attrs.js only rewrites readonly/disabled values).
  function onValueEvent(e) {
    if (!mo) return;
    try {
      const el = targetOf(e);
      if (!isRoField(el) || isOwnEl(el)) return;
      if (!looksLikePrice(el.value)) return;
      hold(el);
      queue.add(el);
      schedule();
    } catch (_) { /* ignore */ }
  }
  const LISTENERS = [[EVT_SHADOW, onShadowEvent], [EVT_VALUE, onValueEvent], ['input', onValueEvent], ['change', onValueEvent]];
  let listening = false;
  function listen(on) {
    if (on === listening || typeof window === 'undefined' || !window.addEventListener) return;
    for (const [type, fn] of LISTENERS) {
      try { (on ? window.addEventListener : window.removeEventListener).call(window, type, fn, true); } catch (_) { /* ignore */ }
    }
    listening = on;
  }

  // ---------------- readonly/disabled field re-check ----------------
  // A property write (input.value = ...) fires no mutation. Re-checked on each flush and each sweep.
  function roFieldsNeedingWork() {
    const out = [];
    const scan = (root) => {
      let list;
      try { list = root.querySelectorAll(RO_FIELD_SEL); } catch (_) { return; }
      for (const el of list) {
        try { if (!isOwnEl(el) && looksLikePrice(el.value)) out.push(el); } catch (_) { /* ignore */ }
      }
    };
    scan(document);
    for (const sr of observedRoots) if (sr.isConnected) scan(sr);
    return out;
  }

  // ---------------- idle sweep ----------------
  // Fallback for what no mutation reports: shadow roots attached after insertion (when the MAIN-world hook
  // is missing), data-* attributes outside OBSERVED_ATTRS (CSS attr()), script-set readonly values.
  let sweepTimer = null;
  let sweepIdle = null;
  let sweepEvery = SWEEP_MIN_MS;
  const dataSeen = new WeakMap(); // el -> "name=value|..." already queued (avoid re-queue churn)
  const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  function dataNeedsWork(el) {
    const attrs = el.attributes;
    if (!attrs || !attrs.length) return false;
    let key = '';
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i];
      const n = a.name;
      if (n.length < 6 || n.charCodeAt(0) !== 100 /* d */ || !n.startsWith('data-') || n.startsWith('data-gm-')) continue;
      const v = a.value;
      if (!v || !HAS_DIGIT.test(v) || !looksLikePrice(v)) continue;
      key += n + '=' + v + '|';
    }
    if (!key || dataSeen.get(el) === key) return false;
    dataSeen.set(el, key);
    return true;
  }

  function sweepTree(root, found) {
    let walker;
    try {
      const startNode = root.nodeType === DOCUMENT ? root.documentElement : root;
      if (!startNode) return;
      walker = document.createTreeWalker(startNode, 1);
    } catch (_) { return; }
    let el = walker.currentNode;
    while (el) {
      if (el.nodeType === ELEMENT) {
        try {
          const sr = el.shadowRoot;
          if (sr) {
            if (observeRoot(sr)) found.push(sr);
            sweepTree(sr, found);
          }
          if (dataNeedsWork(el) && !isOwnEl(el)) found.push(el);
        } catch (_) { /* ignore */ }
      }
      el = walker.nextNode();
    }
  }

  function sweep() {
    sweepIdle = null;
    if (!mo) return;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (!hidden) {
      const t0 = now();
      try {
        const found = [];
        sweepTree(document, found);
        for (const el of roFieldsNeedingWork()) { hold(el); found.push(el); }
        if (found.length) {
          for (const n of found) queue.add(n);
          flush();
        }
      } catch (_) { /* ignore */ }
      const cost = now() - t0;
      sweepEvery = Math.min(SWEEP_MAX_MS, Math.max(SWEEP_MIN_MS, cost * SWEEP_COST_FACTOR));
    }
    scheduleSweep();
  }
  function scheduleSweep() {
    if (!mo || sweepTimer != null || sweepIdle != null) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = null;
      if (!mo) return;
      if (typeof requestIdleCallback === 'function') sweepIdle = requestIdleCallback(sweep, { timeout: SWEEP_MIN_MS });
      else sweep();
    }, sweepEvery);
  }
  function cancelSweep() {
    if (sweepTimer != null) clearTimeout(sweepTimer);
    sweepTimer = null;
    if (sweepIdle != null && typeof cancelIdleCallback === 'function') cancelIdleCallback(sweepIdle);
    sweepIdle = null;
  }

  // ---------------- flush ----------------
  let flushing = false;
  let flushFailed = false; // markFailed() was called while onNodes ran (content.js swallowed an error)

  // Keep an element (or a shadow root's host) hidden until stop(): processing it failed.
  function quarantine(n) {
    try {
      let el = n;
      if (n && n.nodeType === FRAGMENT) el = n.host;
      else if (n && n.nodeType === DOCUMENT) return; // whole document: content.js uses the failed state
      if (!el || el.nodeType !== ELEMENT || isOwnEl(el)) return;
      holdOne(el);
      held.delete(el);
      stuck.add(el);
    } catch (_) { /* ignore */ }
  }

  // Synchronously process everything queued. Also used by tests and at peek end.
  function flush() {
    cancelTimers();
    if (!onNodesCb) {
      queue.clear();
      return;
    }
    if (mo) {
      try { handleRecords(mo.takeRecords()); } catch (_) { /* ignore */ }
    }
    try { for (const el of roFieldsNeedingWork()) { hold(el); queue.add(el); } } catch (_) { /* ignore */ }
    let roots;
    if (queue.size > C.MAX_QUEUE) {
      roots = [document.body || document.documentElement];
      for (const sr of observedRoots) if (sr.isConnected) roots.push(sr);
    } else {
      roots = collapse([...queue]);
    }
    queue.clear();
    const releasing = held;
    held = new Set();
    if (!roots.length && !releasing.size) return;

    for (const r of roots.slice()) {
      for (const sr of discoverShadowRoots(r)) roots.push(sr);
    }

    let ok = true;
    let failedRoots = null;
    flushing = true;
    flushFailed = false;
    try {
      if (roots.length) failedRoots = onNodesCb(roots);
    } catch (_) {
      ok = false;
    } finally {
      flushing = false;
    }
    if (flushFailed) ok = false; // content.js swallowed an error and marked failed
    if (Array.isArray(failedRoots)) for (const r of failedRoots) quarantine(r);

    // Records caused by our own processing (pills, sanitized attrs) are consumed now: own nodes and
    // non-price values are ignored, so they cannot start a loop. Anything else is re-queued.
    if (mo) {
      try { handleRecords(mo.takeRecords()); } catch (_) { /* ignore */ }
    }

    for (const el of releasing) {
      if (held.has(el) || stuck.has(el)) continue; // re-held by a newer mutation / quarantined
      if (ok) release(el);
      else stuck.add(el); // fail-safe: price-bearing elements stay hidden
    }
    if (queue.size) schedule();
  }

  function start(onNodes) {
    if (typeof onNodes !== 'function' || typeof MutationObserver !== 'function') return;
    if (mo) stop();
    onNodesCb = onNodes;
    mo = new MutationObserver(onMutations);
    mo.observe(document, OBS_OPTS);
    listen(true);
    // Existing open shadow roots: observe + process synchronously so nothing flashes after markReady.
    // Each root is processed on its own so one failing root cannot leave the others unprocessed.
    try {
      const srs = discoverShadowRoots(document);
      for (const sr of srs) {
        try {
          const failed = onNodesCb([sr]);
          if (Array.isArray(failed)) failed.forEach(quarantine);
        } catch (_) { quarantine(sr); }
      }
    } catch (_) { /* ignore */ }
    try { mo.takeRecords(); } catch (_) { /* own processing only */ }
    sweepEvery = SWEEP_MIN_MS;
    scheduleSweep();
  }

  function stop() {
    cancelTimers();
    cancelSweep();
    listen(false);
    if (mo) mo.disconnect();
    mo = null;
    onNodesCb = null;
    queue.clear();
    observedRoots.clear();
    for (const el of held) release(el);
    for (const el of stuck) release(el);
    held.clear();
    stuck.clear();
  }

  GM.observer = {
    markPending, markReady, markOff, markFailed,
    start, stop, flush, quarantine,
    state: getState,
    isRunning: () => !!mo,
    ATTR_PENDING, OBSERVED_ATTRS, EVT_SHADOW, EVT_VALUE,
  };
})();
