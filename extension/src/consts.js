// All shared constants. Anything numeric or stringly-typed used across files lives here.
// Files are wrapped in an IIFE so top-level `const GM` never collides across classic scripts.
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  GM.C = Object.freeze({
    MASK_TEXT: '•••',
    PEEK_MS: 5000,
    DEBOUNCE_MS: 120,
    PREHIDE_MAX_MS: 4000,
    IDLE_TIMEOUT_MS: 300,

    // Attribute names (never carry price data)
    ATTR_STATE: 'data-gm-state',
    ATTR_DONE: 'data-gm-done',
    ATTR_PILL: 'data-gm-pill',
    ATTR_BLUR: 'data-gm-blur',
    ATTR_HIDE: 'data-gm-hide',

    // States of html[data-gm-state]
    STATE_PENDING: 'pending',
    STATE_READY: 'ready',
    STATE_OFF: 'off',
    STATE_FAILED: 'failed',

    // Class names
    CLS_PILL: 'gm-pill',
    CLS_MASK: 'gm-mask',
    CLS_OVER: 'gm-over',
    CLS_DIM: 'gm-dim',
    CLS_BLUR: 'gm-blur',
    CLS_HIDE: 'gm-hide',

    STORAGE_KEYS: Object.freeze({
      ENABLED: 'enabled',
      SITE_OFF: 'siteOff',
      DIM_OVER_BUDGET: 'dimOverBudget',
      PASS_HASH: 'passHash',
      PASS_SALT: 'passSalt',
      PENDING_ACTION: 'pendingAction', // chrome.storage.session
    }),

    DEFAULTS: Object.freeze({
      enabled: true,
      siteOff: Object.freeze({}),
      dimOverBudget: true,
      passHash: '',
      passSalt: '',
    }),

    MSG: Object.freeze({
      PEEK: 'gm:peek',
      STATUS: 'gm:status',
      REPORT: 'gm:report',
    }),

    SALT_BYTES: 16,
    HASH_ALGO: 'SHA-256',

    BADGE: Object.freeze({
      ON_TEXT: 'ON',
      OFF_TEXT: 'OFF',
      ON_COLOR: '#1a7f37',
      OFF_COLOR: '#d1242f',
      OFF_TITLE: 'MASKING OFF',
      ON_TITLE: 'Gift Mask: masking on',
    }),

    // Elements never scanned for prices (uppercase tag names). PRE/CODE render text and are scanned like any
    // text. TEXTAREA is not listed so the observer queues it; mask.js never inserts into one and masks only
    // readonly/disabled textareas through their value.
    SKIP_TAGS: Object.freeze(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'HEAD', 'IFRAME']),

    // Price-ish elements: a bare amount ("68.00") inside one is masked even with no currency mark in the DOM.
    PRICEISH_SEL: '[class*="price" i], [itemprop*="price" i], [data-price], .money',
    // Region subtags (html lang "en-CA", URL "/en-au/") where a bare "$" is not USD.
    NON_USD_DOLLAR_REGIONS: Object.freeze(['CA', 'AU', 'NZ', 'MX', 'SG', 'HK', 'TW', 'AR', 'CL', 'CO', 'UY', 'DO', 'CU',
      'JM', 'BS', 'BB', 'BZ', 'BM', 'KY', 'FJ', 'LR', 'NA', 'GY', 'SR', 'TT', 'BN', 'KI', 'TV', 'NR', 'SB', 'CV', 'NI', 'BR']),

    // A price-ish element whose whole text is at most this long is a price display: any bare number in it
    // (whole dollars "68", currency drawn by an icon/SVG) is masked, and the observer holds digit additions in it.
    PRICEISH_SHORT_TEXT: 40,
    // Dollar-country ccTLDs (hostname suffix): a bare "$" there is not USD unless a site block says otherwise.
    // Bare ".co" (generic startup TLD) and ".tv"/".fm" (vanity TLDs) are deliberately not listed.
    DOLLAR_CCTLDS: Object.freeze({
      ca: 'CAD', au: 'AUD', 'com.au': 'AUD', nz: 'NZD', 'co.nz': 'NZD', mx: 'MXN', 'com.mx': 'MXN',
      sg: 'SGD', 'com.sg': 'SGD', hk: 'HKD', 'com.hk': 'HKD', tw: 'TWD', 'com.tw': 'TWD', 'com.ar': 'ARS',
      cl: 'CLP', 'com.co': 'COP', 'com.uy': 'UYU', 'com.do': 'DOP', jm: 'JMD', bs: 'BSD', bb: 'BBD', bz: 'BZD',
      tt: 'TTD', 'co.tt': 'TTD', fj: 'FJD', 'com.br': 'BRL', 'com.na': 'NAD', gy: 'GYD', 'com.bn': 'BND',
    }),
    // JSON-LD page-currency scan bounds (script[type="application/ld+json"]).
    JSONLD_MAX_SCRIPTS: 12,
    JSONLD_MAX_CHARS: 200000,
    JSONLD_MAX_NODES: 5000,

    MAX_TEXT_LEN: 2000, // text nodes longer than this are not regex-scanned in one go
    MAX_QUEUE: 500, // observer queue cap before collapsing to document
    MAX_SPLIT_DEPTH: 4,
  });
})();
