# Gift Mask: QA Test Report (independent review, round 2: re-verification)

## Suite results (final)
`node extension/test/run-all.js` → **6/7 files pass**. The failing file is qa.test.js, which exits 1 while any LEAK case fails.

| file | result |
|---|---|
| attrs.test.js | 15 passed |
| detect.test.js | 176 passed |
| mask.test.js | 73 passed |
| observer.test.js | 30 passed |
| popup.test.js | all assertions passed |
| sites.test.js | 17 passed |
| **qa.test.js** | **LEAK 56 pass / 2 fail (N08, N09)**, RISK 9 / 4 fail, OVERMASK 5 / 2 fail, INFO (perf) 2 |

Round 1 for comparison: LEAK 32 / 20 fail, RISK 0 / 9, OVERMASK 4 / 2.

Run part of the file with `QA_ONLY='^N0[89]$' node test/qa.test.js`. Print the visible text with `QA_VERBOSE=1`.

## Harness
- **Loading:** the harness now loads **every** `content_scripts` entry in manifest order, both js and css. That includes the `world:"MAIN"` entry `src/main-world.js`, as Chrome does.
- **Fidelity of the simulation:** jsdom has one JS realm, so MAIN and isolated scripts share globals. This is faithful for what matters here:
  - same DOM;
  - the prototype hooks are page-visible, so test code calling `attachShadow` or `input.value =` acts like a page script;
  - `CustomEvent`s cross from the hook to the observer.
- **Known deviations from Chrome:**
  - The extension's own `el.value = label` writes also pass through the hook here. This is harmless: the label is not price-like, so no event fires.
  - jsdom has no `adoptedStyleSheets`. The observer falls back to `<style data-gm-style>` inside shadow roots.
  - jsdom has no FormDataEvent, so the formdata restore was reviewed statically.
  - jsdom has no pseudo-element computed style. mask.js scans stylesheets instead; Chrome uses `getComputedStyle(el,'::before')`.
- **What counts as visible:** the visibility model honours data-gm-pending (document CSS, or CSS injected into a shadow root), inline `!important` holds, gm-hide, gm-blur, and the pending/failed state rules.
- **When it checks:** each case is checked at "flash" (after the MutationObserver microtask, before the debounce) and at "settled".

## Original findings: status

| ID | Sev | Finding | Status |
|---|---|---|---|
| Q01/Q02/Q47 | LEAK | Suffix dollar `68,00 $`, `68 $`, `128,00 $` | **FIXED** (suffix `$` is treated as foreign → •••) |
| Q03/Q56 | LEAK | `$\n      68.00` (templated whitespace) | **FIXED** |
| Q04 | LEAK | `$-20.00` | **FIXED** |
| Q05 | RISK | `$ 68 . 00` single text node leaves cents | **FIXED** |
| Q21/Q22 | LEAK | Readonly input value / script-set `.value` | **FIXED** (attrs.js readonly value + MAIN-world setter hook + sweep). See N04 for the side effect. |
| Q23/Q24/Q25 | LEAK | textarea[readonly], `<pre>`, `<code>` | **FIXED** |
| Q26 | RISK | contenteditable | **FIXED, with a caveat**: the host is blurred while it does not have focus. See N03. |
| Q29 | LEAK | `::before{content:"$"}` on an ancestor | **FIXED** (ancestors only; see N09) |
| Q30 | RISK | data-* changed later, shown via CSS `attr()` | **FIXED** (idle sweep, 250 ms–5 s) |
| Q31/Q32/Q33 | LEAK | Lone `$`/`USD` first, digits later | **FIXED** (currency context remembered; observer holds digits in a currency context) |
| Q57 | LEAK (brief) | Digits-only text next to a sibling `$` flashed | **FIXED** |
| Q41 | LEAK | attachShadow on a connected host | **FIXED** (MAIN hook; sweep as fallback) |
| Q42/Q43 | LEAK (brief) | Flash inside a shadow root | **FIXED** (hold CSS injected into the root, plus inline hold and host hold) |
| Q44/Q45 | RISK | amazon.ca / .com.au `$` given a USD tier | **FIXED** (per-host currency) |
| Q52 | RISK | Settings hang | **FIXED** (1.5 s timeout → defaults, masking on, state `failed`; late settings clear it; N11) |
| Q54 | RISK | After a thrown error the observer never started | **FIXED** |
| Q55 | LEAK | Missing module still reached `ready` | **FIXED** (required-module check → hardFail + quarantine) |
| S03 | RISK | about:blank / srcdoc iframes | **FIXED** (`match_about_blank`, `match_origin_as_fallback`) |
| O05 | OVERMASK | "Qty 2 × $34.00" masked as installment | **FIXED** |
| O06 | RISK | "Spend $150 get $20" shown as a tier | **FIXED** |
| O07 | OVERMASK | Every `data-*` price is rewritten (can break site JS) | **OPEN** (attrs.js candidateAttrs) |
| static | RISK | `[data-gm-pending]` specificity could be beaten by site CSS | **FIXED** (+4-ID `:not()` booster on all prehide rules; inline `!important` hold) |
| static | RISK | processSubtree swallowed errors and stayed `ready` | **FIXED** (`fatal` → brutePass ••• + degraded `failed`) |

