# Poké Pick Party

## Try it

```
npm install
npm run dev
```

Open http://localhost:5173, press any key, and start a new game. Walk with WASD or the arrow keys, and press E to talk or open a ball.

## Build it

```
npm run build      # outputs dist/
npm run preview    # serves dist/ locally, or use any static server on dist/
```

`vite.config.js` uses a relative base (`./`), so `dist/` works from any URL or subfolder.

## Check it

```
npm run check      # validate:gifts + test:trade + validate:world
npm run validate:gifts
npm run validate:world
npm run test:trade
```

Run `npm run check` after every edit to `gifts.json` or `config.json`. If data is wrong the game itself also shows a red error screen at boot that names the bad entry.

## Controls

| Action | Keys |
| --- | --- |
| Move | WASD or arrow keys |
| Interact / talk / open ball / next line | E or Space |
| Menus: move / choose / back | Arrows / Enter or Space / Esc |
| Pause menu | Esc |
| Binder (card collection) | B or Tab (Q / E switch type filter, arrows move, Enter inspects) |
| Mute / unmute | M (works everywhere; remembered) |

Mouse works in menus and the Binder too. Audio starts after the first key press (browser rule).
