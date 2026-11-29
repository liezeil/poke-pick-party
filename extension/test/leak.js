// Reusable leak check: fails if any visible text outside Gift Mask pills/masks still looks like a price.
const assert = require('node:assert');

// Currency symbol followed by a digit, or a digit followed by USD/dollars.
const LEAK_RX = /[$€£¥]\s*\d|\d\s*(?:USD|dollars)/i;

function visibleText(doc) {
  const NF = doc.defaultView.NodeFilter;
  const tw = doc.createTreeWalker(doc.body, NF.SHOW_TEXT);
  const parts = [];
  let n;
  while ((n = tw.nextNode())) {
    let skip = false;
    for (let e = n.parentNode; e && e.nodeType === 1; e = e.parentNode) {
      if (e.hasAttribute('data-gm-pill') || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(e.tagName)) { skip = true; break; }
    }
    if (!skip) parts.push(n.data);
  }
  return parts;
}

// Checks each text node and the concatenation (catches "$" + "68" split across nodes).
function assertNoLeak(doc, msg) {
  const parts = visibleText(doc);
  for (const p of parts) assert.ok(!LEAK_RX.test(p), (msg || 'leak') + ': visible price text ' + JSON.stringify(p));
  const joined = parts.join('').replace(/\s+/g, ' ');
  assert.ok(!LEAK_RX.test(joined), (msg || 'leak') + ': visible joined text ' + JSON.stringify(joined));
}

module.exports = { assertNoLeak, LEAK_RX, visibleText };
