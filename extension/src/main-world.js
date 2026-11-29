// Gift Mask MAIN-world hook (content script, world: "MAIN", document_start, all frames).
// The isolated world cannot see two things the page does: attachShadow() on a host that is already in the
// DOM (no mutation fires) and input.value = ... (a property write, no mutation). This script wraps both and
// dispatches a data-less CustomEvent on the element; observer.js (isolated world) listens on window (capture)
// and processes the element. Nothing here reads, stores or sends any price: the events carry no detail.
// Must not depend on GM (it does not exist in the MAIN world). Event names must match observer.js.
(function () {
  'use strict';
  const EVT_SHADOW = 'gm:shadow';
  const EVT_VALUE = 'gm:value';
  if (typeof Element === 'undefined' || typeof CustomEvent !== 'function') return;
  // Captured before page scripts run, so a page cannot swap them under us.
  const dispatch = EventTarget.prototype.dispatchEvent;
  const CE = CustomEvent;
  const RA = Reflect.apply;
  const DIGIT = /\d/;

  function notify(el, type) {
    try { RA(dispatch, el, [new CE(type, { bubbles: false, composed: true })]); } catch (_) { /* never break the page */ }
  }

  // attachShadow: returns the page's result unchanged; Proxy keeps name/length/toString of the native function.
  try {
    const orig = Element.prototype.attachShadow;
    if (typeof orig === 'function') {
      const wrapped = new Proxy(orig, {
        apply(target, self, args) {
          const root = RA(target, self, args);
          notify(self, EVT_SHADOW);
          return root;
        },
      });
      Object.defineProperty(Element.prototype, 'attachShadow', { value: wrapped, writable: true, configurable: true, enumerable: false });
    }
  } catch (_) { /* ignore */ }

  // value setters of <input>/<textarea>: notify only for readonly/disabled fields getting digits.
  function wrapValue(proto) {
    try {
      const d = Object.getOwnPropertyDescriptor(proto, 'value');
      if (!d || typeof d.set !== 'function' || !d.configurable) return;
      const set = new Proxy(d.set, {
        apply(target, self, args) {
          const r = RA(target, self, args);
          try {
            if ((self.readOnly || self.disabled) && DIGIT.test(String(args[0]))) notify(self, EVT_VALUE);
          } catch (_) { /* ignore */ }
          return r;
        },
      });
      Object.defineProperty(proto, 'value', { get: d.get, set, enumerable: d.enumerable, configurable: true });
    } catch (_) { /* ignore */ }
  }
  if (typeof HTMLInputElement !== 'undefined') wrapValue(HTMLInputElement.prototype);
  if (typeof HTMLTextAreaElement !== 'undefined') wrapValue(HTMLTextAreaElement.prototype);
})();
