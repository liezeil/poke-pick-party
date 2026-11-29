# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Christian, turning 21, a Pokémon fan. He is the only intended player. He plays on a laptop or desktop browser with a keyboard, in one or two sittings. The author is Liezeil, his girlfriend, who also appears in-game alongside his family, professor and coworkers.

## Product Purpose
A one-off birthday game. Christian explores Belleville, finds Poké Balls, and each ball reveals a trading card that is really a gift idea. After finding them he visits the Trading Post and trades a point budget of cards for the gifts he wants, then sees a personal message from the author. Success is Christian enjoying the discovery and feeling cared for, and the author receiving his real picks.

## Positioning
Gifts arrive as a game he explores rather than a wishlist link or gift card. The choice is a real trade-off: all 18 cards total 46 points but the default budget is 10, so he cannot take everything.

## Operating Context
Static site built with Vite, served from any static host (relative base). Progress is saved in localStorage. Content is driven by `src/data/gifts.json`, `config.json` and `dialogue.json`, and the author edits them directly.

## Capabilities and Constraints
- Stack: Phaser 3.90 and Vite, vanilla JS ES modules (see ARCHITECTURE.md).
- Flow: Boot, Title, Intro (professor, character customization, starter), World and Interiors, Binder, Trading Post, Redeem, the party epilogue in the village (the author's message is given by her character at the cake), Credits.
- 18 balls: 15 visible and 3 hidden Secret Rares (D3, D6). Cards have a type, a rarity and a point cost.

- Prices and notes are never shown on cards or in the world. Product links appear only on the photo side of collected cards in the Binder.
- Art and audio are procedural, with no external asset files.
- Open decisions: the budget default (10) is unconfirmed, and the `[YOUR MESSAGE]` placeholder stays clearly marked until the author fills it in.

## Evidence on Hand
Gift data in `src/data/gifts.json` (real items with URLs and flavor text). Reference images in `references/`, including card examples, starter evolution lines, Eeveelutions and a Poké Ball sprite. No testimonials, analytics or user research exist.

## Product Principles
- Discovery before decision: the player explores and finds every gift before choosing among them.
- The trade-off is real: the budget forces a choice.
- The gift stays personal: the author's message is the payoff, never a placeholder shipped by accident.
- Money stays out of the fiction: no prices or links appear in the game world.
- Everything is editable in data files, so the author never has to touch scene code to change a gift or line of dialogue.