## New findings (round 2)

| ID | Sev | Input | Expected | Actual | Suspected location | Suggested fix |
|---|---|---|---|---|---|---|
| N08 | LEAK | `<span class="product-price"><svg class="icon-dollar"/>68</span>` (whole-dollar amount; currency drawn by an icon) | ••• | `68` visible (flash and settled) | mask.js `maskAmounts` (RX_AMOUNTISH requires 2 decimals); observer `needsHold` (no currency in text) | Inside a PRICEISH_SEL element, mask any bare number (`RX_BARE_NUM`), not only `dd.dd` amounts. Hold digit-only nodes inside PRICEISH_SEL ancestors. |
| N09 | LEAK | `.cur::before{content:"$"}` on a **sibling**: `<span class="cur"></span><span>68.00</span>` | ••• | visible | mask.js `pseudoCurrency` checks the node's ancestors only | Also check the previous and next element siblings (and their descendants, bounded) for currency-bearing `::before`/`::after`. |
| N03 | RISK | contenteditable with a price; the **page** calls `focus()` (autofocus editors), or dispatches a synthetic `focusin` | stays blurred until the user acts | unblurred, price visible | mask.js `hookFocus` (focusin listener; accepts `isTrusted:false`, and programmatic focus is trusted) | Ignore `!ev.isTrusted`. Unblur only after a trusted pointerdown or keydown inside the host. Or keep it blurred until a peek. |
| N05 | RISK | Canadian store on a `.ca` domain, `lang="en"`, no meta | ••• | "Tier 2" | sites.js currencyFor / mask.js `pageForeignDollar` (only listed hosts, lang, path and meta) | Use the ccTLD of `$`-countries (`.ca .com.au .co.nz .com.mx .com.sg .com.hk …`) as a foreign-dollar signal. |
| N06 | RISK | `priceCurrency:"CAD"` only in JSON-LD (very common on Shopify and Magento) | ••• | "Tier 2" | mask.js `pageForeignDollar` | Parse `script[type="application/ld+json"]` (bounded) for `priceCurrency`. Also read `window.Shopify.currency.active` via `meta[name=currency]` (not possible from the MAIN hook without data, so JSON-LD is the practical source). |
| N02 | RISK | Page bypasses the hook (native `attachShadow` from another realm, e.g. an iframe's prototype) | masked at once | visible about 210 ms until the idle sweep (up to 5 s on heavy pages, since the interval is cost × 40) | observer.js sweep (SWEEP_MAX_MS) | Accept: it needs deliberate evasion. Optionally cap the sweep interval lower while new hosts keep appearing. |
| N04 | OVERMASK | Readonly input `value="$68.00"`; page JS reads `input.value` | site keeps working | page reads `"Tier 2"` (client-side totals and validation can break) | attrs.js `sanitizeFieldValue` | Inherent to rewriting `.value`. Alternative: leave `.value` alone and overlay or hide the field (`gm-hide` plus a pill sibling). |
| N12 (static) | OVERMASK | `<form>` holding a `<textarea readonly name=x>$68</textarea>` | submits original | submits the masked text: mask.js `maskTextarea` rewrites `defaultValue`/`value` before attrs.js runs, so attrs' `formdata` restore never learns the original | mask.js `maskTextarea` + attrs.js `onFormData` | Let one module own textarea values, or have `onFormData` also consult mask's textarea registry. |

### Adversarial checks that passed
- **N01:** the page swallows `gm:shadow`/`gm:value`/`input`/`change` (window-capture `stopImmediatePropagation`), then attaches a shadow root and sets a readonly value. Still masked: the observer's listeners are registered first at `document_start`, and the sweep is a second net.
- **Event spoofing by the page:** a page dispatching `gm:shadow`/`gm:value` can only cause extra processing. The events carry no data, and the handlers re-derive everything from the DOM and accept only readonly or disabled fields. A page cannot use these events to suppress masking or trigger reveal.
- **The MAIN-world hook itself** stores and sends no data. It captures `dispatchEvent`, `CustomEvent` and `Reflect.apply` before page scripts run.
- **N07:** lang=en-CA, og:price:currency=CAD, and the path `/en-au/` all give •••.
- **N10:** all the round-1 fixes also work for content present at the first full pass.
- **N11:** when storage hangs, masking runs with defaults (state `failed`) and settles to `ready` when the late settings arrive.

### Static review of the new code paths
- **Holds that never release:** `stuck` and quarantined elements stay hidden until `stop()` (off, peek or toggle). This is fail-safe and the cost is overmask only.
- **Degraded state:** while degraded (settings timeout, a root failed, or mask fatal), the `failed` CSS hides every `[class*=price|amount|total|cost]` and `s/del`, including our pills. That is overmask, not a leak.
- **CUR_MARK_RX ignores case and includes `\bUS\b`:** "us" in ordinary text puts digits in a "currency context" and holds them for one flush. That causes flicker, not a leak.
- **Inline hold:** it is undone only if it is still ours. Page code that rewrites `style` wholesale removes the inline hold, but the attribute rule (with booster) still applies.
- **contenteditable blur** is 6px. Very large text (a 40px+ price) may still be partly readable through it. Consider `gm-hide` with a placeholder pill when no editing is happening.
- **Regional signals stick:** once a page is detected as non-USD it stays foreign (safe direction). Detection that arrives late leaves earlier tier pills in place: those show the wrong tier, not a leak.

## Performance
- **Absolute numbers only.** The extension directory is untracked in git, so the pre-fix code is not available to time.
- **Measurements (jsdom, typically 10-30x slower than Chrome):**
  - 2000-card listing at first full pass: boot to ready in **~2.2 s**. jsdom alone parses the same HTML in ~0.1 s.
  - 1000-card mutation storm: insert to fully masked and released in **~1.1-1.2 s**.
  - 2000 more cards appended: **~3.0-3.5 s**, with cards held hidden until then.
  - Idle sweep after settling on 3000 cards: **113-270 ms CPU per 3 s** (about 4-9% of one core in jsdom), max timer lag 38-62 ms.
- **Regression proxy:** the whole qa run grew from about 50 s (70 cases, round 1) to about 70 s (83 cases). That is no obvious per-case slowdown.
- **Things to watch in Chrome:**
  - The sweep walks every element and attribute on each tick; its interval adapts to cost (250 ms–5 s).
  - On very large SPAs, check DevTools Performance to see that the sweep stays under ~1-2% CPU.

## Popup and passcode (unchanged, re-checked)
- **Stored only as a hash:** the passcode is kept as salted SHA-256 hex (16-byte salt). popup.html does not load tiers.js, and there are no `web_accessible_resources`.
- **Casual-lock limits that remain:**
  - `GM.TIERS` can be read from DevTools in the content-script context.
  - `chrome-extension://<id>/tiers.js` opens when typed into the address bar.
  - DevTools on an extension page can turn masking off directly in storage.
  - A single SHA-256 over a 4-character minimum passcode is brute-forceable if storage is read.

## Remaining risks and known limits
- N08 and N09 (open LEAKs above). Regional false negatives N05 and N06. Page-driven focus on contenteditable (N03).
- Prices in images, video, canvas, icon fonts, and static CSS `content:"$68"`. Closed shadow roots. Cross-origin iframes not matched by `hideSelectors`.
- Declarative shadow DOM (`<template shadowrootmode>`) is attached by the parser without calling `attachShadow`. It is caught when the host insertion is processed or by the sweep. jsdom cannot test it.
- Not reachable by a content script: other tabs and browser UI (tab strip, history, omnibox, autofill, payment sheets), emails and PDFs (Chrome's PDF viewer), `file://`, `chrome://`, and the Web Store.
- Screenshots or screen sharing during a peek. Prices written as words. Currency-less numbers outside price-like elements ("Total 1,299.00").
- jsdom cannot model the HTML parser's chunking or paint timing. Flash results are lower bounds.

## Round 3 (orchestrator re-run after FIXER-C)

`node test/run-all.js`: **7/7 files pass** (attrs 16, detect 176, mask 79, observer 31, popup OK, sites 17, qa).
`qa.test.js`: **LEAK 58 passed / 0 failed**, RISK 12/1, OVERMASK 5/2, INFO 2/0. `node --check` clean on all JS; manifest valid.

| ID | Status | Note |
|---|---|---|
| N08 icon-drawn currency, whole-dollar amount | FIXED | Short price-ish elements (<= 40 chars): any letter-free number masked; observer holds them before debounce. |
| N09 CSS "$" on a sibling | FIXED | Bounded sibling check (2 per side, 2 levels), sibling must have no digits. |
| N03 page-driven focus unblurs contenteditable | FIXED | Unblur only after a trusted user gesture followed by focus within 1 s. |
| N05 `.ca`-only currency signal | FIXED | Dollar-country ccTLDs make bare `$` foreign (•••). |
| N06 JSON-LD-only priceCurrency | FIXED | JSON-LD parsed (bounded) as a page currency signal. |
| N12 readonly textarea submits masked text | FIXED | mask.js and attrs.js share originals; form data gets originals. |
| N02 attachShadow bypass via foreign realm | ACCEPTED | Requires deliberate evasion; idle sweep catches it in ~0.2-5 s. |
| N04 page JS reads tier label from readonly `.value` | ACCEPTED | Overmask; may confuse site calculations. |
| O07 `data-*` prices rewritten | ACCEPTED | Overmask; may break site JS. Workaround: turn masking off for that site. |

### Remaining risks (not testable here)
- Nothing has been run in real Chrome; jsdom lacks paint timing, `adoptedStyleSheets`, FormDataEvent and pseudo-element computed styles. Run the README pre-shopping checklist on each site.
- Site selectors were built from hand-made fixtures, not the live sites.
- Performance measured only in jsdom (2000-card first pass ~2.15 s in jsdom, expected far faster in Chrome); profile the idle sweep on heavy single-page apps if pages feel slow.
- Known limits in README (images/video, other tabs, browser autofill/history, emails, screenshots, closed shadow DOM, pages that block extensions).
