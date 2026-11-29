// Warm cozy winter/Christmas palette. Base values mirror config.json "palette".
export const PALETTE = {
  ink: '#2b1f2e', snow: '#f4f1ea', glow: '#ffd479',
  grassLight: '#8fbf6a', grassDark: '#5f9a4e', grassDeep: '#4a8040',
  wood: '#a8703c', woodDark: '#7a4c26', woodLight: '#c98f52',
  roof: '#b8483e', roofDark: '#8a3030', roofLight: '#d96a58',
  water: '#4a8fc4', waterDark: '#3a74a8', waterLight: '#8cc4ea',
  sand: '#e6cf92', sandDark: '#c9b070', path: '#cfa56a', pathDark: '#a9804c', pathLight: '#e0bc82',
  stone: '#9a9aa6', stoneDark: '#6c6c7c', stoneLight: '#c4c4cc',
  snowShade: '#cfd8e8', snowBlue: '#a9bcd8',
  leaf: '#4f8f46', leafDark: '#37692f', leafLight: '#78b45a',
  trunk: '#7a4c26', trunkLight: '#9a6636',
  red: '#d9534f', redDark: '#9a2f34', green: '#4a9a4e', greenDark: '#2f6a38', gold: '#f2c14e', goldDark: '#b88a28',
  blue: '#4a90d9', blueDark: '#2d5f9e', navy: '#243a64', purple: '#7d5ba6', purpleDark: '#4c3578', pink: '#e8749a',
  orange: '#f0803c', yellow: '#f6d84a', cream: '#f2e6c8', skin: '#f2c9a0', skinShade: '#d9a37a',
  white: '#ffffff', black: '#181420', grey: '#8a8a96', greyLight: '#c8c8d0', greyDark: '#505060',
  neonPink: '#ff4fd0', neonCyan: '#4ff0ff', parchment: '#f3e8cf', parchmentDark: '#d8c79e',
};

export function hexToRgb(hex) {
  // Tolerate null/undefined/invalid input (e.g. fresh save with no color yet): fall back to ink.
  const ok = typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex);
  const n = parseInt((ok ? hex : '#2b1f2e').slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
// Mix color a toward b by t (0..1).
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
export const shade = (c, t = 0.25) => mix(c, '#2b1f2e', t);
export const tint = (c, t = 0.3) => mix(c, '#fff6e0', t);
