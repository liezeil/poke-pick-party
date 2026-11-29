// "Open link" never goes to the store (store pages show prices). It opens our own details page instead:
// gift.html?id=<giftId>, built from src/data/giftDetails.json with no prices. See src/giftPage.js.

/** URL of the gift's price-free details page, absolute in the browser (relative under Node), or null. */
export function giftDetailsUrl(gift) {
  if (!gift || !gift.id) return null;
  const rel = `gift.html?id=${encodeURIComponent(gift.id)}`;
  return typeof window === 'undefined' ? rel : new URL(rel, window.location.href).href;
}

/** Open the gift's details page in a new tab. Returns false when there is none. */
export function openGiftDetails(gift) {
  const url = giftDetailsUrl(gift);
  if (!url) return false;
  window.open(url, '_blank'); // same-origin page we control; keeping the opener lets its Back button close the tab
  return true;
}
