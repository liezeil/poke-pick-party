// Logic-level tests for popup.js helpers and background.js Alt+P / badge. No real chrome APIs.
const assert = require('node:assert');
const path = require('path');
const root = path.join(__dirname, '..');
const req = (f) => require(path.join(root, f));

// ---- minimal chrome stub ----
const sync = {};
const session = {};
const calls = { badge: [], color: [], title: [], openPopup: 0, windows: [] };
let statusReply = null;
const listeners = { msg: [], cmd: [], act: [], upd: [], store: [] };
globalThis.chrome = {
  runtime: { lastError: undefined, onMessage: { addListener: (f) => listeners.msg.push(f) }, getURL: (p) => 'chrome-extension://x/' + p },
  storage: {
    sync: { get: async (keys) => Object.fromEntries(keys.filter((k) => k in sync).map((k) => [k, sync[k]])), set: async (o) => Object.assign(sync, o) },
    session: { set: async (o) => Object.assign(session, o), get: async () => ({ ...session }), remove: async () => {} },
    onChanged: { addListener: (f) => listeners.store.push(f), removeListener() {} },
  },
  tabs: {
    query: async () => [{ id: 7 }],
    sendMessage: (_id, _msg, _opts, cb) => setTimeout(() => cb(statusReply), 0),
    onActivated: { addListener: (f) => listeners.act.push(f) },
    onUpdated: { addListener: (f) => listeners.upd.push(f) },
  },
  action: {
    setBadgeText: (o, cb) => { calls.badge.push(o.text); cb && cb(); },
    setBadgeBackgroundColor: (o, cb) => { calls.color.push(o.color); cb && cb(); },
    setTitle: (o, cb) => { calls.title.push(o.title); cb && cb(); },
    openPopup: async () => { calls.openPopup++; throw new Error('no window'); },
  },
  windows: { create: async (o) => calls.windows.push(o) },
  commands: { onCommand: { addListener: (f) => listeners.cmd.push(f) } },
};
globalThis.importScripts = (...files) => files.forEach(req);

req('src/consts.js');
req('src/settings.js');
req('popup/popup.js'); // must not touch DOM in Node
req('tiers.js');
const GM = globalThis.GM;
const P = GM.popupLogic;
assert.ok(P, 'GM.popupLogic exported');

(async () => {
  // legend built from GM.TIERS
  const lines = P.legendLines(GM.TIERS);
  assert.strictEqual(lines.length, GM.TIERS.tiers.length);
  assert.strictEqual(lines[0], 'Tier 1 = under $50');
  assert.strictEqual(lines[1], 'Tier 2 = $50 to under $100');
  assert.strictEqual(lines[lines.length - 1], 'Over budget = $650 and up');
  assert.deepStrictEqual(P.legendLines(null), []);

  // passcode validation
  assert.ok(P.validateNewPasscode('abc', 'abc'));
  assert.ok(P.validateNewPasscode('abcd', 'abce'));
  assert.strictEqual(P.validateNewPasscode('abcd', 'abcd'), '');

  // status line
  const s = { enabled: true, siteOff: {}, dimOverBudget: true };
  assert.strictEqual(P.statusText(null, s).text, 'Not available on this page');
  assert.strictEqual(P.statusText({ host: 'a.com', pills: 10, masks: 2 }, s).text, 'Masking ON · 12 prices hidden on a.com');
  assert.ok(P.statusText({ host: 'a.com' }, { ...s, enabled: false }).off);
  assert.ok(P.statusText({ host: 'a.com' }, { ...s, siteOff: { 'a.com': true } }).off);

  // pending TTL
  assert.ok(P.pendingIsFresh('disable', 1000, 2000));
  assert.ok(!P.pendingIsFresh('disable', 0, P.L.PENDING_TTL_MS + 1));
  assert.ok(!P.pendingIsFresh('enable', 1000, 2000));

  // ---- background ----
  req('background.js');
  const BG = GM.background;

  // report -> badge (top frame only)
  listeners.msg[0]({ type: GM.C.MSG.REPORT, active: false }, { tab: { id: 1 }, frameId: 0 });
  assert.strictEqual(calls.badge.pop(), 'OFF');
  assert.strictEqual(calls.title.pop(), GM.C.BADGE.OFF_TITLE);
  listeners.msg[0]({ type: GM.C.MSG.REPORT, active: true, peeking: true }, { tab: { id: 1 }, frameId: 0 });
  assert.strictEqual(calls.badge.pop(), 'PEEK');
  const before = calls.badge.length;
  listeners.msg[0]({ type: GM.C.MSG.REPORT, active: false }, { tab: { id: 1 }, frameId: 3 });
  assert.strictEqual(calls.badge.length, before, 'iframe reports ignored');

  // no content script -> badge cleared
  statusReply = null;
  await BG.recompute(7);
  assert.strictEqual(calls.badge.pop(), '');

  // Alt+P while ON -> pending disable + fallback window, nothing saved
  statusReply = { host: 'shop.com', active: true };
  await BG.onToggleCommand();
  assert.strictEqual(session.pendingAction, 'disable');
  assert.strictEqual(calls.openPopup, 1);
  assert.strictEqual(calls.windows.length, 1);
  assert.match(calls.windows[0].url, /popup\/popup\.html\?mode=unlock&tab=7$/);
  assert.strictEqual(sync.enabled, undefined);

  // Alt+P while site OFF -> enable immediately and clear siteOff for host
  sync.siteOff = { 'shop.com': true, 'other.com': true };
  await BG.onToggleCommand();
  assert.strictEqual(sync.enabled, true);
  assert.deepStrictEqual(sync.siteOff, { 'other.com': true });

  console.log('popup.test.js: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
