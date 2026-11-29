import { giftDetailsUrl } from '../ui/giftLink.js';
// ExportSystem: turns final picks into a shareable Markdown file. buildPicksText is pure (node-testable).
// Clipboard/download helpers touch the DOM and are only called from scenes.

const TBD = 'price TBD';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1234.5 -> "$1,234.50"; null/undefined/NaN -> "price TBD". */
export function formatPrice(price) {
  return typeof price === 'number' && Number.isFinite(price) ? usd.format(price) : TBD;
}

/** "YYYY-MM-DD" in local time. */
export function formatDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** File name like "christian-picks.md". */
export function picksFileName(config) {
  const name = String((config && config.meta && config.meta.playerName) || 'my').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my';
  return `${name}-picks.md`;
}

// Keep gift text from breaking Markdown structure (table pipes, stray emphasis, line breaks).
const md = (v) => String(v).replace(/\r?\n/g, ' ').replace(/([\\`*_|[\]<>])/g, '\\$1');
const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';

/**
 * Markdown export. picks: array of gift objects (final picks, in order). opts.date: Date or ISO string
 * (default now). opts.tiers + opts.gifts add the tier list. Prices are deliberately left out: he reads
 * this before sending it.
 */
export function buildPicksText(picks, config, opts = {}) {
  const player = (config && config.meta && config.meta.playerName) || 'Birthday Trainer';
  const date = formatDate(opts.date || new Date());
  const lines = [`# ${md(player)}'s birthday picks`, '', `Traded in on ${date}.`, '', `## Picks (${picks.length})`, ''];
  if (!picks.length) lines.push('No picks yet.', '');
  picks.forEach((g, i) => {
    lines.push(`### ${i + 1}. ${md(g.name)}`, '');
    if (has(g.brand) || has(g.item)) lines.push(`- **Item:** ${md([g.brand, g.item].filter(has).join(' — '))}`);
    lines.push(`- **Type / rarity:** ${md(g.type)} / ${md(g.rarity)}`);
    lines.push(`- **Notes:** ${has(g.notes) ? md(g.notes) : 'none'}`);
    const link = has(g.url) ? giftDetailsUrl(g) : null;
    lines.push(`- **Details:** ${link ? `[open](${link.replace(/[()\s]/g, (c) => ({ '(': '%28', ')': '%29' }[c] || encodeURIComponent(c)))})` : 'none'}`);
    lines.push('');
  });
  if (opts.tiers && opts.gifts) lines.push(...buildTierLines(opts.tiers, opts.gifts, picks), '');
  return lines.join('\n');
}

const TIER_ORDER = ['S', 'A', 'B', 'C', 'D'];

/**
 * His tier list as a Markdown table: every ranked gift grouped S..D (gift-file order inside a tier),
 * picked gifts marked, then any unranked ones. tiers: {giftId: 'S'..'D'}; gifts: all gift objects.
 */
export function buildTierLines(tiers, gifts, picks = []) {
  const picked = new Set(picks.map((g) => g.id));
  const fmt = (g) => (picked.has(g.id) ? `**${md(g.name)}** (picked)` : md(g.name));
  const lines = ['## Tier list', '', 'How he rated every card he opened.', '', '| Tier | Gifts |', '| :-: | --- |'];
  for (const t of TIER_ORDER) {
    const inTier = gifts.filter((g) => tiers[g.id] === t);
    lines.push(`| ${t} | ${inTier.length ? inTier.map(fmt).join(', ') : '–'} |`);
  }
  const unranked = gifts.filter((g) => !TIER_ORDER.includes(tiers[g.id]));
  if (unranked.length) lines.push('', `**Not rated:** ${unranked.map(fmt).join(', ')}`);
  return lines;
}

/** Copy text to the clipboard. Returns Promise<boolean>. Falls back to a hidden textarea + execCommand. */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* fall through to the legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) { return false; }
}

/** Trigger a text-file download (Markdown) via Blob. */
export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
