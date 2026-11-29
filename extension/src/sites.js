// Per-site selector config (owner: SITES). Data-driven: GENERIC_BLOCKS apply on every page, then the
// best-matching SITE_BLOCKS entry (longest hostname suffix) is merged on top. Adding a site = copy one
// block into SITE_BLOCKS. Selectors must be plain CSS that Chrome and jsdom both parse (no :has()).
//
// Semantics (consumed by mask.js / content.js):
//   priceSelectors      element's whole content is ONE price -> one tier pill (unreadable -> •••)
//   splitPrice          [{container, parts?}] combine the parts' text into one price for the container
//   maskSelectors       always ••• (element must be a leaf-ish price element: its whole text is replaced)
//   softMaskSelectors   ••• ONLY if the element's text looks like a price and is short (broad class matches)
//   blurSelectors       blur + pointer-events:none (sliders, facets). Always applied.
//   softBlurSelectors   blurred ONLY if the element holds a control (input/select/label/button/link/slider),
//                       so a product card's "price-range" text is never blurred
//   hideSelectors       visibility:hidden, layout kept (third-party widgets that render in iframes/shadow DOM)
//   facetGroupSelectors + facetHeadingSelectors: a facet group whose heading says "Price" gets its body blurred
//   summaryRowSelectors cart/checkout rows: "Subtotal/Shipping/Tax/Fees/Discount" value -> •••, "Total" -> tier
//   cardSelector / cardPriceSelector   Tier 8 dimming (single CSS strings, merged with ", ")
//   cartLineSelectors   line-item prices -> tier (merged into priceSelectors)
//   cartTotalSelectors  order total -> tier of the total (merged into priceSelectors)
//   cartMaskSelectors   subtotal/shipping/tax/fees/discount values -> ••• (merged into maskSelectors)
//   currency            ISO code the storefront's bare "$" stands for (default 'USD'). Anything else makes every
//                       bare "$" / "dollars" amount ••• (explicit US$ / USD stay tiered). Set it per hostname in
//                       REGION_CURRENCY below (longest suffix wins, independent of which SITE_BLOCK matched),
//                       or as `currency` on a SITE_BLOCK. Otherwise a dollar-country ccTLD (C.DOLLAR_CCTLDS:
//                       .ca, .com.au, .co.nz, .com.mx ...) sets it. Pages also self-declare: mask.js treats bare "$" as
//                       foreign when og:price:currency / itemprop=priceCurrency / JSON-LD priceCurrency is non-USD or <html lang> / the
//                       URL locale segment names a "$" region other than the US (en-CA, /en-au/ ...).
(function () {
  const GM = (globalThis.GM = globalThis.GM || {});

  // TODO(orchestrator): move to consts.js
  const CLS_TAG_MASK = 'gm-site-mask'; // set by prepare(): element must be •••
  const CLS_TAG_TOTAL = 'gm-site-total'; // set by prepare(): element is an order total -> tier pill
  const SOFT_MASK_MAX_TEXT = 200; // soft-mask candidates with more text than this are containers, not prices
  const ROW_MAX_TEXT = 100; // summary rows longer than this are not "Label  $x.xx" rows
  const FACET_HEADING_MAX = 40; // a facet heading longer than this is not a heading
  const FACET_HEADING_DEPTH = 3; // heading must sit within this many levels below its facet group
  const VALUE_DESCENT_MAX = 4; // levels descended inside a row looking for the value element

  // Row labels. Tested on the normalized label text that precedes the first price in a row.
  // Exactly a total ("Total", "Order total:", "Estimated total (USD)", "Grand Total") -> tier pill.
  const RX_TOTAL_LABEL = /^(?:order|estimated|grand|cart|bag|basket|your)?\s*total\s*(?:\([^)]{0,20}\))?\s*:?$/i;
  // Anything else money-ish in a summary that must be •••: subtotal, shipping, tax, fees, discounts, credits,
  // "Items (3):", "Total before tax", "Total savings".
  const RX_MASK_LABEL = /\b(?:sub-?\s?total|items?|merchandise|shipping|delivery|handling|postage|freight|tax(?:es)?|vat|gst|hst|pst|duties|fees?|surcharge|deposit|discounts?|savings?|saved?|promo(?:tion)?|coupon|gift\s*cards?|store\s+credit|credits?|rewards?|points|before\s+tax|you\s+pay\s+later|due\s+today)\b/i;
  // Facet heading that names a price filter: "Price", "Price range", "Filter by price", "Shop by Price".
  const RX_PRICE_HEADING = /^\s*(?:(?:filter|shop|sort)\s+by\s+)?prices?(?:\s+range)?\s*(?:\(\d+\))?\s*$/i;
  // Controls that make a soft-blur candidate a filter widget rather than displayed text.
  const CONTROL_SEL = 'input, select, button, label, a, [role="slider"], [role="checkbox"], [role="option"], [class*="noUi-handle"]';
  // Any currency symbol ($, cent, pound, yen, Currency Symbols block): a fragment of a split price.
  const RX_CUR_MARK = /[$\u00A2-\u00A5\u20A0-\u20CF]/;
  // Table-structure elements are never soft-masked wholesale (replacing their children breaks layout).
  const STRUCTURAL = new Set(['TR', 'TBODY', 'THEAD', 'TABLE', 'DL', 'UL', 'OL', 'BODY', 'HTML', 'MAIN', 'FORM', 'SELECT']);

  // ======================================================================== GENERIC (every page)

  const GENERIC_BLOCKS = [
    {
      // Platform-agnostic: schema.org microdata, Magento price boxes, common BNPL widgets, price filters,
      // product cards, generic cart/checkout summary rows.
      id: 'generic',
      priceSelectors: [
        '[itemprop="price"]', '[itemprop="lowPrice"]', '[itemprop="highPrice"]',
        '[data-price-type="finalPrice"]', // Magento 2 price box
      ],
      splitPrice: [],
      maskSelectors: [
        '[data-price-type="oldPrice"]', // Magento 2 compare-at
        '.compare-at-price', '.was-price', '.old-price', '.price-was', '.price-old', '.list-price', '.msrp',
      ],
      softMaskSelectors: [
        // compare-at / strike variants with unpredictable names
        '[class*="compare" i][class*="price" i]', '[class*="compare-at" i]', '[class*="compareAt" i]',
        '[class*="was-price" i]', '[class*="original-price" i]', '[class*="originalPrice" i]',
        '[class*="original" i][class*="price" i]', '[class*="price--was" i]', '[class*="price--old" i]',
        '[class*="strike" i]', '[data-testid*="compare" i]', '[data-test-id*="compare" i]',
        '[data-testid*="original-price" i]', '[data-testid*="list-price" i]',
        // savings / discounts
        '[class*="savings" i]', '[class*="you-save" i]', '[class*="discount" i]', '[class*="saving" i]',
        // installments / BNPL (light-DOM variants)
        '[class*="installment" i]', '[class*="instalment" i]', '[class*="afterpay" i]', '[class*="klarna" i]',
        '[class*="affirm" i]', '[class*="sezzle" i]', '[class*="pay-later" i]', '[class*="paylater" i]',
        '[class*="pay-in-4" i]', '[class*="payment-terms" i]', '[class*="bnpl" i]',
        // shipping thresholds, unit prices, gift-card denominations
        '[class*="free-shipping" i]', '[class*="freeShipping" i]', '[id*="free-shipping" i]', '[id*="freeShipping" i]', '[class*="shipping-bar" i]',
        '[class*="shipping-threshold" i]', '[class*="shipping-progress" i]', '[class*="threshold" i]',
        '[class*="unit-price" i]', '[class*="unitPrice" i]', '[class*="price-per" i]', '[class*="per-unit" i]',
        // cart / checkout summary values (subtotal, shipping, tax, fees)
        '[class*="subtotal" i]', '[class*="sub-total" i]', '[class*="shipping-cost" i]', '[class*="shipping-price" i]',
        '[class*="shipping-amount" i]', '[class*="tax-amount" i]', '[class*="tax-price" i]', '[class*="estimated-tax" i]',
        '[class*="fee-amount" i]', '[data-testid*="subtotal" i]', '[data-testid*="shipping" i]', '[data-testid*="tax" i]',
        '[data-test-id*="subtotal" i]', '[data-test-id*="shipping" i]', '[data-test-id*="tax" i]',
        '[data-testid*="discount" i]', '[data-test-id*="discount" i]',
      ],
      blurSelectors: [
        'input[type="range"][name*="price" i]', 'input[type="range"][id*="price" i]',
        'input[type="range"][aria-label*="price" i]', '[role="slider"][aria-label*="price" i]',
        '[class*="price" i] input[type="range"]', '[id*="price" i] input[type="range"]',
        '[class*="price" i] .noUi-target', '[id*="price" i] .noUi-target', '[class*="filter" i] .noUi-target',
        '[data-filter*="price" i]', '[data-facet*="price" i]', '[data-filter-type*="price" i]',
        '[data-facet-name*="price" i]', '[data-testid*="price-filter" i]', '[data-test-id*="price-filter" i]',
        '[id*="filter" i][id*="price" i]', '[id*="facet" i][id*="price" i]', '[id*="refinement" i][id*="price" i]',
      ],
      softBlurSelectors: [
        '[class*="price-range" i]', '[class*="priceRange" i]', '[class*="price_range" i]',
        '[class*="price-slider" i]', '[class*="priceSlider" i]', '[class*="price_slider" i]',
        '[class*="price-filter" i]', '[class*="priceFilter" i]',
        '[class*="filter" i][class*="price" i]', '[class*="facet" i][class*="price" i]',
        '[class*="refinement" i][class*="price" i]',
      ],
      hideSelectors: [
        // BNPL widgets that render prices inside closed shadow roots or cross-origin iframes
        'afterpay-placement', 'klarna-placement', 'square-placement', 'affirm-as-low-as',
        'sezzle-widget', '[data-pp-message]', '.paypal-message',
        'iframe[src*="klarna" i]', 'iframe[src*="afterpay" i]', 'iframe[src*="affirm" i]',
        'iframe[title*="pay later" i]', 'iframe[title*="paypal message" i]',
      ],
      facetGroupSelectors: [
        'details', 'fieldset', '[role="group"]', '[class*="facet" i]', '[class*="filter" i]',
        '[class*="refinement" i]', '[class*="accordion" i]', '[data-testid*="filter" i]', '[data-test-id*="filter" i]',
      ],
      facetHeadingSelectors: [
        'summary', 'legend', 'h2', 'h3', 'h4', 'h5', 'h6', '[role="heading"]', 'button[aria-expanded]',
        '[class*="title" i]', '[class*="heading" i]', '[class*="header" i]',
      ],
      summaryRowSelectors: [
        'tr', '[role="row"]', 'dl', 'dl > div', '[class*="total" i]', '[class*="summary" i] > *',
        '[data-testid*="summary" i] > *', '[data-test-id*="summary" i] > *', '[class*="row" i]',
        '[class*="order-line" i]', '[class*="cost-line" i]', '[class*="footer" i] > div',
        // "Shipping  $9.95" style rows named after their label; the label check decides
        '[class*="shipping" i]', '[class*="delivery" i]', '[class*="tax" i]', '[class*="fee" i]', '[class*="discount" i]',
      ],
      // Card selectors are kept specific: substring matches like [class*="product-card"] would also hit
      // "product-card__price" and dim the price element itself. content.js keeps only the outermost dim.
      cardSelector: [
        '.product-card', '.product-item', '.product-tile', '.grid__item', '.grid-product', '.grid-view-item',
        '.product-grid-item', '.productgrid--item', '[data-product-card]', '[data-testid="product-card"]',
        '[data-testid="product-tile"]', '[data-test-id="product-card"]', '[data-test-id="productCard"]',
        'li.product', '.card-wrapper.product-card-wrapper',
      ].join(', '),
      cardPriceSelector: '[class*="price" i]:not([class*="compare" i]), [data-testid*="price" i], [data-test-id*="price" i]',
      cartLineSelectors: [
        '[data-cart-item-price]', '[data-cart-line-price]', '[class*="line-item-price" i]:not([class*="compare" i])',
      ],
      cartTotalSelectors: [
        '[data-cart-total]', '[data-checkout-total-price]', '[class*="grand-total" i][class*="price" i]',
        '[class*="order-total" i][class*="value" i]', '[class*="total-price" i]:not([class*="line" i]):not([class*="item" i])',
      ],
      cartMaskSelectors: [
        '[data-cart-subtotal]', '[data-checkout-subtotal-price-target]', '[data-checkout-total-shipping-target]',
        '[data-checkout-total-taxes-target]', '[data-checkout-discount-amount-target]',
      ],
    },
    {
      // Shopify themes (Dawn and other OS 2.0 themes, Debut/Brooklyn legacy). Applied everywhere because
      // Shopify stores use arbitrary domains; the class names are Shopify-specific so this is harmless elsewhere.
      // Targets: product price block (.price > .price__regular / .price__sale), collection cards
      // (.card-wrapper/.grid__item), facets (details[id*="filter.v.price"], <price-range>), cart page and
      // cart drawer (<cart-drawer>, .cart-item, .totals), legacy cart (.cart__subtotal), checkout summary.
      id: 'shopify',
      priceSelectors: ['.money', '.price-item:not(.price-item--regular)', '[data-product-price]', '[data-sale-price]', '.price__current'],
      splitPrice: [],
      maskSelectors: [
        '.price__compare', '.price__sale .price-item--regular', '.price--on-sale .price__sale s',
        '[data-compare-price]', '[data-compare-at-price]', '[data-regular-price]', '.product__price--compare',
        '.price--compare', '.price-compare', '.product-price--compare', '.cart-item__old-price', '.price__badge-sale',
        '.unit-price', '.price__unit', '.product-single__unit', '[data-unit-price]',
      ],
      softMaskSelectors: ['shopify-payment-terms', '.shopify-payment-terms', '.payment-terms', '.product__tax', '.tax-note', '.cart__taxes'],
      blurSelectors: [
        'price-range', '.facets__price', '[id*="filter.v.price" i]', '[id*="Filter-Price" i]', '.price-range',
        '.filter-group--price', '[data-filter-type="price_range"]',
      ],
      softBlurSelectors: [],
      hideSelectors: ['shopify-payment-terms'],
      facetGroupSelectors: ['.facets__disclosure', '.mobile-facets__details', '.collection-filters__item'],
      facetHeadingSelectors: ['.facets__summary', '.mobile-facets__summary'],
      summaryRowSelectors: ['.totals', '.cart-drawer__footer > div', '.cart__footer .totals', '.cart-subtotal'],
      cardSelector: '.product-card-wrapper',
      cardPriceSelector: '.price-item--sale, .price-item--regular, .price',
      cartLineSelectors: [
        '.cart-item__price-wrapper .price--end', '.cart-item__final-price', '.cart-item__totals .price',
        '.cart-item__price', '[data-cart-item-final-price]', '.cart__price:not(.cart__price--compare)',
      ],
      cartTotalSelectors: ['.totals__total-value', '[data-cart-total-price]', '.cart__total-price'],
      cartMaskSelectors: [
        '.cart__subtotal', '.totals__subtotal-value', '.cart-subtotal__price', '[data-cart-subtotal-price]',
        '.cart-drawer .totals__subtotal-value', '.cart-discount', '.discounts__discount', '.cart__discount',
        '.totals__tax-value', '.totals__shipping-value', '.cart__shipping-price',
      ],
    },
  ];

  // ======================================================================== SITE BLOCKS (hostname suffix)

  const SITE_BLOCKS = [
    {
      // lululemon (shop.lululemon.com, Next.js + CSS modules: hashed classes like "price-1jnQj",
      // "product-tile_productTile__x9a"). Prices are split by React comment nodes ("$<!-- -->128"), sale
      // tiles show "markdown" price + strikethrough list price, visually-hidden "Sale Price"/"Regular Price"
      // labels. PDP price lives in [data-testid="pdp-price"] style wrappers. Bag page: /shop/mybag with
      // [data-testid="order-summary"] rows; sticky "Add to Bag" bar; Afterpay/Klarna strings under price.
      id: 'lululemon',
      match: ['lululemon.com', 'lululemon.ca', 'lululemon.co.uk', 'lululemon.com.au', 'lululemon.co.nz'],
      priceSelectors: ['[data-lulu-price]', '[class*="markdown-prices_markdownPrice" i]', '[data-testid="sale-price"]'],
      maskSelectors: ['[class*="markdown-prices_listPrice" i]', '[data-testid="list-price"]', '[data-testid="price-strikethrough"]'],
      softMaskSelectors: ['[class*="lll-text-strikethrough" i]', '[data-testid*="afterpay" i]', '[data-testid*="klarna" i]', '[class*="bnplMessage" i]'],
      blurSelectors: ['[data-testid="price-filter"]', '[data-testid*="filter-price" i]', '[id*="refinement-price" i]', '[aria-label*="filter by price" i]'],
      facetGroupSelectors: ['[class*="accordion-item" i]', '[data-testid="filter-group"]'],
      summaryRowSelectors: ['[data-testid="order-summary"] li', '[class*="orderSummary" i] li', '[class*="order-summary" i] div'],
      // CSS-module root class "product-tile_productTile__<hash>" (prefix match so "...productTileImage__" is excluded)
      cardSelector: '[data-testid="product-tile"], [class^="product-tile_productTile__"], [class*=" product-tile_productTile__"]',
      cardPriceSelector: '[data-testid="product-price"], [class*="price" i]',
      cartLineSelectors: ['[data-testid="line-item-price"]', '[class*="lineItemPrice" i]'],
      cartTotalSelectors: ['[data-testid="order-total-value"]', '[data-testid="estimated-total-value"]'],
      cartMaskSelectors: ['[data-testid="subtotal-value"]', '[data-testid="shipping-value"]', '[data-testid="tax-value"]'],
    },
    {
      // On (on.com / on-running.com, Nuxt + styled components). Product cards [data-test-id="productCard"],
      // price spans [data-test-id="productPrice"] / [data-test-id="salePrice"] / [data-test-id="originalPrice"],
      // PDP price in a sticky buy bar, cart drawer "side-cart" with [data-test-id="cart-subtotal"] etc.
      // Region selector may show EUR/CHF/GBP: foreign currency is always ••• (detect.js).
      id: 'on',
      match: ['on.com', 'on-running.com'],
      priceSelectors: ['[data-test-id="productPrice"]', '[data-test-id="salePrice"]', '[data-test-id="price"]'],
      maskSelectors: ['[data-test-id="originalPrice"]', '[data-test-id="strikePrice"]', '[data-test-id="cart-subtotal-value"]', '[data-test-id="cart-shipping-value"]'],
      blurSelectors: ['[data-test-id="filter-price"]', '[data-test-id*="priceFilter" i]', '[data-test-id="price-range-slider"]'],
      facetGroupSelectors: ['[data-test-id="filter-group"]', '[class*="filterGroup" i]'],
      summaryRowSelectors: ['[data-test-id*="summary" i] [data-test-id*="row" i]', '[class*="summaryRow" i]'],
      cardSelector: '[data-test-id="productCard"], [data-test-id="product-card"]',
      cardPriceSelector: '[data-test-id="salePrice"], [data-test-id="productPrice"]',
      cartLineSelectors: ['[data-test-id="lineItemPrice"]', '[data-test-id="cart-item-price"]'],
      cartTotalSelectors: ['[data-test-id="cart-total-value"]', '[data-test-id="order-total-value"]'],
      cartMaskSelectors: ['[data-test-id="cart-tax-value"]', '[data-test-id="cart-discount-value"]'],
    },
    {
      // Arc'teryx (arcteryx.com, Next.js). Product tiles carry QA hook classes ("qa--product-tile",
      // "qa--product-tile__price"), PDP price in "qa--product-price" with "product-price__sale" /
      // "product-price__original" (strike). Filters live in a left accordion with a "Price" group of
      // range checkboxes ("$100 - $200") and sometimes a range slider. Cart: "qa--cart-line-item",
      // order summary rows "qa--order-summary__subtotal|shipping|tax|total".
      id: 'arcteryx',
      match: ['arcteryx.com'],
      priceSelectors: ['.qa--product-price__sale', '[data-testid="product-price-sale"]'],
      maskSelectors: [
        '.qa--product-price__original', '.product-price__original', '[data-testid="product-price-original"]',
        '.product-tile__price--original', '.qa--cart-line-item__original',
        '.qa--order-summary__subtotal-value', '.qa--order-summary__shipping-value', '.qa--order-summary__tax-value',
      ],
      blurSelectors: ['.qa--filter-price', '[data-testid="filter-price"]', '[class*="qa--price-filter" i]'],
      facetGroupSelectors: ['[class*="qa--filter-group" i]', '[class*="filter-accordion" i]'],
      summaryRowSelectors: ['[class*="qa--order-summary__row" i]', '[class*="order-summary" i] > div'],
      cardSelector: '.qa--product-tile, [data-testid="product-tile"]',
      cardPriceSelector: '.qa--product-tile__price, [class*="product-tile__price" i]',
      cartLineSelectors: ['.qa--cart-line-item__price', '[data-testid="cart-line-item-price"]'],
      cartTotalSelectors: ['.qa--order-summary__total-value', '[data-testid="order-total"]'],
      cartMaskSelectors: ['[data-testid="order-subtotal"]', '[data-testid="order-shipping"]', '[data-testid="order-tax"]'],
    },
    {
      // Amazon (www.amazon.com and other storefronts). Prices use the a-price split structure:
      //   <span class="a-price"><span class="a-offscreen">$68.00</span>
      //     <span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">68
      //     <span class="a-price-decimal">.</span></span><span class="a-price-fraction">00</span></span></span>
      // Strike/list/typical prices: .a-text-price / [data-a-strike="true"] -> •••. PDP: #corePrice_feature_div,
      // #corePriceDisplay_desktop_feature_div, #apex_desktop, buybox (#buybox, #newAccordionRow), "List Price:"
      // (.basisPrice), savings (.savingsPercentage), Subscribe & Save (#snsAccordionRow*), installments
      // (#installmentCalculator_feature_div), other-seller offers (.a-size-base.a-color-price). Search:
      // [data-component-type="s-search-result"] cards, sort #s-result-sort-select, price facet #priceRefinements
      // / #p_36 (links "Up to $25", min/max inputs, slider). Cart: .sc-product-price lines,
      // #sc-subtotal-amount-* subtotals (•••). Checkout: #subtotals-marketplace-table, .grand-total-price.
      id: 'amazon',
      match: ['amazon.com', 'amazon.ca', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es',
        'amazon.co.jp', 'amazon.com.au', 'amazon.com.mx', 'amazon.in', 'smile.amazon.com'],
      priceSelectors: ['#priceblock_ourprice', '#priceblock_dealprice', '#price_inside_buybox', '#newBuyBoxPrice', '.a-color-price.a-text-bold'],
      splitPrice: [
        // read only the screen-reader copy: it is the canonical "$68.00"
        { container: '.a-price:not(.a-text-price):not([data-a-strike="true"])', parts: '.a-offscreen' },
      ],
      maskSelectors: [
        '.a-text-price', '[data-a-strike="true"]', '.basisPrice', '#listPrice', '#priceblock_saleprice_lbl',
        '.savingsPercentage', '.reinventPriceSavingsPercentageMargin', '#regularprice_savings', '#dealprice_savings',
        '.a-size-base.a-color-price', '#installmentCalculator_feature_div', '#inemi_feature_div',
        '#snsAccordionRowMiddle .a-price', '#sns-base-price', '#snsDetailPagePrice', '[id^="sns"] .a-price',
        '#sc-subtotal-amount-activecart', '#sc-subtotal-amount-buybox', '.a-price[data-a-color="secondary"]',
        '#promoPriceBlockMessage_feature_div', '.a-size-small.a-color-secondary .a-price',
      ],
      softMaskSelectors: ['#corePrice_feature_div .a-section.a-spacing-small', '#apex_desktop .a-color-secondary', '[id*="sns" i] .a-color-price', '#mir-layout-DELIVERY_BLOCK', '[data-csa-c-delivery-price]'],
      blurSelectors: ['#priceRefinements', '#p_36', '[id^="p_36"]', '#reviewsRefinements ~ #priceRefinements', '.sf-range-slider-row', '[data-a-input-name*="price" i]'],
      hideSelectors: [],
      facetGroupSelectors: ['#s-refinements > div'],
      summaryRowSelectors: ['#subtotals-marketplace-table tr', '#sc-buy-box .a-row', '.order-summary-line-item'],
      cardSelector: '[data-component-type="s-search-result"], [id^="gridItemRoot"], li.a-carousel-card, #sc-active-cart .sc-list-item',
      cardPriceSelector: '.a-price:not(.a-text-price), .sc-product-price',
      cartLineSelectors: ['.sc-product-price', '.sc-item-price-block .a-price'],
      cartTotalSelectors: ['.grand-total-price', '#subtotals-marketplace-spp-bottom .a-color-price'],
      cartMaskSelectors: ['#sc-subtotal-amount-activecart', '#sc-subtotal-amount-buybox', '.sc-subtotal-amount'],
    },
  ];

  // ======================================================================== regional currency (hostname suffix)
  // Storefronts whose bare "$" (or whole price display) is not USD. Selector blocks above still match by their
  // own `match` list; this table only sets cfg.currency. Path-based regions (arcteryx.com/ca/, on.com/en-ca/)
  // are caught by mask.js's page-locale check, not here.
  const REGION_CURRENCY = [
    { match: ['amazon.ca', 'lululemon.ca'], currency: 'CAD' },
    { match: ['amazon.com.au', 'lululemon.com.au'], currency: 'AUD' },
    { match: ['lululemon.co.nz'], currency: 'NZD' },
    { match: ['amazon.com.mx'], currency: 'MXN' },
    { match: ['amazon.co.uk', 'lululemon.co.uk'], currency: 'GBP' },
    { match: ['amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es'], currency: 'EUR' },
    { match: ['amazon.co.jp'], currency: 'JPY' },
    { match: ['amazon.in'], currency: 'INR' },
  ];

  function currencyFor(hostname, site) {
    const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
    let best = null;
    let bestLen = -1;
    for (const b of REGION_CURRENCY) {
      for (const m of b.match) if (hostMatches(host, m) && m.length > bestLen) { best = b.currency; bestLen = m.length; }
    }
    return best || (site && site.currency) || tldCurrency(host) || 'USD';
  }
  // Generic rule: a dollar-country ccTLD (.ca, .com.au, .co.nz, .com.mx ...) means the bare "$" is local.
  function tldCurrency(host) {
    const map = (GM.C && GM.C.DOLLAR_CCTLDS) || {};
    const labels = host.split('.');
    // longest suffix first ("com.au" before "au"); a bare TLD needs a registrable label in front of it
    for (let n = Math.min(2, labels.length - 1); n >= 1; n--) {
      const suf = labels.slice(-n).join('.');
      if (Object.prototype.hasOwnProperty.call(map, suf)) return map[suf];
    }
    return null;
  }

  // ======================================================================== merge

  const LIST_KEYS = [
    'priceSelectors', 'splitPrice', 'maskSelectors', 'softMaskSelectors', 'blurSelectors', 'softBlurSelectors',
    'hideSelectors', 'facetGroupSelectors', 'facetHeadingSelectors', 'summaryRowSelectors',
    'cartLineSelectors', 'cartTotalSelectors', 'cartMaskSelectors',
  ];
  const STRING_KEYS = ['cardSelector', 'cardPriceSelector'];

  // Hostname suffix match on a label boundary: "www.amazon.com" matches "amazon.com"; "notamazon.com" does not.
  function hostMatches(host, suffix) {
    return host === suffix || host.endsWith('.' + suffix);
  }

  function bestBlock(hostname) {
    const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
    let best = null;
    let bestLen = -1;
    for (const b of SITE_BLOCKS) {
      for (const m of b.match || []) {
        if (hostMatches(host, m) && m.length > bestLen) { best = b; bestLen = m.length; }
      }
    }
    return best;
  }

  function merge(blocks, id, match) {
    const out = { id, match: match || [] };
    for (const k of LIST_KEYS) out[k] = [];
    for (const k of STRING_KEYS) out[k] = '';
    for (const b of blocks) {
      for (const k of LIST_KEYS) if (Array.isArray(b[k])) out[k].push(...b[k]);
      for (const k of STRING_KEYS) if (b[k]) out[k] = out[k] ? out[k] + ', ' + b[k] : b[k];
    }
    // cart semantics folded into the selector kinds mask.js understands
    out.priceSelectors = out.priceSelectors.concat(out.cartLineSelectors, out.cartTotalSelectors, ['.' + CLS_TAG_TOTAL]);
    out.maskSelectors = out.maskSelectors.concat(out.cartMaskSelectors, ['.' + CLS_TAG_MASK]);
    return out;
  }

  const cache = new Map();
  function configFor(hostname) {
    const key = String(hostname || '').toLowerCase();
    if (cache.has(key)) return cache.get(key);
    const site = bestBlock(key);
    const cfg = merge(site ? GENERIC_BLOCKS.concat([site]) : GENERIC_BLOCKS, site ? site.id : 'generic', site ? site.match : []);
    cfg.currency = currencyFor(key, site);
    cache.set(key, cfg);
    return cfg;
  }

  // ======================================================================== DOM helpers (called by content.js)

  // Elements matching sel inside root, plus root's closest ancestor match (so added nodes inside a widget count).
  function selectAll(root, sel, out) {
    if (!root || !sel) return out;
    try {
      const start = root.nodeType === 9 ? root.documentElement : root.nodeType === 3 ? root.parentElement : root;
      if (!start) return out;
      if (start.nodeType === 1) {
        const up = start.closest(sel);
        if (up) out.add(up);
      }
      if (start.querySelectorAll) start.querySelectorAll(sel).forEach((e) => out.add(e));
    } catch (_) { /* invalid selector in this engine: ignore */ }
    return out;
  }
  const looksLikePrice = (s) => {
    try { return !!GM.detect.looksLikePrice(s); } catch (_) { return /\d/.test(s); }
  };
  const norm = (s) => {
    try { return GM.detect.normalize(s).replace(/\s+/g, ' ').trim(); } catch (_) { return String(s).replace(/\s+/g, ' ').trim(); }
  };
  const isOurs = (el) => !!(el && el.closest && el.closest('[' + GM.C.ATTR_PILL + ']'));

  // Index of the first price-like token in s (or -1).
  function firstPriceIndex(s) {
    try {
      const ms = GM.detect.scan(s);
      if (ms.length) return ms[0].start;
    } catch (_) { /* fall through */ }
    const m = /[$¢-¥₠-⃏]\s*\d|\d[\d.,]*\s*(?:USD|dollars)/i.exec(s); // currency next to a digit
    return m ? m.index : -1;
  }

  // Inside a "Label  $x" row, find the element holding the value but not the label.
  function valueElement(row, label) {
    let cur = row;
    for (let d = 0; d < VALUE_DESCENT_MAX; d++) {
      const kids = Array.from(cur.children).filter((c) => !isOurs(c) && looksLikePrice(c.textContent));
      if (!kids.length) return null;
      // the first price-bearing child that does not contain the label text
      const pure = kids.find((c) => !norm(c.textContent).toLowerCase().includes(label.toLowerCase()));
      if (pure) return pure;
      cur = kids[0]; // label and value share a wrapper: descend
    }
    return null;
  }

  // Descend from a soft-mask candidate to the single child that holds all of its price text, so a
  // "Subtotal (2 items): <span>$517.99</span>" wrapper keeps its label. Stops when the price is spread
  // over several children (split prices) or the rest of the text still carries a currency marker.
  function narrow(el) {
    let cur = el;
    for (let d = 0; d < VALUE_DESCENT_MAX; d++) {
      const kids = Array.from(cur.children).filter((c) => looksLikePrice(c.textContent));
      if (kids.length !== 1) break;
      const rest = (cur.textContent || '').replace(kids[0].textContent, '');
      if (looksLikePrice(rest) || RX_CUR_MARK.test(rest)) break;
      cur = kids[0];
    }
    return cur;
  }

  // Tag soft-mask candidates and cart/checkout summary rows with marker classes that the merged
  // maskSelectors / priceSelectors pick up. Must run BEFORE GM.mask.processSubtree on the same root.
  function prepare(root, cfg) {
    if (!root || !cfg) return;
    // soft masks: price-like, short, not structural; innermost candidate wins so labels survive
    const soft = new Set();
    for (const sel of cfg.softMaskSelectors || []) selectAll(root, sel, soft);
    const cands = [];
    for (const el of soft) {
      if (STRUCTURAL.has(el.tagName.toUpperCase()) || isOurs(el)) continue;
      const tc = el.textContent || '';
      if (tc.length > SOFT_MASK_MAX_TEXT || !looksLikePrice(tc)) continue;
      cands.push(el);
    }
    for (const el of cands) {
      if (cands.some((o) => o !== el && el.contains(o))) continue;
      narrow(el).classList.add(CLS_TAG_MASK);
    }
    // summary rows
    const rows = new Set();
    for (const sel of cfg.summaryRowSelectors || []) selectAll(root, sel, rows);
    for (const row of rows) {
      try { tagRow(row); } catch (_) { /* a row we cannot read stays with the generic text walker */ }
    }
  }

  function tagRow(row) {
    if (isOurs(row)) return;
    const raw = row.textContent || '';
    if (raw.length > ROW_MAX_TEXT || !looksLikePrice(raw)) return;
    const s = norm(raw);
    const at = firstPriceIndex(s);
    if (at <= 0) return;
    const label = s.slice(0, at).replace(/[:\s]+$/, '').trim();
    if (!label || label.length > 40) return;
    const isTotal = RX_TOTAL_LABEL.test(label);
    const isMask = !isTotal && RX_MASK_LABEL.test(label);
    if (!isTotal && !isMask) return;
    const v = valueElement(row, label);
    if (!v) {
      // label and value in one text node: the walker would show a tier for "Subtotal $x" -> mask that leaf.
      // Only for genuine "Label $x" rows: a sentence that goes on after the amount is left to detect.js.
      const tail = s.slice(at).replace(/[$\d.,\s()+\-\u2212]|USD/g, '');
      if (isMask && !/\p{L}{2,}/u.test(tail)) {
        let leaf = row;
        while (leaf.children.length === 1 && !STRUCTURAL.has(leaf.tagName.toUpperCase())) leaf = leaf.children[0];
        if (!STRUCTURAL.has(leaf.tagName.toUpperCase())) leaf.classList.add(CLS_TAG_MASK);
      }
      return;
    }
    if (v.classList.contains(CLS_TAG_MASK) || v.classList.contains(CLS_TAG_TOTAL)) return;
    v.classList.add(isTotal ? CLS_TAG_TOTAL : CLS_TAG_MASK);
  }

  // Elements to blur / hide under root: hard selectors, soft-blur widgets that hold a control, and the
  // bodies of facet groups whose heading says "Price".
  function styleTargets(root, cfg) {
    const blur = new Set();
    const hide = new Set();
    if (!root || !cfg) return { blur, hide };
    for (const sel of cfg.blurSelectors || []) selectAll(root, sel, blur);
    for (const sel of cfg.hideSelectors || []) selectAll(root, sel, hide);
    const soft = new Set();
    for (const sel of cfg.softBlurSelectors || []) selectAll(root, sel, soft);
    for (const el of soft) {
      try { if (el.matches(CONTROL_SEL) || el.querySelector(CONTROL_SEL)) blur.add(el); } catch (_) { /* ignore */ }
    }
    const groups = new Set();
    for (const sel of cfg.facetGroupSelectors || []) selectAll(root, sel, groups);
    const headSel = (cfg.facetHeadingSelectors || []).join(', ');
    if (headSel) {
      for (const g of groups) {
        try { facetBody(g, headSel).forEach((e) => blur.add(e)); } catch (_) { /* ignore */ }
      }
    }
    return { blur, hide };
  }

  // Children of a price facet group, except the child that holds its heading.
  function facetBody(group, headSel) {
    const h = group.querySelector(headSel);
    if (!h) return [];
    const text = norm(h.textContent);
    if (!text || text.length > FACET_HEADING_MAX || !RX_PRICE_HEADING.test(text)) return [];
    let top = h;
    let d = 0;
    while (top.parentElement && top.parentElement !== group && d < FACET_HEADING_DEPTH) { top = top.parentElement; d++; }
    if (top.parentElement !== group) return [];
    return Array.from(group.children).filter((c) => c !== top);
  }

  GM.sites = {
    configFor, prepare, styleTargets,
    // exposed for tests / future blocks
    SITE_BLOCKS, GENERIC_BLOCKS, CLS_TAG_MASK, CLS_TAG_TOTAL,
  };
})();
