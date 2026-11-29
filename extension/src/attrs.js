// Attribute + document.title sanitizing. Originals live in JS memory only (WeakMap + WeakRefs).
// Fail-safe: if detection/tiering throws or returns anything odd, the whole value becomes MASK_TEXT.
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  const C = GM.C;

  // Always-checked attributes. TODO(orchestrator): move to consts.js
  const NAMED_ATTRS = Object.freeze([
    'aria-label', 'aria-valuetext', 'aria-description', 'aria-placeholder', 'title', 'alt', 'placeholder', 'label',
  ]);
  // <input type=...> whose value attribute is the visible label. TODO(orchestrator): move to consts.js
  const VALUE_INPUT_TYPES = Object.freeze(['submit', 'button', 'reset']);
  // Text-like <input type=...> whose value is display text when the field is readonly/disabled.
  // TODO(orchestrator): move to consts.js
  const TEXT_INPUT_TYPES = Object.freeze(['', 'text', 'search', 'tel', 'url', 'email', 'number']);
  const OWN_DATA_PREFIX = 'data-gm-';
  const ELEMENT = 1;
  const DOCUMENT = 9;

  // el -> Map(attrName -> {orig, masked}); values are dropped with the element.
  let store = new WeakMap();
  // WeakRefs so revealAll can iterate without keeping removed elements alive.
  let refs = new Set();
  const HasWeakRef = typeof WeakRef === 'function';
  let revealed = false;
  // Readonly/disabled field .value (property; may differ from the attribute): el -> {orig, masked}.
  let valueStore = new WeakMap();
  let valueRefs = new Set();

  // ---------- value sanitizing ----------
  function looksLikePrice(s) {
    try {
      return !!GM.detect.looksLikePrice(s);
    } catch (_) {
      return /\d/.test(s); // detector broken: over-include
    }
  }

  function replacementFor(m) {
    let out = null;
    if (m.kind === 'price') out = GM.tier.label(m.amount);
    else if (m.kind === 'range') out = GM.tier.rangeLabel(m.low, m.high);
    return typeof out === 'string' && out ? out : C.MASK_TEXT;
  }

  // Returns the sanitized string, or the same string if nothing price-like was found.
  function sanitizeValue(v) {
    const s = String(v);
    if (!looksLikePrice(s)) return s;
    try {
      const matches = GM.detect.scan(s);
      if (!Array.isArray(matches)) return C.MASK_TEXT;
      let out = '';
      let pos = 0;
      for (const m of matches) {
        const ok = m && Number.isInteger(m.start) && Number.isInteger(m.end) && m.start >= pos && m.end > m.start && m.end <= s.length;
        if (!ok) return C.MASK_TEXT;
        out += s.slice(pos, m.start) + replacementFor(m);
        pos = m.end;
      }
      return out + s.slice(pos);
    } catch (_) {
      return C.MASK_TEXT;
    }
  }

  // ---------- element attributes ----------
  // A readonly or disabled text field shows page-set text (a cart total, a price box). Fields the user can
  // type into are never touched.
  function isRoTextField(el) {
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT') {
      const t = String(el.getAttribute('type') || '').toLowerCase();
      if (!TEXT_INPUT_TYPES.includes(t)) return false;
    } else if (tag !== 'TEXTAREA') return false;
    if (el.readOnly || el.hasAttribute('readonly') || el.hasAttribute('disabled')) return true;
    try { return el.matches(':disabled'); } catch (_) { return false; }
  }

  function candidateAttrs(el) {
    const names = [];
    const tag = String(el.tagName || '').toUpperCase();
    const roField = tag === 'INPUT' && isRoTextField(el);
    for (const a of Array.from(el.attributes || [])) {
      const n = a.name.toLowerCase();
      if (NAMED_ATTRS.includes(n)) names.push(a.name);
      else if (n.startsWith('data-') && !n.startsWith(OWN_DATA_PREFIX)) names.push(a.name);
      else if (n === 'value') {
        if (tag === 'BUTTON') names.push(a.name);
        else if (tag === 'INPUT' && VALUE_INPUT_TYPES.includes(String(el.getAttribute('type') || '').toLowerCase())) names.push(a.name);
        else if (roField) names.push(a.name);
      }
    }
    return names;
  }

  function track(el) {
    if (store.has(el)) return store.get(el);
    const m = new Map();
    store.set(el, m);
    refs.add(HasWeakRef ? new WeakRef(el) : el);
    return m;
  }

  function sanitizeElement(el) {
    for (const name of candidateAttrs(el)) {
      let v;
      try { v = el.getAttribute(name); } catch (_) { continue; }
      if (v == null || v === '') continue;
      const rec = store.get(el);
      const prev = rec && rec.get(name);
      if (prev && v === prev.masked) continue; // our own output: idempotent
      let masked;
      try { masked = sanitizeValue(v); } catch (_) { masked = C.MASK_TEXT; }
      if (masked === v) continue;
      try {
        el.setAttribute(name, masked);
        track(el).set(name, { orig: v, masked });
      } catch (_) {
        try { el.removeAttribute(name); } catch (__) { /* nothing more we can do */ }
      }
    }
    // Live value of value-labelled inputs (property may differ from attribute).
    try {
      const tag = String(el.tagName || '').toUpperCase();
      if (tag === 'INPUT' && VALUE_INPUT_TYPES.includes(String(el.type || '').toLowerCase())) {
        const pv = el.value;
        if (pv && looksLikePrice(pv)) el.value = sanitizeValue(pv);
      } else if ((tag === 'INPUT' || tag === 'TEXTAREA') && isRoTextField(el)) {
        sanitizeFieldValue(el);
      }
    } catch (_) { /* ignore */ }
  }

  // .value of a readonly/disabled field (set by script or by the value attribute / textarea text).
  function sanitizeFieldValue(el) {
    const pv = el.value;
    if (!pv) return;
    const prev = valueStore.get(el);
    if (prev && pv === prev.masked) return;
    if (!looksLikePrice(pv)) return;
    let masked;
    try { masked = sanitizeValue(pv); } catch (_) { masked = C.MASK_TEXT; }
    if (masked === pv) return;
    el.value = masked;
    if (el.value !== masked) el.value = ''; // e.g. type=number rejects the label: show nothing
    if (!valueStore.has(el)) valueRefs.add(HasWeakRef ? new WeakRef(el) : el);
    valueStore.set(el, { orig: pv, masked: el.value });
    hookForms();
  }

  // Readonly fields ARE submitted: put the original values back into the form data set so the site's
  // checkout keeps working. 'formdata' fires for form submission, form.submit() and new FormData(form).
  let formsHooked = false;
  function hookForms() {
    if (formsHooked || typeof document === 'undefined' || !document.addEventListener) return;
    formsHooked = true;
    try { document.addEventListener('formdata', onFormData, true); } catch (_) { /* ignore */ }
  }
  const nl = (v) => String(v).replace(/\r\n?/g, '\n');
  function onFormData(e) {
    try {
      const form = e.target;
      const fd = e.formData;
      if (!form || !fd || !form.elements) return;
      for (const el of Array.from(form.elements)) {
        const rec = valueStore.get(el);
        const arec = store.get(el);
        const vrec = arec && arec.get('value');
        // readonly/disabled textareas rewritten by mask.js (it masks them before attrs.js sees the original)
        let mrec = null;
        try { mrec = GM.mask && GM.mask.originalValue ? GM.mask.originalValue(el) : null; } catch (_) { mrec = null; }
        const name = el.name;
        if (!name || (!rec && !vrec && !mrec)) continue;
        const pairs = [];
        if (rec) pairs.push([rec.masked, rec.orig]);
        if (vrec) pairs.push([vrec.masked, vrec.orig]);
        if (mrec) pairs.push([mrec.masked, mrec.orig]);
        const all = fd.getAll(name);
        let changed = false;
        for (let i = 0; i < all.length; i++) {
          if (typeof all[i] !== 'string') continue; // File entries
          // textarea newlines may be normalized to CRLF in the entry list
          const got = nl(all[i]);
          for (const [m, o] of pairs) if (got === nl(m)) { all[i] = o; changed = true; break; }
        }
        if (!changed) continue;
        fd.delete(name);
        for (const v of all) fd.append(name, v);
      }
    } catch (_) { /* ignore */ }
  }

  function sanitizeSubtree(root) {
    if (!root) return;
    if (root.nodeType === DOCUMENT) root = root.documentElement;
    if (!root) return;
    if (root.nodeType === ELEMENT) {
      try { sanitizeElement(root); } catch (_) { /* per-element fail handled inside */ }
    }
    let all;
    try { all = root.querySelectorAll('*'); } catch (_) { return; }
    for (const el of all) {
      try { sanitizeElement(el); } catch (_) { /* keep going */ }
    }
  }

  // ---------- document.title ----------
  let titleOrig = null;
  let titleMasked = null;
  let titleObs = null;

  function sanitizeTitleNow() {
    const t = document.title;
    if (t === titleMasked) return;
    const m = sanitizeValue(t);
    if (m === t) {
      titleOrig = null;
      titleMasked = null;
      return;
    }
    titleOrig = t;
    titleMasked = m;
    document.title = m;
  }

  function sanitizeTitle() {
    try {
      revealed = false;
      sanitizeTitleNow();
    } catch (_) {
      try { document.title = C.MASK_TEXT; } catch (__) { /* ignore */ }
    }
    if (titleObs || typeof MutationObserver !== 'function') return;
    try {
      // Observe <head> (title text changes and <title> replacement); fall back to the root
      // element when <head> does not exist yet. Runs as a microtask, before the tab title paints.
      const target = document.head || document.documentElement;
      if (!target) return;
      titleObs = new MutationObserver(() => {
        if (revealed) return;
        try { sanitizeTitleNow(); } catch (_) {
          try { document.title = C.MASK_TEXT; } catch (__) { /* ignore */ }
        }
      });
      titleObs.observe(target, { childList: true, subtree: true, characterData: true });
    } catch (_) { titleObs = null; }
  }

  // ---------- reveal / remask ----------
  function liveElements() {
    const out = [];
    for (const r of refs) {
      const el = HasWeakRef ? r.deref() : r;
      if (!el) { refs.delete(r); continue; }
      out.push(el);
    }
    return out;
  }

  function revealAll() {
    revealed = true;
    for (const el of liveElements()) {
      const rec = store.get(el);
      if (!rec) continue;
      for (const [name, r] of rec) {
        try {
          if (el.getAttribute(name) === r.masked) el.setAttribute(name, r.orig);
          else rec.delete(name); // page changed it meanwhile: nothing of ours to restore
        } catch (_) { /* ignore */ }
      }
    }
    for (const el of liveValueElements()) {
      const rec = valueStore.get(el);
      try {
        if (rec && el.value === rec.masked) el.value = rec.orig;
        else valueStore.delete(el);
      } catch (_) { /* ignore */ }
    }
    try {
      if (titleOrig != null && document.title === titleMasked) document.title = titleOrig;
    } catch (_) { /* ignore */ }
  }

  function liveValueElements() {
    const out = [];
    for (const r of valueRefs) {
      const el = HasWeakRef ? r.deref() : r;
      if (!el || !valueStore.has(el)) { valueRefs.delete(r); continue; }
      out.push(el);
    }
    return out;
  }

  function remaskAll() {
    revealed = false;
    for (const el of liveElements()) {
      const rec = store.get(el);
      if (!rec) continue;
      for (const [name, r] of rec) {
        try {
          if (el.getAttribute(name) === r.orig) el.setAttribute(name, r.masked);
          else rec.delete(name);
        } catch (_) {
          try { el.setAttribute(name, C.MASK_TEXT); } catch (__) { /* ignore */ }
        }
      }
      if (!rec.size) store.delete(el);
      try { sanitizeElement(el); } catch (_) { /* ignore */ }
    }
    for (const el of liveValueElements()) {
      const rec = valueStore.get(el);
      try {
        if (rec && el.value === rec.orig) el.value = rec.masked;
        else if (rec && el.value !== rec.masked) valueStore.delete(el);
        sanitizeElement(el);
      } catch (_) { try { el.value = C.MASK_TEXT; } catch (__) { /* ignore */ } }
    }
    try {
      sanitizeTitleNow();
    } catch (_) {
      try { document.title = C.MASK_TEXT; } catch (__) { /* ignore */ }
    }
  }

  // Test helper: forget everything (does not touch the DOM).
  function reset() {
    store = new WeakMap();
    refs = new Set();
    valueStore = new WeakMap();
    valueRefs = new Set();
    titleOrig = null;
    titleMasked = null;
    revealed = false;
    if (titleObs) titleObs.disconnect();
    titleObs = null;
  }

  GM.attrs = { sanitizeSubtree, sanitizeTitle, revealAll, remaskAll, sanitizeValue, reset, hookForms };
})();
