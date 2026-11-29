// Price detection: normalization, regexes, parsing. PURE: no DOM, no tier ranges.
// Prime directive: anything price-like that we cannot confidently read as a plain USD price
// comes back as kind:'mask' so the caller shows "•••".
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});

  // TODO(orchestrator): move to consts.js
  const CTX_WINDOW = 32; // chars of same-string context inspected before/after a match

  // ---------------------------------------------------------------- normalization

  const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD\u180E]/; // ZWSP/ZWNJ/ZWJ/word-joiner/BOM/soft-hyphen/MVS
  const SPACE_LIKE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/; // NBSP, en/em/thin/hair, narrow NBSP, ideographic
  const FULLWIDTH_EXTRA = { '\uFFE0': '\u00A2', '\uFFE1': '\u00A3', '\uFFE5': '\u00A5', '\uFFE6': '\u20A9', '\uFE69': '$', '\u2212': '-' };

  // Returns normalized string plus map[i] = index in the original string of normalized char i.
  // map[n.length] = original length (so end offsets map cleanly).
  // Whitespace runs (templated markup: "$\n      68.00") collapse to ONE char: "\n" if the run holds a line
  // break (kept as a hard context break), else " ". The map points at the first char of the run.
  function normMap(str) {
    const s = String(str == null ? '' : str);
    let out = '';
    const map = [];
    let inWs = false;
    for (let i = 0; i < s.length; i++) {
      let ch = s[i];
      if (ZERO_WIDTH.test(ch)) continue;
      const c = ch.charCodeAt(0);
      if (SPACE_LIKE.test(ch) || ch === '\t' || ch === '\f' || ch === '\v') ch = ' ';
      else if (c >= 0xff01 && c <= 0xff5e) ch = String.fromCharCode(c - 0xfee0); // fullwidth ASCII block -> ASCII
      else if (FULLWIDTH_EXTRA[ch]) ch = FULLWIDTH_EXTRA[ch];
      if (ch === '\r') ch = '\n';
      if (ch === ' ' || ch === '\n') {
        if (inWs) {
          if (ch === '\n' && out[out.length - 1] === ' ') out = out.slice(0, -1) + '\n';
          continue;
        }
        inWs = true;
      } else inWs = false;
      out += ch;
      map.push(i);
    }
    map.push(s.length);
    return { n: out, map };
  }

  function normalize(str) {
    return normMap(str).n;
  }

  // ---------------------------------------------------------------- vocab

  // ISO-ish codes that are NOT USD. Uppercase only, matched case-sensitively with letter boundaries.
  const FOREIGN_CODES = [
    'EUR', 'GBP', 'JPY', 'CNY', 'RMB', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'MXN', 'INR', 'KRW', 'CHF', 'SEK',
    'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'BRL', 'ZAR', 'RUB', 'TRY', 'ILS', 'AED', 'SAR', 'THB', 'PHP', 'IDR',
    'MYR', 'VND', 'TWD', 'NTD', 'ARS', 'CLP', 'COP', 'PEN', 'UAH', 'RON', 'BGN', 'ISK', 'EGP', 'NGN', 'KES',
    'PKR', 'BDT', 'LKR', 'QAR', 'KWD', 'BHD', 'OMR', 'JOD', 'MAD', 'TND', 'XAF', 'XOF', 'JMD', 'TTD', 'BBD',
  ].join('|');
  // Non-dollar currency symbols: cent-less pound/currency/yen, the whole Currency Symbols block
  // (U+20A0..U+20CF: € ₹ ₩ ₽ ₺ ₪ ₫ ₱ ₦ ₴ ...), Thai baht, Khmer riel, Rial sign.
  const FSYM = '\u00A3\u00A4\u00A5\u20A0-\u20CF\u0E3F\u17DB\uFDFC';
  // Currency words written before an amount (Rs 500, kr 99, CHF 20, S/. 30 ...).
  const FWORD_PRE = 'Rs|kr|z\u0142|K\u010D|Ft|RM|Rp|lei|CHF|Fr|S/';
  // Case-insensitive helper for building case-insensitive pieces inside a case-sensitive regex.
  const ci = (w) => w.replace(/[a-z]/gi, (ch) => '[' + ch.toLowerCase() + ch.toUpperCase() + ']');
  const FWORD_POST = ['kr', 'z\u0142', 'K\u010D', 'Ft', 'lei', 'euros?', 'yen', 'rupees?', 'pesos?', 'reais', 'francs?',
    'yuan', 'rubles?', 'roubles?', 'lira', 'lire', 'kronor', 'kroner', 'krona', 'zloty', 'zlotys', 'baht',
    'ringgit', 'dirhams?', 'riyals?', 'shekels?', 'rand'].map(ci).join('|');
  const FDOLLAR_NAT = ['canadian', 'australian', 'aussie', 'hong kong', 'singapore(?:an)?', 'new zealand',
    'mexican', 'taiwan(?:ese)?', 'new taiwan', 'jamaican', 'bahamian', 'barbadian', 'belize', 'fiji(?:an)?',
    'liberian', 'namibian', 'zimbabwe(?:an)?', 'brunei', 'guyanese', 'trinidad(?:ian)?', 'eastern caribbean',
    'cayman(?: islands)?', 'bermudian', 'hk', 'nz', 'aud?', 'cad?', 'sg'].map(ci).join('|');

  // A loose number: digit run with , and . inside, ending in a digit; or ".99". Strictly validated later.
  const NUM = '(?:\\d[\\d,.]*\\d|\\d|\\.\\d+)';
  // Magnitude suffix like $1.2K / $3M / $2 million: always unparseable (mask).
  // Single letters must not be followed by another letter ("$12 mo" is not "M").
  const MAG = '(?:[kKmMbB](?![A-Za-z])|\\s?(?:' + ci('thousand') + '|' + ci('million') + '|' + ci('billion') + '|' + ci('mil') + '|bn|mm)(?![A-Za-z]))';

  // Currency marker BEFORE the amount.
  //   dl:   up to 3 UPPERCASE letters glued to "$" (US$, C$, CA$, A$, AU$, HK$, NZ$, S$, MX$, R$...),
  //         not preceded by another letter (so "only$5" is plain "$").
  //   dsp:  "US $475" / "USD $475" (space between code and $).
  //   code: ISO code (USD or foreign) as a standalone uppercase word, optional "." ("USD 475", "EUR 12").
  //   sym:  any non-dollar currency symbol (€, £, ¥, ₹ ...).
  //   word: currency words such as "Rs." or "kr".
  // Then up to 2 spaces, an optional minus ("$-20.00" refund/discount -> savings), the number, optional magnitude, optional trailing code ("$12 CAD", "$12 USD").
  const RX_PRE = new RegExp(
    '(?:(?<![A-Za-z])(?<dl>[A-Z]{1,3})\\$' +
      '|(?<![A-Za-z])(?<dsp>US|USD)\\s\\$' +
      '|\\$' +
      '|(?<![A-Za-z])(?<code>USD|' + FOREIGN_CODES + ')(?![A-Za-z])\\.?' +
      '|(?<sym>[' + FSYM + '])' +
      '|(?<![A-Za-z])(?<word>' + FWORD_PRE + ')\\.?)' +
      '\\s{0,2}(?<neg>-\\s?)?(?<num>' + NUM + ')(?<mag>' + MAG + ')?' +
      '(?:\\s?(?<tcode>USD|' + FOREIGN_CODES + ')(?![A-Za-z]))?',
    'g'
  );

  // Currency marker AFTER the amount ("68,00 $" foreign, "475 USD", "12.99 dollars", "99¢", "12,99 €", "100 EUR", "5 Canadian dollars").
  // The number must not be glued to a preceding word char, "." or "," or "$" (those belong to other tokens).
  const RX_POST = new RegExp(
    '(?<![\\w.,$])(?<num>\\d[\\d,.]*\\d|\\d)(?<mag>' + MAG + ')?\\s{0,2}' +
      '(?:(?<fdol>(?:' + FDOLLAR_NAT + ')\\s+' + ci('dollars') + '?)' + // nationality + dollars => foreign
      '|(?<usd>USD(?![A-Za-z])|US\\$|(?:US|U\\.S\\.|' + ci('american') + ')\\s+' + ci('dollar') + 's?(?![A-Za-z])|(?<pdol>' + ci('dollar') + 's?(?![A-Za-z])|' + ci('bucks') + '(?![A-Za-z])))' +
      // Suffix "$" (fr-CA / lululemon.ca/fr "68,00 $", "128 CA$"): never US style -> foreign. Not when a
      // number follows ("Qty 2 $34": that "$" is the prefix of the next price).
      '|(?<sdol>(?:[A-Z]{1,3})?\\$(?!\\s?[-\\d.]))' +
      '|(?<cents>\u00A2|' + ci('cent') + 's?(?![A-Za-z]))' +
      '|(?<fsym>[' + FSYM + '])' +
      '|(?<fcode>(?:' + FOREIGN_CODES + ')(?![A-Za-z]))' +
      '|(?<fword>(?:' + FWORD_POST + ')(?![A-Za-z])))',
    'g'
  );

  // Percent discounts: optional leading minus, 1-3 digit percentage, optional "off/savings/..." word.
  const RX_PCT = /(?<![\w.])(?<neg>-\s?)?\d{1,3}(?:[.,]\d+)?\s?%(?<word>\s?(?:off|savings?|saved|discount|less|cheaper|lower|reduction)\b)?/gi;
  // Context before a bare percentage that makes it a discount ("Save 30%", "up to 40%", "Extra 20%", "-30%").
  const RX_PCT_BEFORE = /\b(?:save|saving|savings|extra|up\s+to|discount|off|sale|deal|apr|interest|reduced|markdown|coupon|promo|code|get|take|enjoy|clearance)\b|-\s*$/i;

  // Separator between two ends of a range: hyphen/en dash/em dash/figure dash/tilde/"to"/"thru".
  const RX_RANGE_SEP = /^\s*(?:-|\u2010|\u2011|\u2012|\u2013|\u2014|\u2015|~|to|thru|through)\s*/i;
  // Bare upper bound after a currency-prefixed low end: "$68-98". Must not be a percentage or glued to letters.
  const RX_RANGE_BARE = /^(\d[\d,.]*\d|\d)(?![\d%A-Za-z])(?!\s?%)/;

  // ---- context rules. Order = precedence of the reported reason.
  // Anywhere in the same string: installment providers / phrases, gift cards, price matching.
  const GLOBAL_RULES = [
    ['installment', /\b(?:affirm|klarna|afterpay|after\s*pay|sezzle|zip\s*pay|quadpay|pay\s+in\s+\d|interest[\s-]*free|installments?|instalments?|payments?\s+of|as\s+low\s+as|per\s+month|a\s+month|monthly\s+payments?|financing|\d+\s*months?\s+(?:special\s+)?financing)\b|\/\s*mo(?:nth)?\b|\b0%\s*apr/i],
    ['giftcard', /\b(?:gift\s*cards?|e-?gift(?:\s*cards?)?|gift\s*certificates?)\b/i],
    ['price-match', /\bprice[\s-]*(?:match|adjust|protect)/i],
  ];
  // In the CTX_WINDOW chars before the match (bounded by the previous match).
  const BEFORE_RULES = [
    ['installment', /\b(?:payments?|installments?|instalments?|as\s+low\s+as|per\s+month|monthly|pay\s+in\s+\d|pay\s+over|financ(?:e|ing)|apr|bi-?weekly)\b|(?<!\b(?:qty|quantity)\.?\s*:?\s*)\b\d+\s*[x\u00D7]\s*$/i],
    ['giftcard', /\b(?:gift\s*cards?|e-?gift|gift\s*certificates?|denominations?|card\s+value)\b/i],
    ['compare-at', /\b(?:was|were|reg(?:ular)?|orig(?:inal(?:ly)?)?|compare(?:d)?(?:\s+(?:at|to))?|list(?:\s+price)?|msrp|rrp|srp|retail(?:\s+price)?|typical(?:\s+price)?|value|old\s+price|strike(?:through)?|other\s+sellers?)\b/i],
    ['savings', /\b(?:save|saving|savings|saved|discount(?:ed)?|rebate|cash\s*back|credit|coupon|promo|reward|bonus|extra|markdown|reduced\s+by|price\s+drop|dropped)\b|\b\d+\s*(?:for|\/)\s*$|\b(?:get|gets|earn|earns|receive|receives)\s+(?:an?\s+)?$/i],
    ['shipping', /\b(?:ship(?:s|ped|ping)?|deliver(?:y|ed|s)?|freight|postage|handling|s&h)\b/i],
    ['tax', /\b(?:tax(?:es)?|vat|gst|hst|pst|duty|duties)\b/i],
    ['fee', /\b(?:fees?|surcharge|deposit|restocking|service\s+charge|processing)\b/i],
    ['price-match', /\bprice[\s-]*(?:match|adjust|protect|guarantee)/i],
    ['threshold', /\b(?:over|under|above|below|up\s+to|upto|less\s+than|more\s+than|at\s+least|min(?:imum)?|max(?:imum)?|spend|budget|within|between|threshold)\b|[<>\u2264\u2265]\s*$/i],
  ];
  // In the CTX_WINDOW chars after the match (bounded by the next match). Anchored at the match end.
  const AFTER_RULES = [
    // "/mo", "per month", "a month", "x 4", "with Affirm", "for 12 months"
    ['installment', /^\s*(?:\/|per\s|a\s|each\s|every\s)\s*(?:mo|mos|month|months|yr|year|wk|week|weeks|day|biweekly|pay\s*period)\b|^\s*[x\u00D7]\s*\d|^\s*(?:monthly|mo\.)|^\s*(?:today\s+)?(?:with|by|via|through|using)\s+(?:affirm|klarna|afterpay|sezzle|zip|paypal|shop\s*pay)|^\s*(?:for|over)\s+\d+\s+(?:months?|payments?|weeks?)/i],
    ['savings', /^\s*(?:off|in\s+savings|savings|saved|discount|less|rebate|back|cash\s*back|credit|reward|bonus|coupon|instant\s+savings)\b/i],
    ['compare-at', /^\s*(?:value|msrp|retail|list|rrp|srp|compare)\b/i],
    ['giftcard', /^\s*(?:gift\s*cards?|e-?gift|gift\s*certificates?|store\s+credit)\b/i],
    ['shipping', /^\s*(?:shipping|delivery|s&h|postage|freight|handling)\b/i],
    ['tax', /^\s*(?:tax|taxes|vat|gst)\b/i],
    ['fee', /^\s*(?:fees?|surcharge|deposit)\b/i],
    // "$100+" (glued plus, not "+ tax"/"+ $5"), "$50 and under", "$25 or less", "$75 minimum"
    ['threshold', /^\+(?!\s*(?:\$|\d|tax|shipping|s&h|fees?|delivery))|^\s*(?:and|&|or)\s+(?:under|up|below|above|over|less|more|higher|lower)\b|^\s*(?:max|min|minimum|maximum|threshold)\b/i],
    // Unit prices ("$5.99/lb", "$0.25/count", "$3 per oz"): a tier label would mislead, so mask.
    ['unparseable', /^\s*(?:\/|per\s)\s*[a-z]/i],
  ];

  // Context chars that end a "sentence" for the purposes of the before/after windows.
  const RX_HARD_BREAK = /[\n\r|\u2022\u00B7]/;

  // Strict USD number formats: "1,299.00", "1299", "12.9", ".99". Anything else is unparseable.
  function parseUSD(numStr) {
    const s = numStr;
    // 1-3 digits then one or more ",ddd" groups, optional 1-2 decimals
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(s) || /^\d+(?:\.\d{1,2})?$/.test(s) || /^\.\d{1,2}$/.test(s)) {
      const v = parseFloat(s.replace(/,/g, ''));
      return Number.isFinite(v) && v >= 0 ? v : null;
    }
    return null;
  }

  // ---------------------------------------------------------------- scanning

  // opts.dollarForeign: the page's "$" is not USD (amazon.ca, lang=en-AU, og:price:currency=CAD ...): every
  // plain "$" / "dollars" amount is foreign. Explicit US$ / USD / "US dollars" stay USD.
  function collectAtoms(n, opts) {
    const dollarForeign = !!(opts && opts.dollarForeign);
    const atoms = [];
    let m;
    RX_PRE.lastIndex = 0;
    while ((m = RX_PRE.exec(n))) {
      const g = m.groups;
      let foreign = false;
      if (g.dl) foreign = !(g.dl === 'US' || g.dl === 'USD');
      else if (g.code) foreign = g.code !== 'USD';
      else if (g.sym || g.word) foreign = true;
      else if (!g.dsp && dollarForeign) foreign = true; // plain "$"
      if (g.tcode) foreign = g.tcode !== 'USD';
      atoms.push({ start: m.index, end: m.index + m[0].length, num: g.num, mag: !!g.mag, foreign, pre: true, cents: false, neg: !!g.neg });
    }
    RX_POST.lastIndex = 0;
    while ((m = RX_POST.exec(n))) {
      const g = m.groups;
      const foreign = !!(g.fdol || g.fsym || g.fcode || g.fword || g.sdol || (dollarForeign && (g.pdol || g.cents)));
      atoms.push({ start: m.index, end: m.index + m[0].length, num: g.num, mag: !!g.mag, foreign, pre: false, cents: !!g.cents });
    }
    atoms.sort((a, b) => a.start - b.start || b.end - a.end);
    const out = [];
    let last = -1;
    for (const a of atoms) {
      if (a.start >= last) {
        out.push(a);
        last = a.end;
      }
    }
    return out;
  }

  function atomValue(a) {
    if (a.foreign || a.mag) return null;
    if (a.cents) {
      if (!/^\d{1,3}$/.test(a.num)) return null;
      return parseInt(a.num, 10) / 100;
    }
    return parseUSD(a.num);
  }

  function windowBefore(n, start, floor) {
    let w = n.slice(Math.max(floor, start - CTX_WINDOW), start);
    for (let i = w.length - 1; i >= 0; i--) {
      if (RX_HARD_BREAK.test(w[i])) { w = w.slice(i + 1); break; }
    }
    return w;
  }
  function windowAfter(n, end, ceil) {
    let w = n.slice(end, Math.min(ceil, end + CTX_WINDOW));
    for (let i = 0; i < w.length; i++) {
      if (RX_HARD_BREAK.test(w[i])) { w = w.slice(0, i); break; }
    }
    return w;
  }

  function contextReason(n, start, end, floor, ceil, globalReason) {
    if (globalReason) return globalReason;
    // Glued minus right before the amount ("-$20", "(-$20)") = a discount line.
    if (start > 0 && n[start - 1] === '-' && (start === 1 || !/[0-9A-Za-z]/.test(n[start - 2]))) return 'savings';
    const before = windowBefore(n, start, floor);
    for (const [reason, rx] of BEFORE_RULES) if (rx.test(before)) return reason;
    const after = windowAfter(n, end, ceil);
    for (const [reason, rx] of AFTER_RULES) if (rx.test(after)) return reason;
    return null;
  }

  // Digit groups split by spaces around a separator inside ONE string ("$ 68 . 00", "$68 .99", "$68. 00"):
  // the spaces are dropped so the cents stay part of the price. A space AFTER the separator only glues exactly
  // two digits not followed by a word ("$98. 68 people" stays apart).
  const RX_GLUE = /\d +[.,] *(?=\d)|\d[.,] +(?=\d{2}(?!\d)(?! ?\p{L}))/gu;
  function glue(n, map) {
    RX_GLUE.lastIndex = 0;
    if (!RX_GLUE.test(n)) return { n, map };
    RX_GLUE.lastIndex = 0;
    const drop = new Set();
    let m;
    while ((m = RX_GLUE.exec(n))) {
      for (let i = m.index; i < m.index + m[0].length; i++) if (n[i] === ' ') drop.add(i);
    }
    let out = '';
    const map2 = [];
    for (let i = 0; i < n.length; i++) {
      if (drop.has(i)) continue;
      out += n[i];
      map2.push(map[i]);
    }
    map2.push(map[n.length]);
    return { n: out, map: map2 };
  }

  function scan(str, opts) {
    const raw = String(str == null ? '' : str);
    const nm = normMap(raw);
    if (!/\d/.test(nm.n)) return [];
    const { n, map } = glue(nm.n, nm.map);
    const atoms = collectAtoms(n, opts);

    // Widen atoms over digits the regex left behind so no digit of a price stays visible:
    //  - "$1 299" (space-grouped thousands) -> extend end, unparseable
    //  - "1 299 €" / "10-20 EUR" (suffix-currency atom with digits before it) -> extend start
    for (const a of atoms) {
      const tail = /^ \d{3}(?!\d)(?: \d{3}(?!\d))*/.exec(n.slice(a.end)); // space-separated 3-digit groups
      if (tail) { a.end += tail[0].length; a.bad = true; }
      if (!a.pre) {
        // digits (with spaces/dots) or "N-" / "N to " directly before a suffix-currency amount
        const head = /(?:\d[\d.,]*\s*(?:-|\u2013|\u2014|to)\s*|(?:\d{1,3}[ .])+)$/.exec(n.slice(0, a.start));
        if (head) { a.start -= head[0].length; a.bad = true; }
      }
    }
    // Re-resolve overlaps created by widening.
    const clean = [];
    for (const a of atoms) {
      const prev = clean[clean.length - 1];
      if (prev && a.start < prev.end) {
        prev.end = Math.max(prev.end, a.end);
        prev.bad = true;
        prev.foreign = prev.foreign || a.foreign;
      } else clean.push(a);
    }

    // Build matches, merging ranges.
    const raws = []; // {start,end,atoms:[a,b?], highBare?}
    for (let i = 0; i < clean.length; i++) {
      const a = clean[i];
      const rest = n.slice(a.end);
      const sep = RX_RANGE_SEP.exec(rest);
      if (sep) {
        const b = clean[i + 1];
        if (b && b.start === a.end + sep[0].length) {
          raws.push({ start: a.start, end: b.end, lo: a, hi: b });
          i++;
          continue;
        }
        if (a.pre && !(b && b.start < a.end + sep[0].length + 12)) {
          const bare = RX_RANGE_BARE.exec(rest.slice(sep[0].length));
          if (bare) {
            const hiEnd = a.end + sep[0].length + bare[0].length;
            raws.push({ start: a.start, end: hiEnd, lo: a, hi: { num: bare[1], foreign: a.foreign, mag: false, cents: false } });
            continue;
          }
        }
      }
      raws.push({ start: a.start, end: a.end, lo: a, hi: null });
    }

    // Percent-off spans that do not overlap money spans.
    const pcts = [];
    RX_PCT.lastIndex = 0;
    let pm;
    while ((pm = RX_PCT.exec(n))) {
      const s = pm.index;
      const e = s + pm[0].length;
      if (raws.some((r) => s < r.end && e > r.start)) continue;
      const before = windowBefore(n, s, 0);
      if (pm.groups.neg || pm.groups.word || RX_PCT_BEFORE.test(before)) pcts.push({ start: s, end: e, pct: true });
    }

    const all = raws.concat(pcts).sort((x, y) => x.start - y.start);
    let globalReason = null;
    for (const [reason, rx] of GLOBAL_RULES) if (rx.test(n)) { globalReason = reason; break; }

    const out = [];
    for (let i = 0; i < all.length; i++) {
      const r = all[i];
      const floor = i > 0 ? all[i - 1].end : 0;
      const ceil = i + 1 < all.length ? all[i + 1].start : n.length;
      const start = map[r.start];
      const end = map[r.end - 1] + 1;
      const base = { start, end, raw: raw.slice(start, end) };
      if (r.pct) {
        out.push(Object.assign(base, { kind: 'mask', reason: 'percent-off' }));
        continue;
      }
      const atomsOf = r.hi ? [r.lo, r.hi] : [r.lo];
      if (atomsOf.some((a) => a.foreign)) {
        out.push(Object.assign(base, { kind: 'mask', reason: 'foreign-currency' }));
        continue;
      }
      if (atomsOf.some((a) => a.neg)) {
        out.push(Object.assign(base, { kind: 'mask', reason: 'savings' })); // "$-20.00" refund / discount
        continue;
      }
      const ctx = contextReason(n, r.start, r.end, floor, ceil, globalReason);
      if (ctx) {
        out.push(Object.assign(base, { kind: 'mask', reason: ctx }));
        continue;
      }
      const lo = r.lo.bad ? null : atomValue(r.lo);
      if (!r.hi) {
        if (lo == null) out.push(Object.assign(base, { kind: 'mask', reason: 'unparseable' }));
        else out.push(Object.assign(base, { kind: 'price', amount: lo }));
        continue;
      }
      const hi = r.hi.bad ? null : atomValue(r.hi);
      if (lo == null || hi == null || hi < lo) out.push(Object.assign(base, { kind: 'mask', reason: 'unparseable' }));
      else out.push(Object.assign(base, { kind: 'range', low: lo, high: hi }));
    }
    return out;
  }

  // ---------------------------------------------------------------- cheap pre-filter

  const RX_DIGIT = /[0-9\uFF10-\uFF19]/;
  // Any currency symbol (incl. fullwidth/small $, ¢ £ ¤ ¥, Currency Symbols block, baht, riel, rial), percent,
  // or a currency-ish word. Deliberately over-inclusive.
  const RX_MARK_CI = /[$\uFF04\uFE69\u00A2-\u00A5\uFFE0\uFFE1\uFFE5\uFFE6\u20A0-\u20CF\u0E3F\u17DB\uFDFC%\uFF05]|dollar|bucks|cents?\b|euro|yen\b|rupee|peso|reais|franc|yuan|ruble|rouble|lira|kron|zloty|z\u0142|k\u010D|\brs\.?\s?\d|\bkr\b|\bft\b|\blei\b|\brm\s?\d|\brp\s?\d|\bfr\.\s?\d|baht|ringgit|dirham|riyal|shekel|\brand\b/i;
  const RX_MARK_CODE = /(?<![A-Za-z])[A-Z]{2,3}(?![a-z])/; // uppercase 2-3 letter code-ish token (USD, CHF, CA...)

  function looksLikePrice(str) {
    const s = String(str == null ? '' : str);
    if (!RX_DIGIT.test(s)) return false;
    return RX_MARK_CI.test(s) || RX_MARK_CODE.test(s);
  }

  // ---------------------------------------------------------------- split containers

  // Words that may surround a price inside one small price container without making it "not a price".
  const FILLER = new Set(('from starting starts start at now sale price prices only each ea our new special today just ' +
    'deal offer current total subtotal item items you your pay low as was reg regular orig original originally ' +
    'compare list msrp save off usd us dollars dollar per and to under over up or less more of with the a an for ' +
    'value retail typical sale was now is in cad aud eur gbp').split(/\s+/));

  // Joined text of a split-price container ("$ 68 . 00", "$68.99" after sup join, amazon "$68.00 $ 68 . 00").
  // Returns one scan-shaped match spanning the whole string, or null if the text is not a lone price.
  function containerText(str, opts) {
    const s = String(str == null ? '' : str);
    // Glue digit groups split across nodes: "68 . 00" -> "68.00", "1 ,299" -> "1,299".
    const n = normalize(s).replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2');
    const ms = scan(n, opts);
    if (!ms.length) return null;
    let left = '';
    let last = 0;
    for (const m of ms) {
      left += n.slice(last, m.start) + ' ';
      last = m.end;
    }
    left += n.slice(last);
    const words = left.match(/\p{L}+/gu) || [];
    for (const w of words) if (!FILLER.has(w.toLowerCase())) return null;
    const base = { start: 0, end: s.length, raw: s };
    // Stray digits next to a price (e.g. "$68 99" with cents in a non-sup node) -> cannot combine safely.
    if (/\d/.test(left)) return Object.assign(base, { kind: 'mask', reason: 'unparseable' });
    const masked = ms.find((m) => m.kind === 'mask');
    if (masked) return Object.assign(base, { kind: 'mask', reason: masked.reason });
    const first = ms[0];
    const same = ms.every((m) => m.kind === first.kind &&
      (first.kind === 'price' ? m.amount === first.amount : m.low === first.low && m.high === first.high));
    if (!same) return Object.assign(base, { kind: 'mask', reason: 'unparseable' });
    if (first.kind === 'price') return Object.assign(base, { kind: 'price', amount: first.amount });
    return Object.assign(base, { kind: 'range', low: first.low, high: first.high });
  }

  GM.detect = { normalize, looksLikePrice, scan, containerText };
})();
