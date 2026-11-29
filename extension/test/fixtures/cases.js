// Per-fixture expectations for sites.test.js. Tiers: 1 <$50, 2 <$100, 3 <$150, 4 <$200, 5 <$300,
// 6 <$450, 7 <$650, Over budget >= $650 (shared/tiers.json).
module.exports = [
  // ------------------------------------------------------------------ lululemon
  {
    name: 'lululemon product',
    file: 'lululemon-product.html',
    url: 'https://shop.lululemon.com/p/women-pants/Align-Pant-2/_/prod2020012',
    checks(h, doc) {
      h.pill('#t-main-price', 'Tier 2');
      h.pill('#t-sticky-price', 'Tier 2');
      h.pill('#t-qv-price', 'Tier 3');
      h.pill('#t-rec-sale-now', 'Tier 2');
      h.masked('#t-rec-sale-was');
      h.masked('[data-testid="afterpay-message"]');
      h.hidden('klarna-placement');
      h.notBlurred('#t-under');
      if (!/Tier 2/.test(doc.title)) throw new Error('title shows tier: ' + doc.title);
    },
    dynamic: {
      scroll: {
        into: 'section[aria-label="You May Also Like"]',
        card: '#t-new-card',
        html: '<div class="product-tile_productTile__x9a" data-testid="product-tile" id="t-new-card"><h3>Down For It All Parka</h3><span class="price-1jnQj price" data-testid="product-price"><span>$<!-- -->748</span></span></div>',
      },
      mutate: { sel: '#t-main-price', text: '$128.00', label: 'Tier 3' },
    },
  },
  {
    name: 'lululemon listing',
    file: 'lululemon-listing.html',
    url: 'https://shop.lululemon.com/c/women-jackets-and-outerwear/_/N-1z0xcmkZ8s7',
    over: '#t-card-over',
    checks(h) {
      h.pill('#t-card-normal [data-testid="product-price"]', 'Tier 3');
      h.masked('#t-compare');
      h.pill('#t-card-sale .markdown-prices_markdownPrice__a1B2c', 'Tier 2');
      h.pill('#t-card-range [data-testid="product-price"]', 'Tier 2');
      h.dimmed('#t-card-over', true);
      h.dimmed('#t-card-normal', false);
      h.dimmed('#t-card-sale', false);
      h.dimmed('#t-rv-over', true); // matched by the CSS-module class only (no data-testid)
      h.blurred('#t-grp2-body');
      h.notBlurred('#t-grp2 > button'); // heading stays readable
      h.blurred('#t-slider');
      h.notBlurred('#sort');
      h.notBlurred('#t-under');
    },
    dynamic: {
      scroll: {
        into: '#t-grid',
        card: '#t-new-card',
        html: '<div class="product-tile_productTile__x9a" data-testid="product-tile" id="t-new-card"><a href="/p/x" aria-label="Down For It All Parka, $748"><img alt="Parka"></a><h3>Down For It All Parka</h3><span class="price-1jnQj price" data-testid="product-price"><span>$<!-- -->748</span></span></div>',
      },
    },
  },
  {
    name: 'lululemon cart',
    file: 'lululemon-cart.html',
    url: 'https://shop.lululemon.com/shop/mybag',
    checks(h) {
      h.pill('#t-line1', 'Tier 2');
      h.pill('#t-line2', 'Tier 2');
      h.masked('#t-line2-was');
      h.masked('#t-subtotal');
      h.masked('#t-shipping');
      h.masked('#t-tax');
      h.masked('#t-discount');
      h.pill('#t-total', 'Tier 4');
      h.masked('[data-testid="free-shipping-progress"]');
    },
  },
  // ------------------------------------------------------------------ amazon
  {
    name: 'amazon product',
    file: 'amazon-product.html',
    url: 'https://www.amazon.com/Sony-WH-1000XM5/dp/B09XS7JWHH',
    checks(h, doc) {
      h.pill('#t-main', 'Tier 6'); // a-price split -> one pill
      if (doc.querySelectorAll('#t-main .gm-pill, #t-main .gm-mask').length !== 1) throw new Error('a-price -> exactly one pill');
      h.pill('#t-buybox', 'Tier 6');
      h.pill('#t-sticky', 'Tier 6');
      h.masked('#t-list');
      h.masked('#t-savings');
      h.masked('#t-sns');
      h.masked('#t-olp');
      h.masked('#installmentCalculator_feature_div');
      h.masked('#t-delivery');
      h.pill('#t-pop-price', 'Tier 6');
      h.pill('#t-rhf', 'Tier 4');
      h.notBlurred('#t-under');
      const svg = doc.getElementById('t-svg');
      if (/\d/.test(svg.textContent)) throw new Error('svg text still shows digits: ' + svg.textContent);
    },
    after(ctx) {
      // SVG masking is reversible (peek) and re-applied
      const svg = ctx.doc.getElementById('t-svg');
      ctx.GM.mask.revealAll();
      if (!/\$399\.99/.test(svg.textContent) || !/328/.test(svg.textContent)) throw new Error('svg reveal: ' + svg.textContent);
      ctx.GM.mask.remaskAll();
      if (/\d/.test(svg.textContent)) throw new Error('svg remask: ' + svg.textContent);
    },
    dynamic: { mutate: { sel: '#t-pop-price', text: '$128.00', label: 'Tier 3' } },
  },
  {
    name: 'amazon listing',
    file: 'amazon-listing.html',
    url: 'https://www.amazon.com/s?k=wireless+headphones',
    over: '#t-card-over',
    checks(h) {
      h.pill('#t-card-sale-price', 'Tier 6');
      h.masked('#t-compare');
      h.pill('#t-card-over-price', 'Over budget');
      h.dimmed('#t-card-over', true);
      h.dimmed('#t-card-sale', false);
      h.dimmed('#t-card-normal', false);
      h.dimmed('#t-rhf-over', true);
      h.blurred('#priceRefinements');
      h.blurred('#t-slider');
      h.notBlurred('#s-result-sort-select');
      h.notBlurred('#brandsRefinements');
      h.notBlurred('#t-under');
      const range = h.pills(h.$('#t-card-range'));
      if (range.join() !== 'Tier 1,Tier 1') throw new Error('range card: ' + range);
    },
    dynamic: {
      scroll: {
        into: '#t-grid',
        card: '#t-new-card',
        html: '<div data-asin="B0NEW" data-component-type="s-search-result" class="s-result-item" id="t-new-card"><h2><span>Sony Bravia 65" TV</span></h2><span class="a-price" data-a-size="xl"><span class="a-offscreen">$1,098.00</span><span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">1,098<span class="a-price-decimal">.</span></span><span class="a-price-fraction">00</span></span></span><span class="a-price a-text-price" data-a-strike="true"><span class="a-offscreen">$1,299.99</span><span aria-hidden="true">$1,299.99</span></span></div>',
      },
    },
  },
  {
    name: 'amazon cart',
    file: 'amazon-cart.html',
    url: 'https://www.amazon.com/gp/cart/view.html?ref_=nav_cart',
    checks(h) {
      h.pill('#t-line1', 'Tier 6');
      h.pill('#t-line2', 'Tier 4');
      h.masked('#t-line2-was');
      h.masked('#sc-subtotal-amount-activecart');
      h.masked('#sc-subtotal-amount-buybox');
      h.masked('#t-items');
      h.masked('#t-shipping');
      h.masked('#t-discount');
      h.masked('#t-before');
      h.masked('#t-tax');
      h.pill('#t-total', 'Tier 7');
      h.masked('#t-fs');
    },
  },
  // ------------------------------------------------------------------ shopify (generic, custom domain)
  {
    name: 'shopify product',
    file: 'shopify-product.html',
    url: 'https://www.cozyknitgoods.com/products/hand-knit-merino-throw',
    checks(h, doc) {
      h.pill('#t-sale', 'Tier 3');
      h.masked('#t-compare');
      h.masked('#t-unit');
      h.masked('.price__badge-sale');
      h.hidden('shopify-payment-terms');
      h.hidden('afterpay-placement');
      h.masked('.affirm-as-low-as');
      h.pill('#t-sticky-price', 'Tier 3');
      h.pill('#t-qa-price', 'Tier 2');
      h.pill('.product-recommendations .price-item', 'Tier 1');
      h.masked('#t-fsp');
      h.notBlurred('#t-under');
      if (/\d/.test(doc.getElementById('t-svg').textContent)) throw new Error('svg price visible');
    },
    dynamic: { mutate: { sel: '#t-sale', text: '$148.00 USD', label: 'Tier 3' } },
  },
  {
    name: 'shopify listing',
    file: 'shopify-listing.html',
    url: 'https://www.cozyknitgoods.com/collections/gifts',
    over: '#t-card-over',
    checks(h) {
      h.pill('#t-normal-price', 'Tier 2');
      h.pill('#t-sale-price', 'Tier 3');
      h.masked('#t-compare');
      h.pill('#t-over-price', 'Over budget');
      h.pill('#t-from-price', 'Tier 1');
      h.dimmed('#t-card-over', true);
      h.dimmed('#t-card-normal', false);
      h.dimmed('#t-card-sale', false);
      h.dimmed('#t-rv-over', true);
      h.blurred('#t-pricebox');
      h.blurred('#t-slider');
      h.notBlurred('#SortBy');
      h.notBlurred('#t-under');
      h.notBlurred('#Details-filter\\.v\\.availability-template--1__product-grid');
    },
    dynamic: {
      scroll: {
        into: '#product-grid',
        card: '#t-new-card',
        html: '<li class="grid__item" id="t-new-card"><div class="card-wrapper product-card-wrapper"><div class="card"><h3 class="card__heading"><a aria-label="Sheepskin Rug $780.00">Sheepskin Rug</a></h3><div class="price"><div class="price__container"><div class="price__regular"><span class="visually-hidden">Regular price</span><span class="price-item price-item--regular">$780.00 USD</span></div></div></div></div></div></li>',
      },
    },
  },
  {
    name: 'shopify cart',
    file: 'shopify-cart.html',
    url: 'https://www.cozyknitgoods.com/cart',
    checks(h) {
      h.pill('#t-line1', 'Tier 3');
      h.pill('#t-line1-unit', 'Tier 3');
      h.masked('#t-line1-was');
      h.pill('#t-line2', 'Tier 1');
      h.masked('#t-subtotal');
      h.masked('.discounts__discount');
      h.masked('#t-co-sub');
      h.masked('#t-co-disc');
      h.masked('#t-co-ship');
      h.masked('#t-co-tax');
      h.pill('#t-co-total', 'Tier 4');
      h.masked('#t-fs');
      h.hidden('afterpay-placement');
      h.hidden('klarna-placement');
    },
  },
  // ------------------------------------------------------------------ on
  {
    name: 'on product',
    file: 'on-product.html',
    url: 'https://www.on.com/en-us/products/cloudmonster-2-m-3me1012/mens/black-black-shoes-3ME10120106',
    checks(h, doc) {
      h.pill('#t-main', 'Tier 4');
      h.pill('#t-sticky', 'Tier 4');
      h.pill('#t-qv', 'Tier 4');
      h.pill('#t-xs-sale', 'Tier 5');
      h.masked('#t-xs-was');
      h.masked('[data-test-id="klarnaMessage"]');
      h.masked('[data-test-id="installments"]');
      h.notBlurred('#t-under');
      if (!/Tier 4/.test(doc.title)) throw new Error('title: ' + doc.title);
    },
    dynamic: { mutate: { sel: '#t-main', text: '$170', label: 'Tier 4' } },
  },
  {
    name: 'on listing',
    file: 'on-listing.html',
    url: 'https://www.on-running.com/en-us/shop/mens/shoes',
    over: '#t-card-over',
    checks(h) {
      h.pill('#t-normal-price', 'Tier 4');
      h.pill('#t-sale-price', 'Tier 3');
      h.masked('#t-compare');
      h.masked('#t-card-sale .badge_root');
      h.pill('#t-over-price', 'Over budget');
      h.dimmed('#t-card-over', true);
      h.dimmed('#t-card-normal', false);
      h.blurred('#t-grp-p-body');
      h.blurred('#t-slider');
      h.notBlurred('#t-grp-p > button');
      h.notBlurred('#t-sort');
      h.notBlurred('#t-under');
    },
    dynamic: {
      scroll: {
        into: '#t-grid',
        card: '#t-new-card',
        html: '<div data-test-id="productCard" class="productCard_root_5Nn" id="t-new-card"><a aria-label="LightSpray Pro Bundle, $850"><img alt="x"></a><h3>LightSpray Pro Bundle</h3><span data-test-id="productPrice">$<!-- -->850</span></div>',
      },
    },
  },
  {
    name: 'on cart',
    file: 'on-cart.html',
    url: 'https://www.on.com/en-us/cart',
    checks(h) {
      h.pill('#t-line1', 'Tier 4');
      h.pill('#t-line2', 'Tier 2');
      h.masked('#t-subtotal');
      h.masked('#t-shipping');
      h.masked('#t-tax');
      h.pill('#t-total', 'Tier 5');
      h.masked('#t-fs');
      h.masked('main > p[data-test-id="klarnaMessage"]');
    },
  },
  // ------------------------------------------------------------------ arc'teryx
  {
    name: 'arcteryx product',
    file: 'arcteryx-product.html',
    url: 'https://arcteryx.com/us/en/shop/mens/beta-ar-jacket-9606',
    checks(h, doc) {
      h.pill('#t-main', 'Tier 7');
      h.masked('#t-compare');
      h.masked('#t-klarna');
      h.pill('#t-sticky', 'Tier 7');
      h.pill('#t-qv', 'Tier 5');
      h.pill('#t-rv .qa--product-tile__price', 'Tier 6');
      h.notBlurred('#t-under');
      const svg = doc.querySelector('svg.sale-badge');
      if (/\d/.test(svg.textContent)) throw new Error('svg text: ' + svg.textContent);
      const meta = doc.querySelector('meta[name="description"]').getAttribute('content');
      if (!/\$600/.test(meta)) throw new Error('meta untouched (not visible) ' + meta); // documents current behavior
    },
    dynamic: { mutate: { sel: '#t-main', text: '$420.00', label: 'Tier 6' } },
  },
  {
    name: 'arcteryx listing',
    file: 'arcteryx-listing.html',
    url: 'https://arcteryx.com/us/en/c/mens/shell-jackets',
    over: '#t-card-over',
    checks(h) {
      h.pill('#t-normal-price', 'Tier 6');
      h.pill('#t-sale-price', 'Tier 7');
      h.masked('#t-compare');
      h.pill('#t-over-price', 'Over budget');
      h.pill('#t-range-price', 'Tier 6');
      h.dimmed('#t-card-over', true);
      h.dimmed('#t-card-sale', false);
      h.blurred('#t-grp-p-body');
      h.notBlurred('#t-grp-p > h3');
      h.blurred('#t-slider');
      h.notBlurred('#t-sort');
      h.notBlurred('#t-under');
    },
    dynamic: {
      scroll: {
        into: '#t-grid',
        card: '#t-new-card',
        html: '<div class="qa--product-tile product-tile" id="t-new-card"><a aria-label="Alpha SV Jacket Women\'s $900">Alpha SV</a><div class="qa--product-tile__price product-tile__price"><span>$</span><span>900</span></div></div>',
      },
    },
  },
  {
    name: 'arcteryx cart',
    file: 'arcteryx-cart.html',
    url: 'https://arcteryx.com/us/en/cart',
    checks(h) {
      h.pill('#t-line1', 'Tier 4');
      h.masked('#t-line1-was');
      h.pill('#t-line2', 'Tier 1');
      h.masked('#t-subtotal');
      h.masked('#t-shipping');
      h.masked('#t-tax');
      h.masked('#t-gc');
      h.pill('#t-total', 'Tier 5');
      h.masked('#t-fs');
      h.masked('.qa--afterpay');
    },
  },
];
