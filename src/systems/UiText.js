import { FONT_FAMILY, FONT_SIZE, COLORS } from '../config/constants.js';

/** Make a readable text object (never below FONT_SIZE.small). opts override Phaser text style. */
export function makeText(scene, x, y, str, size = FONT_SIZE.body, opts = {}) {
  const { origin = [0.5, 0.5], depth, ...style } = opts;
  const t = scene.add.text(x, y, str, {
    fontFamily: FONT_FAMILY,
    fontSize: `${Math.max(size, FONT_SIZE.small)}px`,
    color: COLORS.snow,
    ...style,
  });
  t.setOrigin(...origin);
  if (depth !== undefined) t.setDepth(depth);
  return t;
}
