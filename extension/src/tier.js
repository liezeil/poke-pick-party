// amount -> tier label. Thin wrapper over generated tiers.js; no ranges are defined here.
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});

  function info(amount) {
    if (typeof GM.tierForPrice !== 'function') return null;
    return GM.tierForPrice(amount);
  }
  function label(amount) {
    const i = info(amount);
    return i ? i.label : null;
  }
  function isOverBudget(amount) {
    const i = info(amount);
    return !!(i && i.overBudget);
  }
  function rangeLabel(lo, hi) {
    const a = info(lo);
    const b = info(hi);
    if (!a || !b) return null;
    if (a.tier === b.tier) return a.label;
    const [first, second] = a.tier < b.tier ? [a, b] : [b, a];
    // "Tier 2-3"; if the upper end is Over budget: "Tier 7-Over budget". Strip the "Tier " prefix
    // from the lower label only when both are plain numbered tiers.
    const pre = /^(\D*)(\d+)$/.exec(first.label);
    const post = /^(\D*)(\d+)$/.exec(second.label);
    if (pre && post && pre[1] === post[1]) return first.label + '-' + post[2];
    return first.label + '-' + second.label;
  }

  GM.tier = { info, label, rangeLabel, isOverBudget };
})();
