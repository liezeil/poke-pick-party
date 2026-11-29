# Gift Mask

A personal Chrome extension that replaces real prices with **budget tier labels** ("$68.00" becomes a small pill reading **Tier 2**), so someone helping you pick a gift can browse freely without learning what anything costs. Anything it is unsure about, plus compare-at prices, discounts, installments, shipping, tax and non-USD prices, is shown as **•••** instead.

It is for personal use only, loaded unpacked, and not listed on the Chrome Web Store.

## Install (load unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension/` folder of this repo.
4. Pin Gift Mask to the toolbar (puzzle icon > pin) so you can see its badge.
5. **Reload any shopping tabs that were already open.** Content scripts only attach to pages loaded after install.

Masking is **on for every site by default**.

## Set your passcode

Click the toolbar icon. On first run the popup asks you to **set a passcode** (at least 4 characters, entered twice). Masking already works before you set one.

The passcode is needed to:
- turn masking **off** (for all sites or for one site),
- **Peek** at real prices (5 seconds on the current tab, re-hidden automatically and on tab switch),
- view the **tier legend** (Tier 1 = under $50, ...),
- change settings (dim over-budget items, change the passcode).

Turning masking **on** never needs the passcode. Unlocking lasts only while the popup stays open.

Only a salted SHA-256 hash of the passcode is stored (in `chrome.storage.sync`), never the passcode itself.

> **This is a casual lock, not real security.** Anyone with access to the computer can open `chrome://extensions`, disable the extension, inspect it, or read `shared/tiers.json`. It is meant to stop casual glances, not a determined person.

## Controls

| Control | What it does |
|---|---|
| Masking (all sites) | Master switch. Off needs the passcode. |
| This site | Per-site switch, remembered per hostname. Off needs the passcode. |
| Dim over-budget items | Fades product cards whose price is over budget (default on). Cards are never removed. |
| Peek | Shows real prices on this tab for 5 seconds. |
| Tier legend | Shows the dollar range for each tier, after the passcode. Hidden again when the popup closes. |
| **Alt+P** | If masking is on: asks for the passcode, then turns masking off for all sites. If off: turns it back on instantly, no passcode. Change the key at `chrome://extensions/shortcuts`. |
| Toolbar badge | Green **ON**, red **OFF** (tooltip "MASKING OFF"), orange **PEEK** while peeking, blank on pages the extension can't run on (chrome:// pages, the Web Store, PDFs). |

## Changing the tiers

The tiers live in `/shared/tiers.json` (the single source of truth). After editing it, regenerate the extension's copy:

```sh
node scripts/sync-tiers.js
```

This validates the JSON and writes `extension/tiers.js` (generated; never edit it by hand). Then click the reload icon on the Gift Mask card in `chrome://extensions` and reload your shopping tabs.

Ranges include the lower bound and exclude the upper one (`min <= price < max`), so $50.00 is Tier 2 and $450.00 is Tier 7. A tier with `"max": null` has no upper limit.

## Adding a site override

The generic detection works on any site without an override. Overrides help on sites with unusual markup (split prices, hashed class names, filters). They live in `extension/src/sites.js` as an array of plain blocks. To add a site, copy an existing block (the `arcteryx` block is a compact example), then:

1. Set `id` and `match` (hostname suffixes, so `example.com` also covers `www.example.com` and `shop.example.com`).
2. Fill only the keys you need. Leave the rest out.
   - `priceSelectors`: elements whose whole content is one price (shown as one pill).
   - `splitPrice`: `{ container, parts }` for prices split across child elements.
   - `maskSelectors`: always `•••` (compare-at prices, installments, subtotal, shipping, tax).
   - `blurSelectors` / `hideSelectors`: price sliders, filters, widgets (blurred or hidden but kept in the layout).
   - `cardSelector` / `cardPriceSelector`: product cards for over-budget dimming.
   - `cartLineSelectors`, `cartTotalSelectors`, `cartMaskSelectors`: cart and checkout lines.
3. Reload the extension and the tab.
4. Optionally add a fixture page in `extension/test/fixtures/` and a case in `test/fixtures/cases.js`, then run the tests.

The per-site selectors for lululemon, On, Arc'teryx and Amazon were written from knowledge of those sites' markup and tested against **hand-made fixture pages**, not the live sites. Sites change their markup often. The generic text scan is the main safety net; overrides only improve it. Always run the pre-shopping checklist.

## Running the tests

```sh
cd extension/test
npm install        # once: installs jsdom (test-only, not part of the extension)
node run-all.js
```

See `TEST_REPORT.md` for the latest QA results.

## Known limits (work around these)

Gift Mask only rewrites text and attributes on web pages in the tab you're looking at. It **cannot** hide:

- **Prices drawn inside images, video or canvas** (banners, product photos with price tags, ad videos).
- **Other tabs and windows**: tab previews, the tab-search list, and other windows on screen. Masking applies when each page loads, but keep other shopping tabs out of view.
- **Browser UI outside the page**: address-bar autofill and history suggestions, bookmarks, the downloads bar, and notifications can contain prices or price-bearing URLs.
- **Order confirmation emails**, texts and app notifications from the store.
- **Screenshots and screen sharing** taken of already-unmasked content (for example, during Peek).
- **Closed shadow DOM** and cross-origin content the extension can't reach (most payment widgets use iframes, which it does run in, but some embedded checkout widgets may not be masked).
- **Pages that block extensions**: chrome:// pages, the Chrome Web Store, and the built-in PDF viewer.
- **Prices in words** ("twelve dollars").
- **Regional "$" storefronts** (amazon.ca, lululemon.ca, .com.au, ...) show `•••` instead of tiers, since their dollars are not USD. A regional store on a .com domain that gives no currency signal could still be read as USD; check the first price against the real one with Peek.

While a page loads, the whole page stays hidden until the first masking pass finishes (usually a split second). If something goes wrong, the page appears after a few seconds with all price areas hidden.

## Pre-shopping checklist

Do this before sitting down together, on **each** site you plan to use (lululemon, On, Arc'teryx, Amazon, and any other store):

1. Check the toolbar badge is green **ON**.
2. Open a **product page**: no real prices visible (main price, sale/compare-at, sticky add-to-cart bar, "4 payments of", recommendations, recently viewed). Hover the add-to-cart button and images and check tooltips.
3. Open a **search/listing page**: cards show tiers, price filters and sliders are blurred, sort menus and "Under $X" links show no amounts. Scroll down so more items load and check those too.
4. Open the **cart** (drawer and full page): line items show tiers, subtotal/shipping/tax show •••, total shows a tier.
5. Check the **tab title** (hover the tab) and the window title.
6. Type the store name into the **address bar** and check autofill and history suggestions for price-bearing URLs or titles. Clear history for that site if needed (`chrome://settings/clearBrowserData` or right-click > remove).
7. Close unrelated tabs (old shopping tabs, emails with order totals).
8. Try **Peek** once to confirm it re-hides after 5 seconds, then make sure the badge is back to **ON**.

If you see a real price anywhere, turn on more hiding by adding a `maskSelectors` entry for that site (see above), or keep that page out of view.

## Files

See `ARCHITECTURE.md` for the module layout and `DECISIONS.md` for choices made along the way.
