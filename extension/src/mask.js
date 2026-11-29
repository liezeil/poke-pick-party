// DOM replacement: prices -> tier pills or "•••". Registry of originals lives in JS memory only.
// Fail-safe everywhere: any error while handling a candidate replaces that candidate with "•••".
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  const C = GM.C;

  // TODO(orchestrator): move to consts.js
  const MAX_CONTAINER_TEXT = 120; // a split-price container with more text than this is not a price container
  const MAX_STRIKE_DEPTH = 6; // ancestors inspected for strikethrough / compare-at context
  const MAX_NEIGHBOR_NODES = 5; // text nodes inspected around a lone "$" or number fragment
  const PRUNE_EVERY = 500; // prune disconnected registry records every N new records

  // TEXTAREA is not in SKIP_TAGS (the observer must queue it) but no pill may ever be inserted into one: its
  // children are its default value. Readonly/disabled textareas are masked via their value (maskTextarea).
  const TEXTAREA = 'TEXTAREA';
  const SKIP = new Set(C.SKIP_TAGS.concat([TEXTAREA]));
  // Elements whose class/itemprop/data attributes say "price": remaining bare amounts in them are •••.
  const PRICEISH_SEL = C.PRICEISH_SEL;
  const RX_AMOUNTISH = /\d[\d,.]*[.,]\d{2}(?!\d)/g; // "68.00", "1,299.00", "68,00" (unparseable leftovers)
  // Any number run ("68", "1,299", "68.5"): masked inside a SHORT price-ish element when the text node has no
  // letters (currency drawn by an icon/SVG/img: "<span class=price><svg/>68</span>").
  const RX_ANYNUM = /\d[\d,.]*\d|\d/g;
  const RX_LETTER = /\p{L}/u;
  const PRICEISH_SHORT = C.PRICEISH_SHORT_TEXT || 40;
  // Siblings inspected for a currency-bearing ::before/::after (per side, per level); children per sibling.
  // TODO(orchestrator): move to consts.js
  const PSEUDO_SIBLINGS = 2;
  const PSEUDO_SIB_CHILDREN = 3;
  // Currency mark inside CSS generated content (::before{content:"$"}) or an ISO code.
  const RX_PSEUDO_CUR = /[$\u00A2-\u00A5\u20A0-\u20CF\uFF04\uFE69]|(?<![A-Za-z])(?:USD|CAD|AUD|EUR|GBP|NZD|MXN|JPY|CHF)(?![A-Za-z])/;
  // "$" regions where a bare "$" is not USD (html lang region / URL locale segment).
  const DOLLAR_REGIONS = new Set(C.NON_USD_DOLLAR_REGIONS);
  const PATH_REGIONS = new Set(['ca', 'au', 'nz', 'mx', 'sg', 'hk']); // bare "/ca/" style first path segment
  // SVG fix (SITES builder): SVG stays in SKIP_TAGS for the HTML walker (an HTML <span> pill would not render
  // inside SVG), but price-like text in SVG <text>/<tspan>/<title>/<textPath> is masked in place via
  // maskSvg(): the text node's data becomes MASK_TEXT. TODO(orchestrator): move to consts.js
  const SVG_TAG = 'SVG';
  const SVG_TEXT_SEL = 'text, tspan, textPath, title, desc';
  const STRIKE_TAGS = new Set(['S', 'DEL', 'STRIKE']);
  // Class tokens that mark a compare-at / strikethrough price. Whole-token words, or compound names
  // like "price--compare", "compareAtPrice", "was-price", "list-price", "old-price", "strike-price".
  const RX_CMP_TOKEN = /^(?:compare|was|original|strike|strikethrough|regular|msrp|list-?price)$/i;
  const RX_CMP_PART = /compare|strike|msrp|list-?price|listprice|original-?price|regular-?price|was-?price|price-?was|old-?price|price-?old|price-?regular|price-?original|price-?list|basis-?price|rrp/i;
  // Typography utility classes ("font-regular", "text-original") are not compare-at markers.
  const RX_CMP_IGNORE = /^(?:font|text|fw|weight|type|typo)[-_]/i;

  // Text-fragment shapes (tested on normalized, trimmed text).
  // A lone currency marker: "$", "US$", "C$", "USD", "€", "EUR", "Rs."...
  // Common currency codes (a lone "NEW" or "SALE" badge must not count as a currency marker).
  const CODES = 'USD|EUR|GBP|JPY|CNY|RMB|CAD|AUD|NZD|HKD|SGD|MXN|INR|KRW|CHF|SEK|NOK|DKK|PLN|CZK|BRL|ZAR|RUB|TRY|ILS|AED|THB|TWD';
  // up to 3 uppercase letters glued to "$" | ¢ £ ¤ ¥ | Currency Symbols block | baht | ISO code | Rs. | kr
  const RX_BARE_CUR = new RegExp('^(?:[A-Z]{0,3}\\$|[\\u00A2-\\u00A5\\u20A0-\\u20CF\\u0E3F]|(?:' + CODES + ')|Rs\\.?|kr\\.?)$');
  // Text that ENDS with a currency marker but has no digits after it: "Price: $", "Now only $".
  const RX_ENDS_CUR = /(?:\$|[\u00A3\u00A5\u20A0-\u20CF]|(?<![A-Za-z])USD)\s*$/;
  // Text that STARTS with a currency marker (suffix currency in the next node): "€", "USD", "dollars", "¢".
  const RX_STARTS_CUR = new RegExp('^\\s*(?:\\$|[\\u00A2-\\u00A5\\u20A0-\\u20CF]|(?:' + CODES + ')(?![A-Za-z])|[Dd]ollars?\\b|[Cc]ents?\\b)');
  // Leading / trailing number run of a mixed text node next to a lone currency marker ("$" + " 68 left").
  const RX_LEAD_NUM = /^\s*\d[\d.,]*/;
  const RX_TRAIL_NUM = /\d[\d.,]*\s*$/;
  // A bare number fragment: "68", "1,299", "00", ".99", "68."
  const RX_BARE_NUM = /^(?:\d[\d.,]*|[.,]\d+)$/;
  // Numeric-ish fragment that belongs to a split price: digits, separators, or a lone "."/",".
  const RX_NUMISH = /^[\d.,]+$/;
  // Sup/superscript cents: "00", "99", ".99"
  const RX_SUP_CENTS = /^\.?\d{1,2}$/;

  const records = new Set(); // {type:'inline'|'container'|'svg'|'textarea'|'blur', ...}
  const curCtx = new WeakSet(); // ancestors of a lone currency marker we masked: digits arriving later are •••
  let detOpts = null; // per-pass detector options ({dollarForeign})
  let fatal = false; // a walk threw: brute pass ran instead (content.js may mark the page failed)
  const pageCurCache = new WeakMap(); // document -> true once its page currency is known to be non-USD
  let pseudoRules = null; // {doc, key, sels:[base selectors whose ::before/::after content holds a currency]}
  let focusHooked = false;
  const doneMap = new WeakMap(); // container element -> its record (for the intact check)
  const ours = new WeakSet(); // pill / mask elements we created
  const shadowRoots = new Set();
  let errors = 0;
  let lastCfg = {};
  let added = 0;
  let styleCache = new Map();
  let pseudoCache = new Map(); // element -> its ::before/::after holds a currency mark (one walk)
  // Readonly/disabled textareas we rewrote: el -> {orig, masked}. attrs.js consults it on 'formdata' so the
  // submitted form data keeps the original text (N12).
  let taOrig = new WeakMap();
  // contenteditable hosts the user unlocked by a trusted pointerdown/keydown that led to focus in them (N03).
  let userUnlocked = new WeakSet();
  let trusted = (ev) => !!(ev && ev.isTrusted); // overridable in tests (jsdom cannot make trusted events)

  const NF = () => globalThis.NodeFilter || { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 };
  const norm = (s) => GM.detect.normalize(s);
  const scanD = (s) => GM.detect.scan(s, detOpts);
  const containerD = (s) => GM.detect.containerText(s, detOpts);

  // ---------------------------------------------------------------- small helpers

  function isOurs(n) {
    return !!n && n.nodeType === 1 && (ours.has(n) || n.hasAttribute(C.ATTR_PILL));
  }
  function isEditable(el) {
    if (el.isContentEditable === true) return true;
    const v = el.getAttribute && el.getAttribute('contenteditable');
    return v != null && v !== 'false';
  }
  // True if node sits inside something we never touch (skip tag, editable, our pill).
  function inSkippedContext(node) {
    for (let e = node.nodeType === 1 ? node : node.parentNode; e && e.nodeType === 1; e = e.parentNode) {
      if (SKIP.has(e.tagName.toUpperCase()) || isOurs(e) || isEditable(e)) return true;
    }
    return false;
  }
  function isIntact(el) {
    const r = doneMap.get(el);
    return !!r && el.childNodes.length === 1 && el.firstChild === r.nodes[0];
  }
  function letters(s) {
    return (String(s).match(/\p{L}/gu) || []).join('');
  }
  const squash = (s) => String(s).replace(/\s+/g, '');

  function makeEl(doc, m, forceMask) {
    let label = null;
    let over = false;
    if (!forceMask && m) {
      if (m.kind === 'price') {
        label = GM.tier.label(m.amount);
        over = GM.tier.isOverBudget(m.amount);
      } else if (m.kind === 'range') {
        label = GM.tier.rangeLabel(m.low, m.high);
        over = GM.tier.isOverBudget(m.low);
      }
    }
    const el = doc.createElement('span');
    el.setAttribute(C.ATTR_PILL, '');
    if (label) {
      el.className = over ? C.CLS_PILL + ' ' + C.CLS_OVER : C.CLS_PILL;
      el.textContent = label;
    } else {
      el.className = C.CLS_MASK;
      el.textContent = C.MASK_TEXT;
    }
    ours.add(el);
    return el;
  }

  function track(rec) {
    records.add(rec);
    if (++added % PRUNE_EVERY === 0) prune();
  }
  function prune() {
    for (const r of records) if (!r.nodes.some((x) => x.isConnected !== false && x.parentNode)) records.delete(r);
  }

  // ---------------------------------------------------------------- strikethrough / compare-at context

  function computedStrike(el) {
    if (styleCache.has(el)) return styleCache.get(el);
    let v = false;
    try {
      const view = el.ownerDocument && el.ownerDocument.defaultView;
      const gcs = (view && view.getComputedStyle) || globalThis.getComputedStyle;
      if (typeof gcs === 'function') {
        const cs = gcs.call(view || globalThis, el);
        const td = (cs.textDecorationLine || '') + ' ' + (cs.textDecoration || '') + ' ' + (cs.getPropertyValue ? cs.getPropertyValue('text-decoration-line') : '');
        v = /line-through/.test(td);
      }
    } catch (_) { v = false; }
    styleCache.set(el, v);
    return v;
  }
  function classIsCompare(el) {
    const cls = typeof el.className === 'string' ? el.className : (el.getAttribute && el.getAttribute('class')) || '';
    if (!cls) return false;
    for (const tok of cls.split(/\s+/)) {
      if (!tok || RX_CMP_IGNORE.test(tok)) continue;
      if (RX_CMP_TOKEN.test(tok) || RX_CMP_PART.test(tok)) return true;
    }
    return false;
  }
  function strikeContext(node) {
    let e = node.nodeType === 1 ? node : node.parentNode;
    for (let d = 0; e && e.nodeType === 1 && d < MAX_STRIKE_DEPTH; d++, e = e.parentNode) {
      const tag = e.tagName.toUpperCase();
      if (tag === 'BODY' || tag === 'HTML') break;
      if (STRIKE_TAGS.has(tag)) return true;
      const a = e.getAttribute('data-a-strike'); // amazon list price marker
      if (a != null && a !== 'false') return true;
      if (classIsCompare(e)) return true;
      if (computedStrike(e)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- replacement primitives

  // Replace matches inside one text node. absorb: trailing sibling element holding cents ("<sup>99</sup>").
  function replaceInline(t, ms, forceMask) {
    const doc = t.ownerDocument;
    const raw = t.data;
    const parent = t.parentNode;
    let extra = null;
    const lastM = ms[ms.length - 1];
    // "$68" followed by <sup>99</sup> (or <span>.99</span>): fold the cents into the last match.
    if (lastM && lastM.end >= raw.replace(/\s+$/, '').length) {
      const sib = t.nextSibling;
      if (sib && sib.nodeType === 1 && !isOurs(sib) && sib.children.length === 0 && RX_SUP_CENTS.test(norm(sib.textContent).trim())) {
        extra = sib;
        const digits = norm(sib.textContent).trim().replace('.', '');
        if (lastM.kind === 'price' && !/[.]/.test(lastM.raw)) {
          lastM.amount = lastM.amount + parseInt(digits, 10) / Math.pow(10, digits.length);
        }
      }
    }
    const frag = doc.createDocumentFragment();
    const nodes = [];
    let last = 0;
    for (const m of ms) {
      if (m.start > last) nodes.push(frag.appendChild(doc.createTextNode(raw.slice(last, m.start))));
      nodes.push(frag.appendChild(makeEl(doc, m, forceMask || m.kind === 'mask')));
      last = m.end;
    }
    if (last < raw.length) nodes.push(frag.appendChild(doc.createTextNode(raw.slice(last))));
    const extraNext = extra ? extra.nextSibling : null;
    if (extra) parent.removeChild(extra);
    parent.replaceChild(frag, t);
    track({ type: 'inline', parent, original: t, nodes, extra, extraNext });
  }

  function maskWholeText(t) {
    if (!t.parentNode) return;
    replaceInline(t, [{ start: 0, end: t.data.length, raw: t.data, kind: 'mask', reason: 'unparseable' }], true);
  }

  // Undo our replacements inside el (so a container can be re-processed as a whole).
  function revertWithin(el) {
    for (const r of Array.from(records)) {
      if (r.type === 'svg' || r.type === 'textarea' || r.type === 'blur') continue; // independent of HTML containers
      const anchor = r.type === 'container' ? r.el : r.nodes[0];
      if (anchor && el.contains(anchor) && (r.type !== 'container' || r.el !== el)) {
        restore(r);
        records.delete(r);
      }
    }
  }

  function replaceContainer(el, match, forceMask) {
    const old = doneMap.get(el);
    if (old) records.delete(old);
    if (el.querySelector('[' + C.ATTR_PILL + ']')) revertWithin(el); // O(records): only when needed
    const doc = el.ownerDocument;
    const originals = Array.from(el.childNodes);
    const pill = makeEl(doc, match, forceMask || !match || match.kind === 'mask');
    for (const c of originals) el.removeChild(c);
    el.appendChild(pill);
    el.setAttribute(C.ATTR_DONE, '');
    const rec = { type: 'container', el, originals, nodes: [pill] };
    doneMap.set(el, rec);
    track(rec);
  }

  function safeContainer(el, match, forceMask) {
    try {
      replaceContainer(el, match, forceMask);
    } catch (e) {
      errors++;
      try {
        el.textContent = '';
        el.appendChild(makeEl(el.ownerDocument, null, true));
      } catch (_) { /* nothing more we can do */ }
    }
  }

  function restore(r) {
    if (r.type === 'blur') { unblur(r); return; }
    if (r.type === 'textarea') {
      const ta = r.el;
      if (r.viaDefault && ta.defaultValue === r.masked) ta.defaultValue = r.originalDefault;
      if (ta.value === r.masked) ta.value = r.original;
      if (taOrig.get(ta) === r.reg) taOrig.delete(ta);
      return;
    }
    if (r.type === 'svg') {
      if (r.node.data === r.masked) r.node.data = r.original;
      return;
    }
    if (r.type === 'container') {
      const el = r.el;
      if (el.childNodes.length === 1 && el.firstChild === r.nodes[0]) {
        el.removeChild(r.nodes[0]);
        for (const c of r.originals) el.appendChild(c);
      }
      el.removeAttribute(C.ATTR_DONE);
      doneMap.delete(el);
      return;
    }
    const { parent, nodes, original } = r;
    if (!nodes.every((x) => x.parentNode === parent)) return; // site re-rendered: nothing to restore
    parent.insertBefore(original, nodes[0]);
    for (const x of nodes) parent.removeChild(x);
    if (r.extra && !r.extra.parentNode) {
      const ref = r.extraNext && r.extraNext.parentNode === parent ? r.extraNext : original.nextSibling;
      parent.insertBefore(r.extra, ref);
    }
  }

  // ---------------------------------------------------------------- split-price containers

  // Joined text of a container: text nodes separated by spaces; 1-2 digits in <sup> after a digit -> ".dd".
  // Returns null if the container already holds one of our pills/masks.
  function joinText(a, partsSel) {
    if (a.querySelector && a.querySelector('[' + C.ATTR_PILL + ']')) return null;
    const parts = [];
    const push = (x, owner) => {
      const s = x.data.trim();
      if (!s) return;
      let supEl = null;
      for (let e = x.parentNode; e && e !== owner.parentNode; e = e.parentNode) {
        if (e.nodeType === 1 && e.tagName.toUpperCase() === 'SUP') { supEl = e; break; }
      }
      const prev = parts[parts.length - 1];
      if (supEl && RX_SUP_CENTS.test(s) && prev && /\d$/.test(prev)) {
        parts[parts.length - 1] = prev + (s[0] === '.' ? s : '.' + s);
      } else parts.push(s);
    };
    const roots = partsSel ? Array.from(a.querySelectorAll(partsSel)) : [a];
    for (const r of roots) {
      const tw = r.ownerDocument.createTreeWalker(r, NF().SHOW_TEXT);
      let x;
      while ((x = tw.nextNode())) {
        if (inSkippedBetween(x, r)) continue;
        push(x, r);
      }
    }
    return parts.join(' ');
  }
  function inSkippedBetween(x, top) {
    for (let e = x.parentNode; e && e !== top; e = e.parentNode) {
      if (e.nodeType === 1 && SKIP.has(e.tagName.toUpperCase())) return true;
    }
    return false;
  }

  // Walk up from text node t looking for the smallest container whose text parses as one price.
  // mode 'complete': t already holds a full price; only accept containers that add digits/punctuation
  // (cents), never words. mode 'fragment': t is a lone "$" or number; filler words are allowed.
  function climb(t, mode) {
    let prev = t.data;
    let a = t.parentNode;
    for (let depth = 0; a && a.nodeType === 1 && depth < C.MAX_SPLIT_DEPTH; depth++, a = a.parentNode) {
      const tag = a.tagName.toUpperCase();
      if (tag === 'BODY' || tag === 'HTML' || SKIP.has(tag) || isOurs(a) || isEditable(a)) return null;
      const tc = a.textContent;
      if (tc.length > MAX_CONTAINER_TEXT) return null;
      if (squash(tc) === squash(prev)) { prev = tc; continue; } // no new info yet: keep climbing
      const j = joinText(a);
      if (j == null) return null;
      const r = containerD(j);
      if (!r) return null;
      if (mode === 'complete') {
        if (letters(j) !== letters(t.data)) return null;
        // two different prices side by side ("$68 $98") are separate prices, not a split one
        if (r.kind === 'mask' && r.reason === 'unparseable' && scanD(j).length > 1) return null;
      }
      return { el: a, match: r };
    }
    return null;
  }

  // Neighbouring non-blank text nodes around t, bounded to t's ancestor at MAX_SPLIT_DEPTH.
  function neighbors(t, dir) {
    let top = t.parentNode;
    for (let d = 1; d < C.MAX_SPLIT_DEPTH && top && top.parentNode && top.parentNode.nodeType === 1; d++) {
      if (top.tagName.toUpperCase() === 'BODY' || top.parentNode.tagName.toUpperCase() === 'HTML') break;
      top = top.parentNode;
    }
    const out = [];
    if (!top) return out;
    const nf = NF();
    const tw = t.ownerDocument.createTreeWalker(top, nf.SHOW_TEXT, {
      acceptNode: (n) => (n.data.trim() && !inSkippedContextBelow(n, top) ? nf.FILTER_ACCEPT : nf.FILTER_REJECT),
    });
    tw.currentNode = t;
    let n;
    while (out.length < MAX_NEIGHBOR_NODES && (n = dir > 0 ? tw.nextNode() : tw.previousNode())) out.push(n);
    return out;
  }
  function inSkippedContextBelow(n, top) {
    for (let e = n.parentNode; e && e !== top.parentNode; e = e.parentNode) {
      if (e.nodeType === 1 && (isOurs(e) || SKIP.has(e.tagName.toUpperCase()))) return true;
    }
    return false;
  }

  // Mask one leading/trailing number run of a mixed text node (ASCII digits: raw offsets are safe).
  function maskPart(n, rx) {
    const m = rx.exec(n.data);
    if (!m || !/\d/.test(m[0])) return;
    replaceInline(n, [{ start: m.index, end: m.index + m[0].length, raw: m[0], kind: 'mask', reason: 'unparseable' }], true);
  }
  // Lone currency marker we could not combine: mask the number fragments next to it.
  function maskAdjacentNumbers(t, both) {
    for (const dir of both ? [1, -1] : [1]) {
      let first = true;
      for (const n of neighbors(t, dir)) {
        if (RX_NUMISH.test(norm(n.data).trim())) { maskWholeText(n); first = false; continue; }
        // only the text directly touching the marker ("$" + " 68 left"); never words after the number
        if (first) maskPart(n, dir > 0 ? RX_LEAD_NUM : RX_TRAIL_NUM);
        break;
      }
    }
  }
  function numberTouchesCurrency(t) {
    for (const n of neighbors(t, -1)) {
      const s = norm(n.data).trim();
      if (RX_NUMISH.test(s)) continue;
      if (RX_ENDS_CUR.test(s) || RX_BARE_CUR.test(s)) return true;
      break;
    }
    for (const n of neighbors(t, 1)) {
      const s = norm(n.data).trim();
      if (RX_NUMISH.test(s)) continue;
      if (RX_STARTS_CUR.test(s)) return true;
      break;
    }
    return false;
  }

  // ---------------------------------------------------------------- currency from context

  // Ancestors of t below BODY, up to MAX_SPLIT_DEPTH.
  function ancestors(t) {
    const out = [];
    let e = t.nodeType === 1 ? t : t.parentNode;
    for (let d = 0; e && e.nodeType === 1 && d < C.MAX_SPLIT_DEPTH; d++, e = e.parentNode) {
      const tag = e.tagName.toUpperCase();
      if (tag === 'BODY' || tag === 'HTML') break;
      out.push(e);
    }
    return out;
  }
  function rememberCurrency(t) {
    for (const e of ancestors(t)) curCtx.add(e);
  }
  function inCurCtx(t) {
    return ancestors(t).some((e) => curCtx.has(e));
  }
  function priceishAncestor(t) {
    if (!PRICEISH_SEL) return false;
    try {
      return ancestors(t).some((e) => !isOurs(e) && e.matches(PRICEISH_SEL));
    } catch (_) { return false; }
  }
  // Nearest price-ish ancestor's text is short (a price display, not a card/section): true.
  function shortPriceish(t) {
    try {
      for (const e of ancestors(t)) {
        if (isOurs(e) || !e.matches(PRICEISH_SEL)) continue;
        return e.textContent.length <= PRICEISH_SHORT;
      }
    } catch (_) { /* ignore */ }
    return false;
  }
  // Mask every amount-looking number ("68.00", "1,299.00") of t: inside a price-ish element an unreadable
  // amount is still a price. Inside a SHORT price-ish element, a letter-free text node's every number is
  // masked too (whole dollars with the currency drawn by an icon: N08). "Qty 3" (letters) is kept.
  function maskAmounts(t) {
    const raw = t.data;
    const ms = [];
    const rx = !RX_LETTER.test(raw) && shortPriceish(t) ? RX_ANYNUM : RX_AMOUNTISH;
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(raw))) ms.push({ start: m.index, end: m.index + m[0].length, raw: m[0], kind: 'mask', reason: 'unparseable' });
    if (ms.length && t.parentNode) replaceInline(t, ms, true);
  }

  // CSS generated content: rules whose ::before/::after content holds a currency mark, read from the page's
  // stylesheets (works where getComputedStyle(el, '::before') is unavailable, e.g. jsdom; cross-origin
  // sheets are unreadable and skipped). Rebuilt when the number of sheets changes.
  function pseudoSelectors(doc) {
    let sheets;
    try { sheets = doc.styleSheets; } catch (_) { return []; }
    const key = sheets ? sheets.length : 0;
    if (pseudoRules && pseudoRules.doc === doc && pseudoRules.key === key) return pseudoRules.sels;
    const sels = [];
    const visit = (rules, depth) => {
      if (!rules || depth > 3) return;
      for (const r of Array.from(rules)) {
        if (r.cssRules && !r.selectorText) { visit(r.cssRules, depth + 1); continue; } // @media / @supports
        const sel = r.selectorText;
        if (!sel || !/::?(?:before|after)/i.test(sel)) continue;
        const content = r.style && (r.style.content || (r.style.getPropertyValue && r.style.getPropertyValue('content')));
        if (!content || !RX_PSEUDO_CUR.test(content)) continue;
        for (const part of sel.split(',')) {
          if (!/::?(?:before|after)/i.test(part)) continue;
          const base = part.replace(/::?(?:before|after)/gi, '').trim() || '*';
          sels.push(base);
        }
      }
    };
    for (const sh of Array.from(sheets || [])) {
      try { visit(sh.cssRules, 0); } catch (_) { /* cross-origin sheet */ }
    }
    pseudoRules = { doc, key, sels };
    return sels;
  }
  // jsdom (tests) has no pseudo-element computed style and logs "not implemented": use the stylesheet scan only.
  const isJsdom = (view) => { try { return /jsdom/i.test((view.navigator && view.navigator.userAgent) || ''); } catch (_) { return true; } };
  // Does e's own ::before/::after hold a currency mark? Cached per walk (pseudoCache).
  function elPseudoCur(e, view, useCS, sels) {
    if (pseudoCache.has(e)) return pseudoCache.get(e);
    let v = false;
    if (useCS) {
      for (const pe of ['::before', '::after']) {
        try {
          const c = view.getComputedStyle(e, pe).content;
          if (c && c !== 'none' && c !== 'normal' && RX_PSEUDO_CUR.test(c)) { v = true; break; }
        } catch (_) { /* ignore */ }
      }
    }
    if (!v) {
      for (const sel of sels) {
        try { if (e.matches(sel)) { v = true; break; } } catch (_) { /* unparseable selector */ }
      }
    }
    pseudoCache.set(e, v);
    return v;
  }
  // Up to PSEUDO_SIBLINGS element siblings on each side of n (skip tags / our pills not counted) that carry
  // no digits (and none of our pills) of their own (a pure currency carrier like <span class="cur"></span>: a "$" before a sibling
  // that holds its own amount belongs to that amount), plus up to PSEUDO_SIB_CHILDREN children of each.
  function currencySiblings(n, out) {
    for (const dir of [-1, 1]) {
      let s = dir < 0 ? n.previousSibling : n.nextSibling;
      let k = 0;
      for (let steps = 0; s && k < PSEUDO_SIBLINGS && steps < 8; steps++, s = dir < 0 ? s.previousSibling : s.nextSibling) {
        if (s.nodeType !== 1 || isOurs(s) || SKIP.has(s.tagName.toUpperCase())) continue;
        k++;
        if (/\d/.test(s.textContent) || s.querySelector('[' + C.ATTR_PILL + ']')) continue; // has its own (masked) amount
        out.push(s);
        const kids = s.children;
        for (let i = 0; kids && i < kids.length && i < PSEUDO_SIB_CHILDREN; i++) out.push(kids[i]);
      }
    }
  }
  // Currency from CSS generated content: on an ancestor, or on a digit-free sibling of the text node or of
  // its parent element (N09: <span class="cur"></span><span>68.00</span> with .cur::before{content:"$"}).
  function pseudoCurrency(t) {
    const anc = ancestors(t);
    if (!anc.length) return false;
    const doc = anc[0].ownerDocument;
    const view = doc && doc.defaultView;
    const useCS = !!(view && view.getComputedStyle && !isJsdom(view));
    const sels = pseudoSelectors(doc);
    if (!useCS && !sels.length) return false;
    const els = anc.slice();
    try {
      currencySiblings(t, els);
      const p = t.nodeType === 1 ? t : t.parentNode;
      if (p && p.nodeType === 1 && p !== t && p.parentNode && p.parentNode.nodeType === 1) {
        const tag = p.tagName.toUpperCase();
        if (tag !== 'BODY' && tag !== 'HTML') currencySiblings(p, els);
      }
    } catch (_) { /* siblings are best effort */ }
    for (const e of els) if (elPseudoCur(e, view, useCS, sels)) return true;
    return false;
  }

  // Page-level currency: og:price:currency / product:price:currency / itemprop=priceCurrency naming a non-USD
  // code, <html lang> with a "$" region (en-CA, en-AU, es-MX ...), or a URL locale segment (/en-ca/, /ca/).
  // Any of those makes a bare "$" foreign. Sticky once true (hide more); re-checked on every pass while false
  // (SPA head managers may add the meta after the first prices render).
  function pageForeignDollar(doc) {
    if (!doc || !doc.documentElement) return false;
    if (pageCurCache.get(doc) === true) return true;
    let foreign = false;
    try {
      const metas = doc.querySelectorAll('meta[property$="price:currency" i], meta[name$="price:currency" i], [itemprop="priceCurrency" i], meta[name="currency" i]');
      for (const m of metas) {
        const v = String(m.getAttribute('content') || m.textContent || '').trim().toUpperCase();
        if (/^[A-Z]{3}$/.test(v) && v !== 'USD') { foreign = true; break; }
      }
    } catch (_) { /* ignore */ }
    if (!foreign) foreign = jsonLdForeign(doc);
    if (!foreign) {
      const lang = String(doc.documentElement.getAttribute('lang') || '').trim();
      const m = /^[a-z]{2,3}[-_]([a-z]{2})\b/i.exec(lang);
      if (m && DOLLAR_REGIONS.has(m[1].toUpperCase())) foreign = true;
    }
    if (!foreign) {
      try {
        const path = (doc.location && doc.location.pathname) || '';
        const seg = /^\/([a-z]{2,3}(?:[-_][a-z]{2})?)(?:\/|$)/i.exec(path);
        if (seg) {
          const parts = seg[1].toLowerCase().split(/[-_]/);
          if (parts.length === 2 ? DOLLAR_REGIONS.has(parts[1].toUpperCase()) : PATH_REGIONS.has(parts[0])) foreign = true;
        }
      } catch (_) { /* ignore */ }
    }
    if (foreign) pageCurCache.set(doc, true);
    return foreign;
  }

  // JSON-LD (schema.org Product/Offer, very common on Shopify/Magento): any offers.priceCurrency (or any
  // "priceCurrency" key) naming a non-USD code. Bounded: first JSONLD_MAX_SCRIPTS scripts, each at most
  // JSONLD_MAX_CHARS, at most JSONLD_MAX_NODES values visited; JSON.parse guarded. Per-script results are
  // cached by text length (a pass re-runs this while the page is not known to be foreign).
  const ldCache = new WeakMap(); // script element -> {len, foreign}
  function jsonLdForeign(doc) {
    let scripts;
    try { scripts = doc.querySelectorAll('script[type="application/ld+json" i]'); } catch (_) { return false; }
    const maxS = C.JSONLD_MAX_SCRIPTS || 12;
    for (let i = 0; i < scripts.length && i < maxS; i++) {
      const sc = scripts[i];
      let txt;
      try { txt = sc.textContent || ''; } catch (_) { continue; }
      const hit = ldCache.get(sc);
      if (hit && hit.len === txt.length) { if (hit.foreign) return true; continue; }
      let foreign = false;
      if (txt.length <= (C.JSONLD_MAX_CHARS || 200000) && /priceCurrency/i.test(txt)) {
        try { foreign = ldHasForeign(JSON.parse(txt)); } catch (_) { foreign = false; }
      }
      ldCache.set(sc, { len: txt.length, foreign });
      if (foreign) return true;
    }
    return false;
  }
  function ldHasForeign(root) {
    const stack = [root];
    let budget = C.JSONLD_MAX_NODES || 5000;
    while (stack.length && budget-- > 0) {
      const v = stack.pop();
      if (!v || typeof v !== 'object') continue;
      if (Array.isArray(v)) { for (const x of v) stack.push(x); continue; }
      for (const k of Object.keys(v)) {
        const x = v[k];
        if (/^pricecurrency$/i.test(k) && typeof x === 'string') {
          const code = x.trim().toUpperCase();
          if (/^[A-Z]{3}$/.test(code) && code !== 'USD') return true;
        } else if (x && typeof x === 'object') stack.push(x);
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- textarea / contenteditable

  // Readonly / disabled textareas only (the user cannot type into them). Prices -> tier label / •••, written to
  // the default value (textContent) when the value is untouched, else to .value. Restorable via the registry.
  function maskString(str) {
    const ms = scanD(str);
    let out = '';
    let last = 0;
    const gap = (g) => (GM.detect.looksLikePrice(norm(g)) ? g.replace(/[0-9\uFF10-\uFF19][0-9\uFF10-\uFF19.,]*/g, C.MASK_TEXT) : g);
    for (const m of ms) {
      out += gap(str.slice(last, m.start));
      let label = null;
      if (m.kind === 'price') label = GM.tier.label(m.amount);
      else if (m.kind === 'range') label = GM.tier.rangeLabel(m.low, m.high);
      out += label || C.MASK_TEXT;
      last = m.end;
    }
    return out + gap(str.slice(last));
  }
  function maskTextarea(ta) {
    if (!(ta.readOnly || ta.disabled || ta.hasAttribute('readonly') || ta.hasAttribute('disabled'))) return;
    const v = ta.value;
    if (!v || !GM.detect.looksLikePrice(norm(v))) return;
    const masked = maskString(v);
    if (masked === v) return;
    const def = ta.defaultValue;
    const viaDefault = v === def;
    if (viaDefault) ta.defaultValue = masked;
    if (ta.value !== masked) ta.value = masked;
    const reg = { orig: v, masked: ta.value };
    taOrig.set(ta, reg);
    try { if (GM.attrs && GM.attrs.hookForms) GM.attrs.hookForms(); } catch (_) { /* ignore */ }
    track({ type: 'textarea', el: ta, original: v, originalDefault: def, viaDefault, masked, reg, nodes: [ta] });
  }

  // Topmost contenteditable ancestor (editing host) of node, or null.
  function editingHost(node) {
    let host = null;
    for (let e = node.nodeType === 1 ? node : node.parentNode; e && e.nodeType === 1; e = e.parentNode) {
      if (isEditable(e)) host = e;
    }
    return host;
  }
  function hasFocusIn(el) {
    const a = el.ownerDocument && el.ownerDocument.activeElement;
    return !!a && (a === el || el.contains(a));
  }
  // contenteditable holding a price: its DOM is the user's/app's document (drafts are autosaved from it), so it
  // is never rewritten. Instead it is blurred (gm-blur, pointer events kept so a click can focus it) until the
  // USER unlocks it: a trusted pointerdown/keydown that leads to focus in the host (explicit action, like a
  // peek). Page-driven focus (autofocus editors, el.focus(), synthetic focusin) never unblurs (N03). On blur
  // the unlock is dropped and the host re-checked.
  function blurEditable(host) {
    hookFocus(host.ownerDocument);
    if (host.classList.contains(C.CLS_BLUR)) return;
    if (userUnlocked.has(host) && hasFocusIn(host)) return;
    if (!GM.detect.looksLikePrice(norm(host.textContent))) return;
    const st = host.style;
    const prev = { pe: st.getPropertyValue('pointer-events'), pep: st.getPropertyPriority('pointer-events'), us: st.getPropertyValue('user-select'), usp: st.getPropertyPriority('user-select') };
    host.classList.add(C.CLS_BLUR);
    st.setProperty('pointer-events', 'auto', 'important');
    st.setProperty('user-select', 'text', 'important');
    track({ type: 'blur', el: host, prev, nodes: [host] });
  }
  function unblur(r) {
    const el = r.el;
    el.classList.remove(C.CLS_BLUR);
    el.style.removeProperty('pointer-events');
    el.style.removeProperty('user-select');
    if (r.prev.pe) el.style.setProperty('pointer-events', r.prev.pe, r.prev.pep);
    if (r.prev.us) el.style.setProperty('user-select', r.prev.us, r.prev.usp);
  }
  // TODO(orchestrator): move to consts.js
  const UNLOCK_WINDOW_MS = 1000; // a trusted pointerdown/keydown arms an unlock for this long
  const FOCUS_KEYS = new Set(['Tab', 'Enter', ' ', 'F6']);
  let armedUntil = 0;
  let armedHost = null; // pointerdown: the host pressed (focus must land there); keydown: null = wherever focus lands
  const nowMs = () => Date.now();
  function unlock(host) {
    if (!host || !hasFocusIn(host)) return;
    userUnlocked.add(host);
    for (const r of Array.from(records)) {
      if (r.type === 'blur' && r.el === host) { unblur(r); records.delete(r); }
    }
  }
  function armedFor(host) {
    return nowMs() <= armedUntil && (armedHost == null || armedHost === host);
  }
  function hookFocus(doc) {
    if (focusHooked || !doc || !doc.addEventListener) return;
    focusHooked = true;
    const onUser = (ev) => {
      try {
        if (!trusted(ev)) return;
        const t = ev.target && ev.target.nodeType === 1 ? ev.target : ev.target && ev.target.parentNode;
        const host = t && t.nodeType === 1 ? editingHost(t) : null;
        if (ev.type === 'keydown') {
          if (host && hasFocusIn(host)) { unlock(host); return; } // the user types in a (page-)focused host
          if (!FOCUS_KEYS.has(ev.key)) return; // only keys that move focus arm an unlock
        } else if (!host) return;
        armedUntil = nowMs() + UNLOCK_WINDOW_MS;
        armedHost = ev.type === 'keydown' ? null : host;
        // focus moves in the default action (after this listener): check once it has happened
        setTimeout(() => {
          try {
            const a = doc.activeElement;
            const h = a && a.nodeType === 1 ? editingHost(a) : null;
            if (h && armedFor(h)) unlock(h);
          } catch (_) { errors++; }
        }, 0);
      } catch (_) { errors++; }
    };
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) doc.addEventListener(type, onUser, true);
    doc.addEventListener('focusin', (ev) => {
      try {
        if (!trusted(ev)) return; // page-dispatched focusin
        const host = ev.target && editingHost(ev.target);
        if (host && armedFor(host)) unlock(host); // else: programmatic focus() with no user action
      } catch (_) { errors++; }
    }, true);
    doc.addEventListener('focusout', (ev) => {
      const host = ev.target && editingHost(ev.target);
      if (!host) return;
      setTimeout(() => {
        try {
          if (!host.isConnected || hasFocusIn(host)) return;
          userUnlocked.delete(host);
          if (active()) blurEditable(host);
        } catch (_) { errors++; }
      }, 0);
    }, true);
  }
  // Masking is active unless revealAll() ran last (peek / off).
  let revealed = false;
  const active = () => !revealed;

  // ---------------------------------------------------------------- per text node

  function handleText(t) {
    const raw = t.data;
    const s = norm(raw).trim();
    if (!s) return;
    const bareCur = RX_BARE_CUR.test(s);
    const bareNum = !bareCur && RX_BARE_NUM.test(s);
    const endsCur = !bareCur && !bareNum && RX_ENDS_CUR.test(s);

    if (bareCur || bareNum) {
      let ctxCur = false; // currency known only from context (our earlier mask of a lone "$", CSS ::before "$")
      if (bareNum) {
        // cheap gate: only numbers with a currency marker somewhere close by are candidates
        let top = t.parentNode;
        for (let d = 1; d < C.MAX_SPLIT_DEPTH && top && top.parentNode && top.parentNode.nodeType === 1; d++) top = top.parentNode;
        if (!top) return;
        if (!GM.detect.looksLikePrice(top.textContent)) {
          if (inCurCtx(t) || pseudoCurrency(t)) { maskWholeText(t); return; }
          if (priceishAncestor(t)) maskAmounts(t);
          return;
        }
        ctxCur = inCurCtx(t);
      }
      const c = climb(t, 'fragment');
      if (c) {
        safeContainer(c.el, c.match, strikeContext(c.el));
        return;
      }
      if (bareCur) {
        // Lone "$" we cannot combine: mask it and the number fragments on both sides ("$" may be a suffix:
        // "68,00" + "$"). Its containers remember the currency so digits arriving later are masked too.
        maskAdjacentNumbers(t, true);
        rememberCurrency(t);
        maskWholeText(t);
      } else if (ctxCur || numberTouchesCurrency(t) || pseudoCurrency(t)) {
        maskWholeText(t);
      } else if (priceishAncestor(t)) {
        maskAmounts(t);
      }
      return;
    }

    if (endsCur) {
      const ms0 = scanD(raw);
      if (!ms0.length) {
        const c = climb(t, 'fragment');
        if (c) { safeContainer(c.el, c.match, strikeContext(c.el)); return; }
      }
      maskAdjacentNumbers(t, false);
      if (ms0.length && t.parentNode) replaceInline(t, ms0, strikeContext(t));
      return;
    }

    if (!GM.detect.looksLikePrice(s)) {
      if (priceishAncestor(t)) maskAmounts(t);
      return;
    }
    const ms = scanD(raw);
    if (!ms.length) {
      if (priceishAncestor(t)) maskAmounts(t);
      return;
    }
    // A node that is exactly one price may still be split further up ("$68" + <sup>99</sup>, amazon offscreen).
    const complete = ms.length === 1 && !/[\p{L}\d]/u.test(raw.slice(0, ms[0].start) + raw.slice(ms[0].end));
    if (complete) {
      const c = climb(t, 'complete');
      if (c) { safeContainer(c.el, c.match, strikeContext(c.el)); return; }
    }
    replaceInline(t, ms, strikeContext(t));
  }

  // ---------------------------------------------------------------- site selectors

  function selectAll(scope, sel) {
    const out = [];
    if (!sel) return out;
    try {
      const start = scope.nodeType === 3 ? scope.parentNode : scope;
      if (!start) return out;
      if (start.nodeType === 1) {
        const up = start.closest(sel);
        if (up) out.push(up);
      }
      if (start.querySelectorAll) start.querySelectorAll(sel).forEach((e) => out.push(e));
    } catch (_) { /* invalid selector: ignore */ }
    return out;
  }

  function applySelectors(root, cfg) {
    const seen = new Set();
    const handle = (el, fn) => {
      if (seen.has(el) || isIntact(el) || inSkippedContext(el)) return;
      seen.add(el);
      try {
        fn(el);
      } catch (e) {
        errors++;
        safeContainer(el, null, true);
      }
    };
    for (const sel of cfg.maskSelectors || []) {
      for (const el of selectAll(root, sel)) {
        handle(el, (e) => { if (e.textContent.trim()) safeContainer(e, null, true); });
      }
    }
    const priceLike = (el, partsSel) => {
      const j = joinTextLoose(el, partsSel);
      if (!j.trim()) return;
      const r = containerD(j);
      if (!r) {
        if (/[0-9\uFF10-\uFF19]/.test(j)) safeContainer(el, null, true); // digits we cannot read -> •••
        return;
      }
      safeContainer(el, r, strikeContext(el));
    };
    for (const sp of cfg.splitPrice || []) {
      if (!sp || !sp.container) continue;
      for (const el of selectAll(root, sp.container)) handle(el, (e) => priceLike(e, sp.parts));
    }
    for (const sel of cfg.priceSelectors || []) {
      for (const el of selectAll(root, sel)) handle(el, (e) => priceLike(e));
    }
  }
  // joinText, but if our own nodes are inside (stale partial work), revert them first.
  function joinTextLoose(el, partsSel) {
    if (el.querySelector('[' + C.ATTR_PILL + ']')) revertWithin(el);
    if (el.querySelector('[' + C.ATTR_PILL + ']')) return el.textContent; // could not revert: treat raw
    return joinText(el, partsSel) || '';
  }

  // ---------------------------------------------------------------- SVG text

  // Mask every price-like text node inside an <svg>'s text elements. Whole node -> MASK_TEXT (no tier:
  // SVG text is usually chart labels / badges where a pill cannot be drawn). Restorable via the registry.
  function maskSvg(svg) {
    let els;
    try { els = svg.querySelectorAll(SVG_TEXT_SEL); } catch (_) { return; }
    for (const el of els) {
      // judge the whole <text>/<title> (a price may be split over <tspan>s); nested ones are covered by it
      const up = el.parentElement && el.parentElement.closest(SVG_TEXT_SEL);
      if (up && svg.contains(up)) continue;
      let hit;
      try {
        hit = GM.detect.looksLikePrice(norm(el.textContent)); // over-inclusive: any currency/% near digits
      } catch (_) { hit = /\d/.test(el.textContent); /* detector failed: mask anything with digits */ }
      if (!hit) continue;
      const nodes = [];
      const tw = el.ownerDocument.createTreeWalker(el, NF().SHOW_TEXT);
      let t;
      while ((t = tw.nextNode())) if (t.data.trim() && t.data !== C.MASK_TEXT) nodes.push(t);
      nodes.forEach((n, i) => {
        const original = n.data;
        n.data = i === 0 ? C.MASK_TEXT : '';
        track({ type: 'svg', node: n, original, masked: n.data, nodes: [n] });
      });
    }
  }

  // ---------------------------------------------------------------- walk

  function collect(root, texts, shadows, svgs, specials) {
    const nf = NF();
    const doc = root.ownerDocument || root;
    const tw = doc.createTreeWalker(root, nf.SHOW_ELEMENT | nf.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 3) return nf.FILTER_ACCEPT;
        const tag = n.tagName.toUpperCase();
        if (svgs && tag === SVG_TAG) { svgs.push(n); return nf.FILTER_REJECT; }
        if (tag === TEXTAREA) { specials.push(n); return nf.FILTER_REJECT; }
        if (isEditable(n) && !isOurs(n)) { specials.push(n); return nf.FILTER_REJECT; }
        if (SKIP.has(n.tagName.toUpperCase()) || isOurs(n) || isEditable(n) || isIntact(n)) return nf.FILTER_REJECT;
        if (n.shadowRoot) shadows.push(n.shadowRoot);
        return nf.FILTER_SKIP;
      },
    });
    if (root.nodeType === 1 && root.shadowRoot) shadows.push(root.shadowRoot);
    if (root.nodeType === 1 && root.tagName.toUpperCase() === TEXTAREA) { specials.push(root); return; }
    let n;
    while ((n = tw.nextNode())) texts.push(n);
  }

  function handleSpecial(el) {
    if (el.tagName.toUpperCase() === TEXTAREA) maskTextarea(el);
    else blurEditable(el);
  }

  // Root sits inside something the walker never enters: svg -> mask its text; textarea -> value; editable host.
  function processSkippedRoot(root) {
    const el = root.nodeType === 1 ? root : root.parentNode;
    if (!el || el.nodeType !== 1) return;
    for (let e = el; e && e.nodeType === 1; e = e.parentNode) if (isOurs(e)) return;
    const ta = el.closest ? el.closest('textarea') : null;
    if (ta) { maskTextarea(ta); return; }
    const svg = el.closest ? el.closest('svg') : null;
    if (svg) {
      if (!inSkippedContext(svg.parentNode || svg)) maskSvg(svg);
      return;
    }
    const host = editingHost(el);
    if (host && !inSkippedContext(host.parentNode || host)) blurEditable(host);
  }

  function processSubtree(root, siteCfg) {
    if (siteCfg) lastCfg = siteCfg;
    const cfg = siteCfg || lastCfg || {};
    if (!root) return;
    revealed = false;
    try {
      walkSubtree(root, cfg);
    } catch (e) {
      // the walk itself failed: never leave the subtree unprocessed
      errors++;
      fatal = true;
      brutePass(root);
    }
  }

  function walkSubtree(root, cfg) {
    if (root.nodeType === 9) root = root.body || root.documentElement;
    if (!root || !root.parentNode && root.nodeType === 3) return;
    const doc = root.ownerDocument || root;
    detOpts = { dollarForeign: !!(cfg.currency && cfg.currency !== 'USD') || pageForeignDollar(doc) };
    if (root.nodeType !== 11 && inSkippedContext(root)) {
      processSkippedRoot(root);
      return;
    }
    if (root.nodeType === 1 && isIntact(root)) return;
    styleCache = new Map();
    pseudoCache = new Map();
    try { applySelectors(root, cfg); } catch (e) { errors++; }
    const texts = [];
    const shadows = [];
    const svgs = [];
    const specials = [];
    if (root.nodeType === 3) texts.push(root);
    else collect(root, texts, shadows, svgs, specials); // a throw here is fatal for this root (brute pass)
    for (const svg of svgs) {
      try { maskSvg(svg); } catch (e) { errors++; }
    }
    for (const sp of specials) {
      try { handleSpecial(sp); } catch (e) { errors++; }
    }
    const container = root.nodeType === 3 ? null : root;
    for (const t of texts) {
      try {
        if (!t.parentNode || (container && !container.contains(t)) || inSkippedContext(t)) continue;
        handleText(t);
      } catch (e) {
        errors++;
        try { if (t.parentNode && !inSkippedContext(t)) maskWholeText(t); } catch (_) { /* give up on this node */ }
      }
    }
    for (const sr of shadows) {
      shadowRoots.add(sr);
      try { walkSubtree(sr, cfg); } catch (e) { errors++; fatal = true; brutePass(sr); }
    }
  }

  // Last resort when the structured walk threw: every text node under root that looks like a price becomes
  // "•••" in place (data rewrite, restorable through an svg-type record). No pills, no context.
  function brutePass(root) {
    try {
      if (root.nodeType === 9) root = root.body || root.documentElement;
      if (!root) return;
      const doc = root.ownerDocument || root;
      const list = [];
      if (root.nodeType === 3) list.push(root);
      else {
        const tw = doc.createTreeWalker(root, NF().SHOW_TEXT);
        let n;
        while ((n = tw.nextNode())) list.push(n);
      }
      for (const n of list) {
        try {
          const p = n.parentNode;
          if (!p || (p.nodeType === 1 && (isOurs(p) || /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(p.tagName)))) continue;
          let hit;
          try { hit = GM.detect.looksLikePrice(n.data); } catch (_) { hit = /\d/.test(n.data); }
          if (!hit || n.data === C.MASK_TEXT) continue;
          const original = n.data;
          n.data = C.MASK_TEXT;
          track({ type: 'svg', node: n, original, masked: n.data, nodes: [n] });
        } catch (_) { errors++; }
      }
    } catch (_) { errors++; }
  }

  // ---------------------------------------------------------------- reveal / remask / stats

  function revealAll() {
    const list = Array.from(records).reverse();
    for (const r of list) {
      try { restore(r); } catch (_) { errors++; }
    }
    records.clear();
    revealed = true;
  }

  function remaskAll() {
    if (typeof document !== 'undefined' && document) processSubtree(document, lastCfg);
    for (const sr of Array.from(shadowRoots)) {
      if (sr.host && sr.host.isConnected) processSubtree(sr, lastCfg);
      else shadowRoots.delete(sr);
    }
  }

  function reset() {
    records.clear();
    taOrig = new WeakMap();
    userUnlocked = new WeakSet();
    armedUntil = 0;
    armedHost = null;
    shadowRoots.clear();
    errors = 0;
    added = 0;
    fatal = false;
    pseudoRules = null;
  }

  function stats() {
    prune();
    let pills = 0;
    let masks = 0;
    for (const r of records) {
      for (const x of r.nodes) {
        if (x.nodeType !== 1 || !x.parentNode) continue;
        if (x.classList.contains(C.CLS_PILL)) pills++;
        else if (x.classList.contains(C.CLS_MASK)) masks++;
      }
    }
    return { pills, masks, errors, fatal };
  }

  // Tier 8 dimming: dim cards whose main price is over budget. enabled=false removes dimming.
  function dimCards(root, siteCfg, enabled) {
    const cfg = siteCfg || lastCfg || {};
    if (!cfg.cardSelector) return;
    const scope = root && root.nodeType === 9 ? root : root || (typeof document !== 'undefined' ? document : null);
    if (!scope || !scope.querySelectorAll) return;
    let cards;
    try { cards = scope.querySelectorAll(cfg.cardSelector); } catch (_) { return; }
    const pillSel = '.' + C.CLS_PILL;
    cards.forEach((card) => {
      let over = false;
      if (enabled) {
        let pill = null;
        if (cfg.cardPriceSelector) {
          try {
            const p = card.querySelector(cfg.cardPriceSelector);
            if (p) pill = p.matches(pillSel) ? p : p.querySelector(pillSel);
          } catch (_) { pill = null; }
        }
        if (!pill) pill = card.querySelector(pillSel);
        over = !!(pill && pill.classList.contains(C.CLS_OVER));
      }
      card.classList.toggle(C.CLS_DIM, over);
    });
  }

  // Original text of a readonly/disabled textarea we masked ({orig, masked}) or null; used by attrs.js's
  // formdata restore so submitted data is never our label.
  function originalValue(el) {
    const r = el ? taOrig.get(el) : null;
    return r ? { orig: r.orig, masked: r.masked } : null;
  }
  // Tests only: jsdom cannot create trusted events.
  function setTrustForTests(fn) { trusted = typeof fn === 'function' ? fn : (ev) => !!(ev && ev.isTrusted); }

  GM.mask = { processSubtree, revealAll, remaskAll, reset, stats, dimCards, originalValue, setTrustForTests };
})();
