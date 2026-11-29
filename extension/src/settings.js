// Settings + passcode. Env-agnostic: content script, popup page, service worker.
// Storage: chrome.storage.sync. Passcode is only ever stored as salted SHA-256 hex.
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});
  const C = GM.C;
  const K = C.STORAGE_KEYS;

  const area = () => chrome.storage.sync;
  const storableKeys = [K.ENABLED, K.SITE_OFF, K.DIM_OVER_BUDGET, K.PASS_HASH, K.PASS_SALT];

  function withDefaults(raw) {
    const s = Object.assign({}, C.DEFAULTS, raw || {});
    s.enabled = s.enabled !== false; // default ON; only an explicit false turns off
    s.siteOff = s.siteOff && typeof s.siteOff === 'object' ? s.siteOff : {};
    s.dimOverBudget = s.dimOverBudget !== false;
    s.passHash = typeof s.passHash === 'string' ? s.passHash : '';
    s.passSalt = typeof s.passSalt === 'string' ? s.passSalt : '';
    return s;
  }

  async function loadNow() {
    try {
      return withDefaults(await area().get(storableKeys));
    } catch (e) {
      return withDefaults(null); // fail safe: defaults are ON
    }
  }

  // opts.timeoutMs (content script only): a hung storage resolves to defaults (masking ON) after the timeout,
  // flagged `timedOut`, with the real result still arriving later through `late`. Without opts there is no
  // timeout, so the popup's passcode checks never run against made-up defaults.
  function load(opts) {
    const ms = opts && opts.timeoutMs;
    const real = loadNow();
    if (!(ms > 0)) return real;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const d = withDefaults(null);
        Object.defineProperty(d, 'timedOut', { value: true });
        Object.defineProperty(d, 'late', { value: real });
        resolve(d);
      }, ms);
      real.then((s) => { clearTimeout(timer); resolve(s); });
    });
  }

  async function save(patch) {
    const clean = {};
    for (const k of storableKeys) if (patch && k in patch) clean[k] = patch[k];
    await area().set(clean);
  }

  // Active unless globally disabled or this host is turned off.
  function isActiveFor(hostname, s) {
    s = s || withDefaults(null);
    if (!s.enabled) return false;
    return !(hostname && s.siteOff && s.siteOff[hostname] === true);
  }

  // cb(newSettings) fires when sync storage changes. Returns an unsubscribe function.
  function onChange(cb) {
    const listener = (changes, areaName) => {
      if (areaName !== 'sync') return;
      if (!storableKeys.some((k) => k in changes)) return;
      load().then(cb);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  // ---- passcode ----
  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

  async function hashWith(saltHex, pass) {
    const data = new TextEncoder().encode(saltHex + String(pass));
    return toHex(await crypto.subtle.digest(C.HASH_ALGO, data));
  }

  async function hasPasscode() {
    const s = await load();
    return !!(s.passHash && s.passSalt);
  }

  async function setPasscode(pass) {
    if (typeof pass !== 'string' || !pass) throw new Error('Passcode must be a non-empty string');
    const salt = toHex(crypto.getRandomValues(new Uint8Array(C.SALT_BYTES)));
    await save({ [K.PASS_SALT]: salt, [K.PASS_HASH]: await hashWith(salt, pass) });
  }

  // Compare without early exit on first differing char.
  function safeEqual(a, b) {
    let diff = a.length ^ b.length;
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return diff === 0;
  }

  async function verifyPasscode(pass) {
    const s = await load();
    if (!s.passHash || !s.passSalt || typeof pass !== 'string') return false;
    return safeEqual(await hashWith(s.passSalt, pass), s.passHash);
  }

  GM.settings = { load, save, isActiveFor, onChange, hasPasscode, setPasscode, verifyPasscode };
})();
